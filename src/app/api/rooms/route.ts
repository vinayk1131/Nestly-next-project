import { connection, NextResponse } from "next/server";
import { prisma, toApi } from "@/lib/db";

export async function GET() {
  await connection();
  const rooms = await prisma.room.findMany({ orderBy: { id: "desc" } });
  return NextResponse.json(toApi(rooms));
}

export async function POST(request: Request) {
  const body = await request.json();
  const propertyId = Number(body.property_id);
  const capacity = Number(body.capacity);
  const rent = Number(body.rent);
  if (!propertyId || !body.name?.trim() || !Number.isInteger(capacity) || capacity < 1 || capacity > 100 || !Number.isSafeInteger(rent) || rent < 0) {
    return NextResponse.json({ error: "Property, room name, positive capacity, and valid rent are required" }, { status: 400 });
  }
  if (!await prisma.property.findUnique({ where: { id: propertyId }, select: { id: true } })) {
    return NextResponse.json({ error: "Property not found" }, { status: 404 });
  }
  try {
    const created = await prisma.$transaction(async transaction => {
      const room = await transaction.room.create({
        data: { propertyId, name: body.name.trim(), capacity, rent },
        select: { id: true },
      });
      await transaction.property.update({ where: { id: propertyId }, data: { totalBeds: { increment: capacity } } });
      return room;
    });
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      return NextResponse.json({ error: "That room already exists in this property" }, { status: 409 });
    }
    throw error;
  }
}

export async function PATCH(request: Request) {
  const body = await request.json();
  const id = Number(body.id);
  if (!Number.isInteger(id) || id < 1 || !["Available","Maintenance"].includes(body.status)) {
    return NextResponse.json({ error: "Valid room and room status are required" }, { status: 400 });
  }
  const room = await prisma.room.findUnique({ where: { id }, select: { id: true, occupied: true, reserved: true, capacity: true } });
  if (!room) return NextResponse.json({ error: "Room not found" }, { status: 404 });
  if (body.status === "Maintenance" && (room.occupied > 0 || room.reserved > 0)) {
    return NextResponse.json({ error: "A room with current or reserved residents cannot be blocked for maintenance" }, { status: 409 });
  }
  const status = body.status === "Maintenance"
    ? "Maintenance"
    : room.occupied === 0 && room.reserved > 0
      ? "Reserved"
      : room.occupied === 0
        ? "Available"
        : room.occupied >= room.capacity
          ? "Occupied"
          : "Partially occupied";
  await prisma.room.update({ where: { id }, data: { status } });
  return NextResponse.json({ updated: true });
}
