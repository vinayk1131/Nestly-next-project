import { connection, NextResponse } from "next/server";
import { connectDb, isObjectId, toApi } from "@/lib/db";
import { LeaveRequest, Resident } from "@/lib/models";

const isValidDate = (value: unknown) => typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

export async function GET() {
  await connection();
  await connectDb();
  const leaves = await LeaveRequest.find().sort({ _id: -1 }).lean();
  return NextResponse.json(toApi(leaves));
}

export async function POST(request: Request) {
  await connectDb();
  const body = await request.json();
  if (!isObjectId(body.resident_id)) {
    return NextResponse.json({ error: "Select a resident, valid date range, and reason" }, { status: 400 });
  }
  const resident = await Resident.findOne({ _id: body.resident_id, status: "Active" }).select("name").lean();
  if (!resident || !isValidDate(body.from_date) || !isValidDate(body.to_date) ||
      body.to_date < body.from_date || !body.reason?.trim()) {
    return NextResponse.json({ error: "Select a resident, valid date range, and reason" }, { status: 400 });
  }
  const leave = await LeaveRequest.create({
    resident_id: resident._id,
    resident_name: resident.name,
    from_date: new Date(`${body.from_date}T00:00:00.000Z`),
    to_date: new Date(`${body.to_date}T00:00:00.000Z`),
    reason: body.reason.trim(),
    status: "Pending",
    created_at: new Date(),
  });
  return NextResponse.json(toApi(leave), { status: 201 });
}

export async function PATCH(request: Request) {
  await connectDb();
  const body = await request.json();
  const id = body.id;
  if (!isObjectId(id) || !["Approved", "Rejected"].includes(body.status)) {
    return NextResponse.json({ error: "A valid leave request and review status are required" }, { status: 400 });
  }
  const result = await LeaveRequest.updateOne({ _id: id, status: "Pending" }, { $set: { status: body.status } });
  if (!result.matchedCount) return NextResponse.json({ error: "Pending leave request not found" }, { status: 404 });
  return NextResponse.json({ updated: true });
}