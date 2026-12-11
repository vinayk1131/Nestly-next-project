import { connection, NextResponse } from "next/server";
import { connectDb, isObjectId, toApi, withTransaction } from "@/lib/db";
import { Property, Room } from "@/lib/models";

export async function GET() {
  await connection();
  await connectDb();
  const rooms = await Room.find().sort({ _id: -1 }).lean();
  return NextResponse.json(toApi(rooms));
}

export async function POST(request: Request) {
  await connectDb();
  const body = await request.json();
  const propertyId = body.property_id;
  const capacity = Number(body.capacity);
  const rent = Number(body.rent);
  if (!isObjectId(propertyId) || !body.name?.trim() || !Number.isInteger(capacity) || capacity < 1 || capacity > 100 || !Number.isSafeInteger(rent) || rent < 0) {
    return NextResponse.json({ error: "Property, room name, positive capacity, and valid rent are required" }, { status: 400 });
  }
  if (!await Property.exists({ _id: propertyId })) {
    return NextResponse.json({ error: "Property not found" }, { status: 404 });
  }
  try {
    const created = await withTransaction(async session => {
      const room = new Room({ property_id: propertyId, name: body.name.trim(), capacity, rent });
      await room.save({ session });
      await Property.updateOne(
        { _id: propertyId },
        { $inc: { total_beds: capacity } },
        { session },
      );
      return room;
    });
    return NextResponse.json(toApi(created), { status: 201 });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === 11000) {
      return NextResponse.json({ error: "That room already exists in this property" }, { status: 409 });
    }
    throw error;
  }
}

export async function PATCH(request: Request) {
  await connectDb();
  const body = await request.json();
  const id = body.id;
  if (!isObjectId(id) || !["Available","Maintenance"].includes(body.status)) {
    return NextResponse.json({ error: "Valid room and room status are required" }, { status: 400 });
  }
  const room = await Room.findById(id).select("occupied reserved capacity").lean();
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
  await Room.updateOne({ _id: id }, { $set: { status } });
  return NextResponse.json({ updated: true });
}
