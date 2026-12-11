import { connection, NextResponse } from "next/server";
import { prisma, toApi } from "@/lib/db";

export async function GET() {
  await connection();
  const announcements = await prisma.announcement.findMany({ orderBy: { id: "desc" } });
  return NextResponse.json(toApi(announcements));
}

export async function POST(request: Request) {
  const body = await request.json();
  if (!body.title?.trim() || !body.message?.trim()) {
    return NextResponse.json({ error: "Announcement title and message are required" }, { status: 400 });
  }
  const announcement = await prisma.announcement.create({
    data: {
      title: body.title.trim(),
      message: body.message.trim(),
      audience: String(body.audience || "All residents"),
      createdAt: new Date(),
    },
    select: { id: true },
  });
  return NextResponse.json(announcement, { status: 201 });
}