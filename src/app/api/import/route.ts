import { NextResponse } from "next/server";
import { connectDb, isObjectId, withTransaction } from "@/lib/db";
import { Resident, ResidentImportJob, Room, Property } from "@/lib/models";
import { enqueueResidentImport } from "@/lib/import-queue";
import { MAX_IMPORT_FILE_BYTES, MAX_IMPORT_RECORDS, shouldQueueImport } from "@/lib/import-policy";
import type { ClientSession } from "mongoose";

type ImportRow = {
  name?: string;
  phone?: string;
  email?: string;
  property?: string;
  room?: string;
  balance?: string | number;
};

async function validate(session: ClientSession, rows: ImportRow[]) {
  const seen = new Set<string>();
  const valid: {row:ImportRow;property:string;room:string;roomId?:string;balance:number}[] = [];
  const roomReservations = new Map<string,number>();
  const errors: {row:number;message:string}[] = [];
  const propertyNames = [...new Set(rows.map(row => String(row.property || "").trim()).filter(Boolean))];
  const phones = [...new Set(rows.map(row => String(row.phone || "").trim()).filter(Boolean))];
  const properties = await Property.find({ name: { $in: propertyNames } }).session(session).lean();
  const existingResidents = await Resident.find({ phone: { $in: phones } }).select("phone").session(session).lean();
  const propertiesByName = new Map(properties.map(property => [property.name, property]));
  const rooms = await Room.find({ property_id: { $in: properties.map(property => property._id) } }).session(session).lean();
  const propertyNamesById = new Map(properties.map(property => [property._id.toString(), property.name]));
  const roomsByPropertyAndName = new Map(rooms.map(room => [
    `${propertyNamesById.get(room.property_id.toString())}\u0000${room.name}`,
    room,
  ]));
  const existingPhones = new Set(existingResidents.map(resident => resident.phone));
  for (const [index,row] of rows.entries()) {
    const line=index+2;
    const name=String(row.name||"").trim();
    const phone=String(row.phone||"").trim();
    const property=String(row.property||"").trim();
    const room=String(row.room||"").trim();
    const balance=Number(row.balance||0);
    if (!name || !/^[+()\d\s-]{7,20}$/.test(phone)) {
      errors.push({row:line,message:"Name and valid phone number are required"});
      continue;
    }
    const phoneExists=seen.has(phone) || existingPhones.has(phone);
    if (phoneExists) {
      errors.push({row:line,message:"Phone number already exists in the import or resident list"});
      continue;
    }
    if (!Number.isSafeInteger(balance)||balance<0) {
      errors.push({row:line,message:"Balance must be a non-negative whole number"});
      continue;
    }
    if (!propertiesByName.has(property)) {
      errors.push({row:line,message:"Property does not match an existing property"});
      continue;
    }
    let roomId:string|undefined;
    if (room) {
      const record=roomsByPropertyAndName.get(`${property}\u0000${room}`);
      if (!record) {
        errors.push({row:line,message:"Room does not belong to the selected property"});
        continue;
      }
      const id=record._id.toString();
      const batchReserved=roomReservations.get(id)||0;
      if(record.status==="Maintenance"||record.occupied+record.reserved+batchReserved>=record.capacity) {
        errors.push({row:line,message:"Room has no available beds or is blocked"});
        continue;
      }
      roomId=id;
      roomReservations.set(id,batchReserved+1);
    }
    seen.add(phone);
    valid.push({row:{...row,name,phone},property,room,roomId,balance});
  }
  return {valid,errors};
}

export async function GET(request: Request) {
  await connectDb();
  const jobId = new URL(request.url).searchParams.get("jobId");
  if (!isObjectId(jobId)) return NextResponse.json({ error: "A valid import job ID is required" }, { status: 400 });

  const job = await ResidentImportJob.findById(jobId)
    .select("status total imported skipped errors failure_message")
    .lean();
  if (!job) return NextResponse.json({ error: "Import job not found" }, { status: 404 });

  return NextResponse.json({
    ...job,
    errors: job.errors ? JSON.parse(job.errors) : [],
  });
}

export async function POST(request: Request) {
  await connectDb();
  if (request.headers.get("content-type")?.includes("multipart/form-data")) {
    const form = await request.formData();
    const file = form.get("file");
    const notificationEmail = String(form.get("notificationEmail") || "").trim();
    const recordCount = Number(form.get("recordCount") || 0);
    if (!(file instanceof File) || file.size === 0 || file.size > MAX_IMPORT_FILE_BYTES) {
      return NextResponse.json({ error: "Choose a non-empty CSV file no larger than 8 MiB" }, { status: 413 });
    }
    if (!Number.isInteger(recordCount) || recordCount < 0 || recordCount > MAX_IMPORT_RECORDS) {
      return NextResponse.json({ error: "Imports are limited to 20,000 records" }, { status: 413 });
    }
    if (!shouldQueueImport(file.size, recordCount)) {
      return NextResponse.json({ error: "Small files should use the standard import preview" }, { status: 400 });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(notificationEmail)) {
      return NextResponse.json({ error: "Enter a valid email address for the completion notice" }, { status: 400 });
    }
    const hasSender = process.env.SMTP_FROM || process.env.SMTP_USER;
    if (!process.env.AMQP_URL || !process.env.SMTP_HOST || !process.env.SMTP_PORT || !hasSender) {
      return NextResponse.json({ error: "Background imports require RabbitMQ and SMTP settings on the server" }, { status: 503 });
    }

    const job = await ResidentImportJob.create({
        status: "queued",
        csv: await file.text(),
        fileName: file.name.slice(0, 255),
        file_size_bytes: file.size,
        notification_email: notificationEmail,
        total: recordCount,
    });
    try {
      await enqueueResidentImport(job._id.toString());
    } catch {
      await ResidentImportJob.updateOne({ _id: job._id }, { $set: { status: "failed", csv: "", failure_message: "Could not publish the import to RabbitMQ" } });
      return NextResponse.json({ error: "Could not queue this import. Check RabbitMQ and try again" }, { status: 503 });
    }
    return NextResponse.json({ jobId: job._id.toString(), status: "queued" }, { status: 202 });
  }

  const body = await request.json() as {rows?:ImportRow[];commit?:boolean};
  if (!Array.isArray(body.rows)||body.rows.length===0||body.rows.length>1000) {
    return NextResponse.json({error:"Upload between 1 and 1,000 resident rows"},{status:400});
  }
  const result=await withTransaction(async session=>{
    const checked=await validate(session,body.rows!);
    if (!body.commit) return {valid:checked.valid.length,errors:checked.errors};
    let imported=0;
    for (const entry of checked.valid) {
      const name=String(entry.row.name).trim();
      const resident = new Resident({
          name,
          phone:String(entry.row.phone).trim(),
          email:String(entry.row.email||""),
          room:entry.room,
          property:entry.property,
          status:"Pending",
          balance:entry.balance,
          checkIn:new Date(`${new Date().toISOString().slice(0,10)}T00:00:00.000Z`),
          avatar:name.split(/\s+/).map(part=>part[0]).join("").slice(0,2).toUpperCase(),
      });
      await resident.save({ session });
      if (entry.roomId) {
        const room=await Room.findById(entry.roomId).select("occupied").session(session).lean();
        if (!room) throw new Error("Room disappeared during resident import");
        await Room.updateOne(
          { _id: entry.roomId },
          { $inc: { reserved: 1 }, $set: { status: room.occupied===0?"Reserved":"Partially occupied" } },
          { session },
        );
      }
      imported++;
    }
    return {imported,skipped:body.rows!.length-imported,errors:checked.errors};
  });
  return NextResponse.json(body.commit?result:result,{status:body.commit?201:200});
}
