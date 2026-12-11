import { connection, NextResponse } from "next/server";
import { connectDb, withTransaction } from "@/lib/db";
import { Setting } from "@/lib/models";

export async function GET() {
  await connection();
  await connectDb();
  const rows = await Setting.find().lean();
  return NextResponse.json(Object.fromEntries(rows.map(row => [row._id, row.value])));
}

export async function PUT(request: Request) {
  await connectDb();
  const body = await request.json();
  if (!body.organizationName?.trim() || !["INR"].includes(body.currency) || !body.timezone) {
    return NextResponse.json({ error: "Organization name, currency, and timezone are required" }, { status: 400 });
  }
  await withTransaction(async session => {
    const settings = [
      ["organizationName",body.organizationName.trim()],
      ["currency",body.currency],
      ["timezone",body.timezone],
    ];
    for (const [key, value] of settings) {
      await Setting.updateOne(
        { _id: key },
        { $set: { value }, $setOnInsert: { _id: key } },
        { upsert: true, session },
      );
    }
  });
  return NextResponse.json({ saved: true });
}
