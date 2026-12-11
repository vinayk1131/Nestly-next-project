import { connection, NextResponse } from "next/server";
import { isObjectId, prisma, toApi } from "@/lib/db";

const today = () => new Date().toISOString().slice(0, 10);
const isValidDate = (value: unknown) => typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

export async function GET() {
  await connection();
  const attendance = await prisma.attendance.findMany({ orderBy: { id: "desc" } });
  return NextResponse.json(toApi(attendance));
}

export async function POST(request: Request) {
  const body = await request.json();
  if (!isObjectId(body.resident_id)) {
    return NextResponse.json({ error: "Choose an active resident and valid attendance status and date" }, { status: 400 });
  }
  const resident = await prisma.resident.findFirst({
    where: { id: body.resident_id, status: "Active" },
    select: { id: true, name: true },
  });
  const date = body.date || today();
  if (!resident || !["Present", "Absent", "On leave"].includes(body.status) || !isValidDate(date)) {
    return NextResponse.json({ error: "Choose an active resident and valid attendance status and date" }, { status: 400 });
  }
  await prisma.attendance.upsert({
    where: { residentId_date: { residentId: resident.id, date: new Date(`${date}T00:00:00.000Z`) } },
    create: {
      residentId: resident.id,
      residentName: resident.name,
      date: new Date(`${date}T00:00:00.000Z`),
      status: body.status,
      note: String(body.note || ""),
    },
    update: { status: body.status, note: String(body.note || "") },
  });
  return NextResponse.json({ saved: true }, { status: 201 });
}