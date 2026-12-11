import { connection, NextResponse } from "next/server";
import { connectDb, isObjectId, toApi } from "@/lib/db";
import { Attendance, Resident } from "@/lib/models";

const today = () => new Date().toISOString().slice(0, 10);
const isValidDate = (value: unknown) => typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

export async function GET() {
  await connection();
  await connectDb();
  const attendance = await Attendance.find().sort({ _id: -1 }).lean();
  return NextResponse.json(toApi(attendance));
}

export async function POST(request: Request) {
  await connectDb();
  const body = await request.json();
  if (!isObjectId(body.resident_id)) {
    return NextResponse.json({ error: "Choose an active resident and valid attendance status and date" }, { status: 400 });
  }
  const resident = await Resident.findOne({ _id: body.resident_id, status: "Active" }).select("name").lean();
  const date = body.date || today();
  if (!resident || !["Present", "Absent", "On leave"].includes(body.status) || !isValidDate(date)) {
    return NextResponse.json({ error: "Choose an active resident and valid attendance status and date" }, { status: 400 });
  }
  const attendanceDate = new Date(`${date}T00:00:00.000Z`);
  await Attendance.findOneAndUpdate(
    { resident_id: resident._id, date: attendanceDate },
    {
      $set: { status: body.status, note: String(body.note || "") },
      $setOnInsert: { resident_id: resident._id, resident_name: resident.name, date: attendanceDate },
    },
    { upsert: true, returnDocument: "after", runValidators: true },
  );
  return NextResponse.json({ saved: true }, { status: 201 });
}