import { connection, NextResponse } from "next/server";
import { prisma, toApi } from "@/lib/db";

const today = () => new Date().toISOString().slice(0, 10);

export async function GET() {
  await connection();
  const expenses = await prisma.expense.findMany({ orderBy: { id: "desc" } });
  return NextResponse.json(toApi(expenses));
}

export async function POST(request: Request) {
  const body = await request.json();
  const amount = Number(body.amount);
  if (!body.category?.trim() || !body.description?.trim() || !Number.isSafeInteger(amount) || amount <= 0) {
    return NextResponse.json({ error: "Category, description, and a positive whole-rupee amount are required" }, { status: 400 });
  }
  const expense = await prisma.expense.create({
    data: {
      category: body.category.trim(),
      description: body.description.trim(),
      amount,
      vendor: String(body.vendor || ""),
      date: new Date(`${today()}T00:00:00.000Z`),
    },
    select: { id: true },
  });
  return NextResponse.json(expense, { status: 201 });
}