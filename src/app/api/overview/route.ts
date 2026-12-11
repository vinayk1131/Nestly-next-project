import { connection, NextResponse } from "next/server";
import { connectDb, toApi } from "@/lib/db";
import { Announcement, Attendance, Complaint, Expense, Invoice, LeaveRequest, Payment, Property, Resident, Room, Visitor } from "@/lib/models";

export async function GET() {
  await connection();
  await connectDb();
  const [properties, rooms, residents, payments, complaints, invoices, expenses, attendance, leaves, visitors, announcements] =
    await Promise.all([
      Property.find().lean(),
      Room.find().lean(),
      Resident.find().lean(),
      Payment.find().lean(),
      Complaint.find().lean(),
      Invoice.find().sort({ _id: -1 }).lean(),
      Expense.find().sort({ _id: -1 }).lean(),
      Attendance.find().sort({ _id: -1 }).lean(),
      LeaveRequest.find().sort({ _id: -1 }).lean(),
      Visitor.find().sort({ _id: -1 }).lean(),
      Announcement.find().sort({ _id: -1 }).lean(),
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
