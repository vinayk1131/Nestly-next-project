import { connection, NextResponse } from "next/server";
import { isObjectId, prisma, toApi } from "@/lib/db";

const isValidDate = (value: unknown) => typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

export async function GET() {
  await connection();
  const leaves = await prisma.leaveRequest.findMany({ orderBy: { id: "desc" } });
  return NextResponse.json(toApi(leaves));
}

export async function POST(request: Request) {
  const body = await request.json();
  if (!isObjectId(body.resident_id)) {
    return NextResponse.json({ error: "Select a resident, valid date range, and reason" }, { status: 400 });
  }
  const resident = await prisma.resident.findFirst({
    where: { id: body.resident_id, status: "Active" },
    select: { id: true, name: true },
  });
  if (!resident || !isValidDate(body.from_date) || !isValidDate(body.to_date) ||
      body.to_date < body.from_date || !body.reason?.trim()) {
    return NextResponse.json({ error: "Select a resident, valid date range, and reason" }, { status: 400 });
  }
  const leave = await prisma.leaveRequest.create({
    data: {
      residentId: resident.id,
      residentName: resident.name,
      fromDate: new Date(`${body.from_date}T00:00:00.000Z`),
      toDate: new Date(`${body.to_date}T00:00:00.000Z`),
      reason: body.reason.trim(),
      status: "Pending",
      createdAt: new Date(),
    },
    select: { id: true },
  });
  return NextResponse.json(leave, { status: 201 });
}

export async function PATCH(request: Request) {
  const body = await request.json();
  const id = body.id;
  if (!isObjectId(id) || !["Approved", "Rejected"].includes(body.status)) {
    return NextResponse.json({ error: "A valid leave request and review status are required" }, { status: 400 });
  }
  const result = await prisma.leaveRequest.updateMany({
    where: { id, status: "Pending" },
    data: { status: body.status },
  });
  if (!result.count) return NextResponse.json({ error: "Pending leave request not found" }, { status: 404 });
  return NextResponse.json({ updated: true });
}