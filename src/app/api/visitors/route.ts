import { connection, NextResponse } from "next/server";
import { connectDb, isObjectId, toApi } from "@/lib/db";
import { Resident, Visitor } from "@/lib/models";

export async function GET() {
  await connection();
  await connectDb();
  const visitors = await Visitor.find().sort({ _id: -1 }).lean();
  return NextResponse.json(toApi(visitors));
}

export async function POST(request: Request) {
  await connectDb();
  const body = await request.json();
  const visitorName = String(body.visitor_name || "").trim();
  const residentName = String(body.resident_name || "").trim();
  if (!visitorName || !residentName) {
    return NextResponse.json({ error: "Visitor and host resident names are required" }, { status: 400 });
  }
  const resident = await Resident.exists({ name: residentName, status: "Active" });
  if (!resident) return NextResponse.json({ error: "Active host resident not found" }, { status: 404 });
  const visitor = await Visitor.create({
    visitor_name: visitorName,
    resident_name: residentName,
    phone: String(body.phone || ""),
    purpose: String(body.purpose || ""),
    entry_time: new Date(),
    status: "Inside",
  });
  return NextResponse.json(toApi(visitor), { status: 201 });
}

export async function PATCH(request: Request) {
  await connectDb();
  const body = await request.json();
  const id = body.id;
  if (!isObjectId(id)) {
    return NextResponse.json({ error: "A valid visitor ID is required" }, { status: 400 });
  }
  const result = await Visitor.updateOne({ _id: id, status: "Inside" }, { $set: { status: "Exited", exit_time: new Date() } });
  if (!result.matchedCount) return NextResponse.json({ error: "Visitor is already checked out or not found" }, { status: 404 });
  return NextResponse.json({ updated: true });
}