import { connection, NextResponse } from "next/server";
import { prisma, toApi } from "@/lib/db";
import type { Prisma } from "@prisma/client";

async function findRoom(transaction: Prisma.TransactionClient, room: string, property: string) {
  return transaction.room.findFirst({ where: { name: room, property: { name: property } } });
}

function roomStatusAfterOccupancyChange(room: { occupied: number; reserved: number; capacity: number; status: string }, occupied: number) {
  if (room.status === "Maintenance") return "Maintenance";
  if (occupied === 0 && room.reserved > 0) return "Reserved";
  if (occupied === 0) return "Available";
  if (occupied + room.reserved >= room.capacity) return "Occupied";
  return "Partially occupied";
}

export async function GET(request: Request) {
  await connection();
  const { searchParams } = new URL(request.url);
  const search = (searchParams.get("search") || "").toLowerCase();
  const rows = await prisma.resident.findMany({ orderBy: { id: "desc" } });
  const filtered = search
    ? rows.filter(row => Object.values(row).some(value => String(value).toLowerCase().includes(search)))
    : rows;
  return NextResponse.json(toApi(filtered));
}

export async function POST(request: Request) {
  const body = await request.json();
  const name = String(body.name || "").trim();
  const phone = String(body.phone || "").trim();
  const propertyName = String(body.property || "Green Valley Hostel");
  const roomName = String(body.room || "");
  if (!name || !/^[+()\d\s-]{7,20}$/.test(phone)) {
    return NextResponse.json({ error: "A name and valid phone number are required" }, { status: 400 });
  }
  const balance = Number(body.balance || 0);
  if (!Number.isSafeInteger(balance) || balance < 0) {
    return NextResponse.json({ error: "Opening balance must be a non-negative whole number" }, { status: 400 });
  }

  try {
    const created = await prisma.$transaction(async transaction => {
      if (await transaction.resident.findUnique({ where: { phone }, select: { id: true } })) {
      return { error: "A resident with that phone number already exists", status: 409 };
      }
      const property = await transaction.property.findUnique({ where: { name: propertyName }, select: { id: true } });
      if (!property) {
      return { error: "Property not found", status: 404 };
      }
      const room = roomName && roomName !== "Unassigned"
        ? await findRoom(transaction, roomName, propertyName)
        : null;
      if (roomName && roomName !== "Unassigned" && !room) {
      return { error: "Selected room does not exist in this property", status: 404 };
      }
      if (room?.status === "Maintenance") return { error: "Room is blocked for maintenance", status: 409 };
      if (room && room.occupied + room.reserved >= room.capacity) {
      return { error: "Selected room has no unreserved beds", status: 409 };
      }

      const initials = name.split(/\s+/).map((part: string) => part[0]).join("").slice(0, 2).toUpperCase();
      const resident = await transaction.resident.create({
        data: {
          name,
          phone,
          email: body.email || "",
          room: roomName,
          property: propertyName,
          status: "Pending",
          balance,
          checkIn: new Date(`${body.check_in || new Date().toISOString().slice(0, 10)}T00:00:00.000Z`),
          avatar: initials,
        },
        select: { id: true },
      });
      if (room) {
        await transaction.room.update({
          where: { id: room.id },
          data: {
            reserved: { increment: 1 },
            status: room.occupied === 0 ? "Reserved" : "Partially occupied",
          },
        });
      }
      return { id: resident.id };
    });
    if ("error" in created) return NextResponse.json({ error: created.error }, { status: created.status });
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      return NextResponse.json({ error: "A resident with that phone number already exists" }, { status: 409 });
    }
    throw error;
  }
}

export async function PATCH(request: Request) {
  const body = await request.json();
  const id = Number(body.id);
  if (!Number.isInteger(id) || id < 1) return NextResponse.json({ error: "Valid resident is required" }, { status: 400 });

  const result = await prisma.$transaction(async transaction => {
    const resident = await transaction.resident.findUnique({ where: { id } });
    if (!resident) return { error: "Resident not found", status: 404 };

    if (body.action === "transfer") {
      if (!["Active", "Notice given"].includes(resident.status)) {
        return { error: "Only checked-in residents can be transferred", status: 409 };
      }
      const destinationId = Number(body.room_id);
      if (!Number.isInteger(destinationId) || destinationId < 1) {
        return { error: "Choose a destination room", status: 400 };
      }
      const destination = await transaction.room.findUnique({
        where: { id: destinationId },
        include: { property: { select: { name: true } } },
      });
      if (!destination) return { error: "Destination room not found", status: 404 };
      const currentRoom = resident.room && resident.property
        ? await findRoom(transaction, resident.room, resident.property)
        : null;
      if (currentRoom?.id === destination.id) return { error: "Choose a different room", status: 400 };
      if (destination.status === "Maintenance") return { error: "Destination room is blocked for maintenance", status: 409 };
      if (destination.occupied + destination.reserved >= destination.capacity) {
        return { error: "Destination room has no available beds", status: 409 };
      }
      if (currentRoom) {
        const occupied = Math.max(0, currentRoom.occupied - 1);
        await transaction.room.update({
          where: { id: currentRoom.id },
          data: { occupied, status: roomStatusAfterOccupancyChange(currentRoom, occupied) },
        });
      }
      await transaction.room.update({
        where: { id: destination.id },
        data: {
          occupied: { increment: 1 },
          status: destination.occupied + 1 >= destination.capacity ? "Occupied" : "Partially occupied",
        },
      });
      await transaction.resident.update({
        where: { id },
        data: { property: destination.property.name, room: destination.name },
      });
      await transaction.allocationHistory.create({
        data: {
          residentId: id,
          action: "Transfer",
          fromProperty: resident.property,
          fromRoom: resident.room,
          toProperty: destination.property.name,
          toRoom: destination.name,
          createdAt: new Date(),
        },
      });
      return { updated: true };
    }

    const nextStatus = String(body.status || "");
    const validTransition =
      (resident.status === "Pending" && nextStatus === "Active") ||
      (resident.status === "Active" && ["Notice given", "Checked out"].includes(nextStatus)) ||
      (resident.status === "Notice given" && ["Active", "Checked out"].includes(nextStatus));
    if (!validTransition) return { error: "This resident lifecycle transition is not allowed", status: 400 };

    const matchingRoom = resident.room && resident.property
      ? await findRoom(transaction, resident.room, resident.property)
      : null;
    if (nextStatus === "Active" && resident.status === "Pending") {
      if (!matchingRoom) return { error: "Assign a room before checking this resident in", status: 409 };
      if (matchingRoom.status === "Maintenance") return { error: "This room is blocked for maintenance", status: 409 };
      if (matchingRoom.occupied >= matchingRoom.capacity) return { error: "That room has no available beds", status: 409 };
    }
    if (nextStatus === "Active" && resident.status === "Pending" && matchingRoom) {
      await transaction.room.update({
        where: { id: matchingRoom.id },
        data: {
          reserved: Math.max(0, matchingRoom.reserved - 1),
          occupied: { increment: 1 },
          status: matchingRoom.occupied + 1 >= matchingRoom.capacity ? "Occupied" : "Partially occupied",
        },
      });
      await transaction.allocationHistory.create({
        data: {
          residentId: id,
          action: "Check-in",
          toProperty: resident.property,
          toRoom: resident.room,
          createdAt: new Date(),
        },
      });
    }
    if (nextStatus === "Checked out" && ["Active", "Notice given"].includes(resident.status) && matchingRoom) {
      const occupied = Math.max(0, matchingRoom.occupied - 1);
      await transaction.room.update({
        where: { id: matchingRoom.id },
        data: { occupied, status: roomStatusAfterOccupancyChange(matchingRoom, occupied) },
      });
      await transaction.allocationHistory.create({
        data: {
          residentId: id,
          action: "Check-out",
          fromProperty: resident.property,
          fromRoom: resident.room,
          createdAt: new Date(),
        },
      });
    }
    await transaction.resident.update({ where: { id }, data: { status: nextStatus } });
    return { updated: true };
  });

  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json(result);
}
