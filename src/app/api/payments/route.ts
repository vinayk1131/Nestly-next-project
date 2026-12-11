import { connection, NextResponse } from "next/server";
import { connectDb, isObjectId, toApi, withTransaction } from "@/lib/db";
import { Invoice, Payment, Resident } from "@/lib/models";

export async function GET() {
  await connection();
  await connectDb();
  const payments = await Payment.find().sort({ _id: -1 }).lean();
  return NextResponse.json(toApi(payments));
}

export async function POST(request: Request) {
  await connectDb();
  const body = await request.json();
  const amount = Number(body.amount);
  const status = body.status || "Completed";
  const method = body.method || "UPI";
  if ((body.resident_id ? !isObjectId(body.resident_id) : !body.resident_name) || !Number.isSafeInteger(amount) || amount <= 0 ||
      !["Completed", "Pending"].includes(status) || !["UPI", "Bank transfer", "Cash", "Card"].includes(method)) {
    return NextResponse.json({ error: "Resident and valid amount are required" }, { status: 400 });
  }
  const reference = body.reference || `${method === "UPI" ? "UPI" : "TXN"}-${Date.now().toString().slice(-6)}`;
  try {
    const result = await withTransaction(async session => {
      const resident = body.resident_id
        ? await Resident.findById(body.resident_id).session(session)
        : await Resident.findOne({ name: body.resident_name }).session(session);
      if (!resident) return { error: "Resident not found", status: 404 as const };
      const payment = new Payment({
          resident_id: resident._id,
          resident_name: resident.name,
          amount,
          method,
          status,
          date: new Date(),
          reference,
      });
      await payment.save({ session });

      if (status === "Completed") {
        let remaining = amount;
        const dueInvoices = await Invoice.find({ resident_id: resident._id, status: { $ne: "Paid" } })
          .sort({ cycle: 1, _id: 1 })
          .session(session);
        for (const invoice of dueInvoices) {
          if (remaining <= 0) break;
          const previousPaidAmount = invoice.paid_amount;
          const paidAmount = previousPaidAmount + Math.min(remaining, invoice.amount - previousPaidAmount);
          invoice.paid_amount = paidAmount;
          invoice.status = paidAmount >= invoice.amount ? "Paid" : "Partially paid";
          await invoice.save({ session });
          remaining -= paidAmount - previousPaidAmount;
        }
        resident.balance = Math.max(0, resident.balance - amount);
        await resident.save({ session });
      }
      return { id: payment._id.toString() };
    });
    if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({ id: result.id, reference }, { status: 201 });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === 11000) {
      return NextResponse.json({ error: "This payment reference already exists" }, { status: 409 });
    }
    throw error;
  }
}
