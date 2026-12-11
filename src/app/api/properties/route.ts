import { connection, NextResponse } from "next/server";
import { connectDb, toApi } from "@/lib/db";
import { Property } from "@/lib/models";

export async function GET() {
  await connection();
  await connectDb();
  const properties = await Property.find().sort({ _id: 1 }).lean();
  return NextResponse.json(toApi(properties));
}

export async function POST(request: Request) {
  await connectDb();
  const body = await request.json();
  if (!body.name?.trim() || !body.address?.trim() || !body.city?.trim()) {
    return NextResponse.json({ error: "Name, address, and city are required" }, { status: 400 });
  }
  try {
    const property = await Property.create({ name: body.name.trim(), address: body.address.trim(), city: body.city.trim() });
    return NextResponse.json(toApi(property), { status: 201 });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === 11000) {
      return NextResponse.json({ error: "A property with that name already exists" }, { status: 409 });
    }
    throw error;
  }
}
