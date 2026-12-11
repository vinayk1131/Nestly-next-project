import { connection, NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export async function GET() {
  await connection();
  const rows = await prisma.setting.findMany();
  return NextResponse.json(Object.fromEntries(rows.map(row => [row.key,row.value])));
}

export async function PUT(request: Request) {
  const body = await request.json();
  if (!body.organizationName?.trim() || !["INR"].includes(body.currency) || !body.timezone) {
    return NextResponse.json({ error: "Organization name, currency, and timezone are required" }, { status: 400 });
  }
  await prisma.$transaction([
    ...[
      ["organizationName",body.organizationName.trim()],
      ["currency",body.currency],
      ["timezone",body.timezone],
    ].map(([key, value]) => prisma.setting.upsert({
      where: { key },
      create: { key, value },
      update: { value },
    })),
  ]);
  return NextResponse.json({ saved: true });
}
