import { connection, NextResponse } from "next/server";
import { prisma, toApi } from "@/lib/db";

export async function GET() {
  await connection();
  const invoices = await prisma.invoice.findMany({ orderBy: { id: "desc" } });
  return NextResponse.json(toApi(invoices));
}

export async function POST(request: Request) {
  const body = await request.json();
  const cycle = String(body.cycle || new Date().toISOString().slice(0, 7));
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(cycle)) {
    return NextResponse.json({ error: "Billing cycle must use YYYY-MM format" }, { status: 400 });
  }
  const result = await prisma.$transaction(async transaction => {
    const residents = await transaction.resident.findMany({
      where: { status: "Active", room: { not: null } },
      select: { id: true, name: true, room: true, property: true },
    });
    let created = 0;
    for (const resident of residents) {
      if (!resident.room || !resident.property) continue;
      const room = await transaction.room.findFirst({
        where: { name: resident.room, property: { name: resident.property } },
        select: { rent: true },
      });
      if (!room || room.rent <= 0) continue;
      const existing = await transaction.invoice.findUnique({
        where: { residentId_cycle: { residentId: resident.id, cycle } },
        select: { id: true },
      });
      if (existing) continue;
      await transaction.invoice.create({
        data: {
          residentId: resident.id,
          residentName: resident.name,
          cycle,
          amount: room.rent,
          dueDate: new Date(`${cycle}-05T00:00:00.000Z`),
        },
      });
      created++;
      await transaction.resident.update({
        where: { id: resident.id },
        data: { balance: { increment: room.rent } },
      });
    }
    return { created, skipped: residents.length - created };
  });
  return NextResponse.json({ cycle, ...result }, { status: 201 });
}
