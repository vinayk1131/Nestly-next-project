import { connection, NextResponse } from "next/server";
import { connectDb, isObjectId, toApi } from "@/lib/db";
import { Complaint, Resident } from "@/lib/models";

export async function GET() {
  await connection();
  await connectDb();
  const complaints = await Complaint.find().sort({ _id: -1 }).lean();
  return NextResponse.json(toApi(complaints));
}

export async function POST(request: Request) {
  await connectDb();
  const body = await request.json();
  if (!body.title || !body.resident_name) {
    return NextResponse.json({ error: "Title and resident are required" }, { status: 400 });
  }
  const resident = await Resident.findOne({ name: body.resident_name }).select("_id").lean();
  if (!resident) return NextResponse.json({ error: "Resident not found" }, { status: 404 });
  const complaint = await Complaint.create({
    resident_name: body.resident_name,
    category: body.category || "General",
    title: body.title,
    status: body.status || "Open",
    priority: body.priority || "Medium",
    date: new Date(),
  });
  return NextResponse.json(toApi(complaint), { status: 201 });
}

export async function PATCH(request: Request) {
  await connectDb();
  const body = await request.json();
  if (!isObjectId(body.id) || !["Open", "In progress", "Resolved"].includes(body.status)) {
    return NextResponse.json({ error: "A valid complaint and status are required" }, { status: 400 });
  }
  const result = await Complaint.updateOne({ _id: body.id }, { $set: { status: body.status } });
  if (!result.matchedCount) return NextResponse.json({ error: "Complaint not found" }, { status: 404 });
  return NextResponse.json({ updated: true });
}
