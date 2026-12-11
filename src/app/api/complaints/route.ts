import { connection, NextResponse } from "next/server";
import { prisma, toApi } from "@/lib/db";

export async function GET() {
  await connection();
  const complaints = await prisma.complaint.findMany({ orderBy: { id: "desc" } });
  return NextResponse.json(toApi(complaints));
}

export async function POST(request: Request) {
  const body = await request.json();
  if (!body.title || !body.resident_name) {
    return NextResponse.json({ error: "Title and resident are required" }, { status: 400 });
  }
  const resident = await prisma.resident.findFirst({ where: { name: body.resident_name }, select: { id: true } });
  if (!resident) return NextResponse.json({ error: "Resident not found" }, { status: 404 });
  const complaint = await prisma.complaint.create({
    data: {
      residentName: body.resident_name,
      category: body.category || "General",
      title: body.title,
      status: body.status || "Open",
      priority: body.priority || "Medium",
      date: new Date(),
    },
    select: { id: true },
  });
  return NextResponse.json(complaint, { status: 201 });
}

export async function PATCH(request: Request) {
  const body = await request.json();
  if (!Number.isInteger(Number(body.id)) || !["Open", "In progress", "Resolved"].includes(body.status)) {
    return NextResponse.json({ error: "A valid complaint and status are required" }, { status: 400 });
  }
  const result = await prisma.complaint.updateMany({ where: { id: Number(body.id) }, data: { status: body.status } });
  if (!result.count) return NextResponse.json({ error: "Complaint not found" }, { status: 404 });
  return NextResponse.json({ updated: true });
}
