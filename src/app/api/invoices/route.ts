import { connection, NextResponse } from "next/server";
import { connectDb, toApi, withTransaction } from "@/lib/db";
import { Invoice, Property, Resident, Room } from "@/lib/models";

export async function GET() {
  await connection();
  await connectDb();
  const invoices = await Invoice.find().sort({ _id: -1 }).lean();
  return NextResponse.json(toApi(invoices));
}

export async function POST(request: Request) {
  await connectDb();
  const body = await request.json();
  const cycle = String(body.cycle || new Date().toISOString().slice(0, 7));
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(cycle)) {
    return NextResponse.json({ error: "Billing cycle must use YYYY-MM format" }, { status: 400 });
  }
  const result = await withTransaction(async session => {
    const residents = await Resident.find({ status: "Active", room: { $nin: [null, ""] } }).lean().session(session);
    const propertyNames = [...new Set(residents.map(resident => resident.property).filter(Boolean))];
    const properties = await Property.find({ name: { $in: propertyNames } }).select("name").lean().session(session);
    const propertyIds = new Map(properties.map(property => [property.name, property._id]));
    const rooms = await Room.find({ property_id: { $in: [...propertyIds.values()] } }).lean().session(session);
    const roomsByPropertyAndName = new Map(rooms.map(room => [`${room.property_id.toString()}\u0000${room.name}`, room]));
    const existing = await Invoice.find({ resident_id: { $in: residents.map(resident => resident._id) }, cycle })
      .select("resident_id")
      .lean()
      .session(session);
    const existingResidents = new Set(existing.map(invoice => invoice.resident_id.toString()));
    let created = 0;
    for (const resident of residents) {
      if (!resident.room || !resident.property) continue;
      const propertyId = propertyIds.get(resident.property);
      const room = propertyId ? roomsByPropertyAndName.get(`${propertyId.toString()}\u0000${resident.room}`) : null;
      if (!room || room.rent <= 0) continue;
      if (existingResidents.has(resident._id.toString())) continue;
      await new Invoice({
          resident_id: resident._id,
          resident_name: resident.name,
          cycle,
          amount: room.rent,
          due_date: new Date(`${cycle}-05T00:00:00.000Z`),
        }).save({ session });
      created++;
      await Resident.updateOne({ _id: resident._id }, { $inc: { balance: room.rent } }, { session });
    }
    return { created, skipped: residents.length - created };
  });
  return NextResponse.json({ cycle, ...result }, { status: 201 });
}
