import { connection, NextResponse } from "next/server";
import { prisma, toApi } from "@/lib/db";

export async function GET() {
  await connection();
  const [properties, rooms, residents, payments, complaints, invoices, expenses, attendance, leaves, visitors, announcements] =
    await Promise.all([
      prisma.property.findMany(),
      prisma.room.findMany(),
      prisma.resident.findMany(),
      prisma.payment.findMany(),
      prisma.complaint.findMany(),
      prisma.invoice.findMany({ orderBy: { id: "desc" } }),
      prisma.expense.findMany({ orderBy: { id: "desc" } }),
      prisma.attendance.findMany({ orderBy: { id: "desc" } }),
      prisma.leaveRequest.findMany({ orderBy: { id: "desc" } }),
      prisma.visitor.findMany({ orderBy: { id: "desc" } }),
      prisma.announcement.findMany({ orderBy: { id: "desc" } }),
    ]);

  return NextResponse.json(toApi({
    properties,
    rooms,
    residents,
    payments,
    complaints,
    invoices,
    expenses,
    attendance,
    leaves,
    visitors,
    announcements,
  }));
}
