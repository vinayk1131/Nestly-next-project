import { connection, NextResponse } from "next/server";
import { prisma, toApi } from "@/lib/db";

export async function GET() {
  await connection();
  const visitors = await prisma.visitor.findMany({ orderBy: { id: "desc" } });
  return NextResponse.json(toApi(visitors));
}

export async function POST(request: Request) {
  const body = await request.json();
  const visitorName = String(body.visitor_name || "").trim();
  const residentName = String(body.resident_name || "").trim();
  if (!visitorName || !residentName) {
    return NextResponse.json({ error: "Visitor and host resident names are required" }, { status: 400 });
  }
  const resident = await prisma.resident.findFirst({
    where: { name: residentName, status: "Active" },
    select: { id: true },
  });
  if (!resident) return NextResponse.json({ error: "Active host resident not found" }, { status: 404 });
  const visitor = await prisma.visitor.create({
    data: {
      visitorName,
      residentName,
      phone: String(body.phone || ""),
      purpose: String(body.purpose || ""),
      entryTime: new Date(),
      status: "Inside",
    },
    select: { id: true },
  });
  return NextResponse.json(visitor, { status: 201 });
}

export async function PATCH(request: Request) {
  const body = await request.json();
  const id = Number(body.id);
  if (!Number.isInteger(id) || id < 1) {
    return NextResponse.json({ error: "A valid visitor ID is required" }, { status: 400 });
  }
  const result = await prisma.visitor.updateMany({
    where: { id, status: "Inside" },
    data: { status: "Exited", exitTime: new Date() },
  });
  if (!result.count) return NextResponse.json({ error: "Visitor is already checked out or not found" }, { status: 404 });
  return NextResponse.json({ updated: true });
}