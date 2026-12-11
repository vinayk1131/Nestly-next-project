import { connection, NextResponse } from "next/server";
import { connectDb, toApi } from "@/lib/db";
import { Expense } from "@/lib/models";

const today = () => new Date().toISOString().slice(0, 10);

export async function GET() {
  await connection();
  await connectDb();
  const expenses = await Expense.find().sort({ _id: -1 }).lean();
  return NextResponse.json(toApi(expenses));
}

export async function POST(request: Request) {
  await connectDb();
  const body = await request.json();
  const amount = Number(body.amount);
  if (!body.category?.trim() || !body.description?.trim() || !Number.isSafeInteger(amount) || amount <= 0) {
    return NextResponse.json({ error: "Category, description, and a positive whole-rupee amount are required" }, { status: 400 });
  }
  const expense = await Expense.create({
    category: body.category.trim(),
    description: body.description.trim(),
    amount,
    vendor: String(body.vendor || ""),
    date: new Date(`${today()}T00:00:00.000Z`),
  });
  return NextResponse.json(toApi(expense), { status: 201 });
}