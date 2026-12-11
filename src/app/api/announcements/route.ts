import { connection, NextResponse } from "next/server";
import { connectDb, toApi } from "@/lib/db";
import { Announcement } from "@/lib/models";

export async function GET() {
  await connection();
  await connectDb();
  const announcements = await Announcement.find().sort({ _id: -1 }).lean();
  return NextResponse.json(toApi(announcements));
}

export async function POST(request: Request) {
  await connectDb();
  const body = await request.json();
  if (!body.title?.trim() || !body.message?.trim()) {
    return NextResponse.json({ error: "Announcement title and message are required" }, { status: 400 });
  }
  const announcement = await Announcement.create({
    title: body.title.trim(),
    message: body.message.trim(),
    audience: String(body.audience || "All residents"),
    created_at: new Date(),
  });
  return NextResponse.json(toApi(announcement), { status: 201 });
}