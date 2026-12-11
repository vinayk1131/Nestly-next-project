import { connection, NextResponse } from "next/server";
import { connectDb, isObjectId, toApi, withTransaction } from "@/lib/db";
import { AllocationHistory, Property, Resident, Room } from "@/lib/models";
import type { ClientSession } from "mongoose";

async function findRoom(session: ClientSession, room: string, property: string) {
  const propertyRecord = await Property.findOne({ name: property }).select("_id").session(session);
  if (!propertyRecord) return null;
  return Room.findOne({ name: room, property_id: propertyRecord._id }).session(session);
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
  await connectDb();
  const { searchParams } = new URL(request.url);
  const search = (searchParams.get("search") || "").toLowerCase();
  const rows = await Resident.find().sort({ _id: -1 }).lean();
  const filtered = search
    ? rows.filter(row => Object.values(row).some(value => String(value).toLowerCase().includes(search)))
    : rows;
  return NextResponse.json(toApi(filtered));
}

export async function POST(request: Request) {
  await connectDb();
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
    const created = await withTransaction(async session => {
      if (await Resident.exists({ phone }).session(session)) {
      return { error: "A resident with that phone number already exists", status: 409 };
      }
      const property = await Property.findOne({ name: propertyName }).select("_id").session(session);
      if (!property) {
      return { error: "Property not found", status: 404 };
      }
      const room = roomName && roomName !== "Unassigned"
        ? await findRoom(session, roomName, propertyName)
        : null;
      if (roomName && roomName !== "Unassigned" && !room) {
      return { error: "Selected room does not exist in this property", status: 404 };
      }
      if (room?.status === "Maintenance") return { error: "Room is blocked for maintenance", status: 409 };
      if (room && room.occupied + room.reserved >= room.capacity) {
      return { error: "Selected room has no unreserved beds", status: 409 };
      }

      const initials = name.split(/\s+/).map((part: string) => part[0]).join("").slice(0, 2).toUpperCase();
      const resident = new Resident({
        name,
        phone,
        email: body.email || "",
        room: roomName,
        property: propertyName,
        status: "Pending",
        balance,
        check_in: new Date(`${body.check_in || new Date().toISOString().slice(0, 10)}T00:00:00.000Z`),
        avatar: initials,
      });
      await resident.save({ session });
      if (room) {
        await Room.updateOne(
          { _id: room._id },
          { $inc: { reserved: 1 }, $set: { status: room.occupied === 0 ? "Reserved" : "Partially occupied" } },
          { session },
        );
      }
      return { id: resident._id.toString() };
    });
    if ("error" in created) return NextResponse.json({ error: created.error }, { status: created.status });
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === 11000) {
      return NextResponse.json({ error: "A resident with that phone number already exists" }, { status: 409 });
    }
    throw error;
  }
}

export async function PATCH(request: Request) {
  await connectDb();
  const body = await request.json();
  const id = body.id;
  if (!isObjectId(id)) return NextResponse.json({ error: "Valid resident is required" }, { status: 400 });

  const result = await withTransaction(async session => {
    const resident = await Resident.findById(id).session(session);
    if (!resident) return { error: "Resident not found", status: 404 };

    if (body.action === "transfer") {
      if (!["Active", "Notice given"].includes(resident.status)) {
        return { error: "Only checked-in residents can be transferred", status: 409 };
      }
      const destinationId = body.room_id;
      if (!isObjectId(destinationId)) {
        return { error: "Choose a destination room", status: 400 };
      }
      const destination = await Room.findById(destinationId).session(session);
      if (!destination) return { error: "Destination room not found", status: 404 };
      const destinationProperty = await Property.findById(destination.property_id).select("name").session(session);
      if (!destinationProperty) return { error: "Destination property not found", status: 404 };
      const currentRoom = resident.room && resident.property
        ? await findRoom(session, resident.room, resident.property)
        : null;
      if (currentRoom?._id.toString() === destination._id.toString()) return { error: "Choose a different room", status: 400 };
      if (destination.status === "Maintenance") return { error: "Destination room is blocked for maintenance", status: 409 };
      if (destination.occupied + destination.reserved >= destination.capacity) {
        return { error: "Destination room has no available beds", status: 409 };
      }
      const fromProperty = resident.property;
      const fromRoom = resident.room;
      if (currentRoom) {
        const occupied = Math.max(0, currentRoom.occupied - 1);
        await Room.updateOne(
          { _id: currentRoom._id },
          { $set: { occupied, status: roomStatusAfterOccupancyChange(currentRoom, occupied) } },
          { session },
        );
      }
      await Room.updateOne(
        { _id: destination._id },
        { $inc: { occupied: 1 }, $set: { status: destination.occupied + 1 >= destination.capacity ? "Occupied" : "Partially occupied" } },
        { session },
      );
      resident.property = destinationProperty.name;
      resident.room = destination.name;
      await resident.save({ session });
      await new AllocationHistory({
          resident_id: resident._id,
          action: "Transfer",
          from_property: fromProperty,
          from_room: fromRoom,
          to_property: destinationProperty.name,
          to_room: destination.name,
          created_at: new Date(),
        }).save({ session });
      return { updated: true };
    }

    const nextStatus = String(body.status || "");
    const validTransition =
      (resident.status === "Pending" && nextStatus === "Active") ||
      (resident.status === "Active" && ["Notice given", "Checked out"].includes(nextStatus)) ||
      (resident.status === "Notice given" && ["Active", "Checked out"].includes(nextStatus));
    if (!validTransition) return { error: "This resident lifecycle transition is not allowed", status: 400 };

    const matchingRoom = resident.room && resident.property
      ? await findRoom(session, resident.room, resident.property)
      : null;
    if (nextStatus === "Active" && resident.status === "Pending") {
      if (!matchingRoom) return { error: "Assign a room before checking this resident in", status: 409 };
      if (matchingRoom.status === "Maintenance") return { error: "This room is blocked for maintenance", status: 409 };
      if (matchingRoom.occupied >= matchingRoom.capacity) return { error: "That room has no available beds", status: 409 };
    }
    if (nextStatus === "Active" && resident.status === "Pending" && matchingRoom) {
      matchingRoom.reserved = Math.max(0, matchingRoom.reserved - 1);
      matchingRoom.occupied += 1;
      matchingRoom.status = matchingRoom.occupied >= matchingRoom.capacity ? "Occupied" : "Partially occupied";
      await matchingRoom.save({ session });
      await new AllocationHistory({
          resident_id: resident._id,
          action: "Check-in",
          to_property: resident.property,
          to_room: resident.room,
          created_at: new Date(),
        }).save({ session });
    }
    if (nextStatus === "Checked out" && ["Active", "Notice given"].includes(resident.status) && matchingRoom) {
      const occupied = Math.max(0, matchingRoom.occupied - 1);
      matchingRoom.occupied = occupied;
      matchingRoom.status = roomStatusAfterOccupancyChange(matchingRoom, occupied);
      await matchingRoom.save({ session });
      await new AllocationHistory({
          resident_id: resident._id,
          action: "Check-out",
          from_property: resident.property,
          from_room: resident.room,
          created_at: new Date(),
        }).save({ session });
    }
    resident.status = nextStatus;
    await resident.save({ session });
    return { updated: true };
  });

  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json(result);
}
