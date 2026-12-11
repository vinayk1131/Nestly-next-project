import { connection, NextResponse } from "next/server";
import { prisma, toApi } from "@/lib/db";

export async function GET() {
  await connection();
  const properties = await prisma.property.findMany({ orderBy: { id: "asc" } });
  return NextResponse.json(toApi(properties));
}

export async function POST(request: Request) {
  const body = await request.json();
  if (!body.name?.trim() || !body.address?.trim() || !body.city?.trim()) {
    return NextResponse.json({ error: "Name, address, and city are required" }, { status: 400 });
  }
  try {
    const property = await prisma.property.create({
      data: { name: body.name.trim(), address: body.address.trim(), city: body.city.trim() },
      select: { id: true },
    });
    return NextResponse.json(property, { status: 201 });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      return NextResponse.json({ error: "A property with that name already exists" }, { status: 409 });
    }
    throw error;
  }
}
