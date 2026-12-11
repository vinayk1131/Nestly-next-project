import { connection, NextResponse } from "next/server";
import { isObjectId, prisma, toApi } from "@/lib/db";

export async function GET() {
  await connection();
  const payments = await prisma.payment.findMany({ orderBy: { id: "desc" } });
  return NextResponse.json(toApi(payments));
}

export async function POST(request: Request) {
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
    const result = await prisma.$transaction(async transaction => {
      const resident = body.resident_id
        ? await transaction.resident.findUnique({ where: { id: body.resident_id } })
        : await transaction.resident.findFirst({ where: { name: body.resident_name } });
      if (!resident) return { error: "Resident not found", status: 404 as const };
      const payment = await transaction.payment.create({
        data: {
          residentId: resident.id,
          residentName: resident.name,
          amount,
          method,
          status,
          date: new Date(),
          reference,
        },
        select: { id: true },
      });

      if (status === "Completed") {
        let remaining = amount;
        const dueInvoices = await transaction.invoice.findMany({
          where: { residentId: resident.id, status: { not: "Paid" } },
          orderBy: [{ cycle: "asc" }, { id: "asc" }],
        });
        for (const invoice of dueInvoices) {
          if (remaining <= 0) break;
          const paidAmount = invoice.paidAmount + Math.min(remaining, invoice.amount - invoice.paidAmount);
          await transaction.invoice.update({
            where: { id: invoice.id },
            data: { paidAmount, status: paidAmount >= invoice.amount ? "Paid" : "Partially paid" },
          });
          remaining -= paidAmount - invoice.paidAmount;
        }
        await transaction.resident.update({
          where: { id: resident.id },
          data: { balance: Math.max(0, resident.balance - amount) },
        });
      }
      return { id: payment.id };
    });
    if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({ id: result.id, reference }, { status: 201 });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      return NextResponse.json({ error: "This payment reference already exists" }, { status: 409 });
    }
    throw error;
  }
}
