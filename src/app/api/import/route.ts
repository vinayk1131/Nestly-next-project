import { NextResponse } from "next/server";
import { isObjectId, prisma } from "@/lib/db";
import { enqueueResidentImport } from "@/lib/import-queue";
import { MAX_IMPORT_FILE_BYTES, MAX_IMPORT_RECORDS, shouldQueueImport } from "@/lib/import-policy";
import type { Prisma } from "@prisma/client";

type ImportRow = {
  name?: string;
  phone?: string;
  email?: string;
  property?: string;
  room?: string;
  balance?: string | number;
};

async function validate(transaction: Prisma.TransactionClient, rows: ImportRow[]) {
  const seen = new Set<string>();
  const valid: {row:ImportRow;property:string;room:string;roomId?:string;balance:number}[] = [];
  const roomReservations = new Map<string,number>();
  const errors: {row:number;message:string}[] = [];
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
    const phoneExists=seen.has(phone) || Boolean(await transaction.resident.findUnique({where:{phone},select:{id:true}}));
    if (phoneExists) {
      errors.push({row:line,message:"Phone number already exists in the import or resident list"});
      continue;
    }
    if (!Number.isSafeInteger(balance)||balance<0) {
      errors.push({row:line,message:"Balance must be a non-negative whole number"});
      continue;
    }
    if (!property || !await transaction.property.findUnique({where:{name:property},select:{id:true}})) {
      errors.push({row:line,message:"Property does not match an existing property"});
      continue;
    }
    let roomId:string|undefined;
    if (room) {
      const record=await transaction.room.findFirst({
        where:{name:room,property:{name:property}},
        select:{id:true,capacity:true,occupied:true,reserved:true,status:true},
      });
      if (!record) {
        errors.push({row:line,message:"Room does not belong to the selected property"});
        continue;
      }
      const batchReserved=roomReservations.get(record.id)||0;
      if(record.status==="Maintenance"||record.occupied+record.reserved+batchReserved>=record.capacity) {
        errors.push({row:line,message:"Room has no available beds or is blocked"});
        continue;
      }
      roomId=record.id;
      roomReservations.set(record.id,batchReserved+1);
    }
    seen.add(phone);
    valid.push({row:{...row,name,phone},property,room,roomId,balance});
  }
  return {valid,errors};
}

export async function GET(request: Request) {
  const jobId = new URL(request.url).searchParams.get("jobId");
  if (!isObjectId(jobId)) return NextResponse.json({ error: "A valid import job ID is required" }, { status: 400 });

  const job = await prisma.residentImportJob.findUnique({
    where: { id: jobId },
    select: { status: true, total: true, imported: true, skipped: true, errors: true, failureMessage: true },
  });
  if (!job) return NextResponse.json({ error: "Import job not found" }, { status: 404 });

  return NextResponse.json({
    ...job,
    errors: job.errors ? JSON.parse(job.errors) : [],
  });
}

export async function POST(request: Request) {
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

    const job = await prisma.residentImportJob.create({
      data: {
        status: "queued",
        csv: await file.text(),
        fileName: file.name.slice(0, 255),
        fileSizeBytes: file.size,
        notificationEmail,
        total: recordCount,
      },
      select: { id: true },
    });
    try {
      await enqueueResidentImport(job.id);
    } catch {
      await prisma.residentImportJob.update({
        where: { id: job.id },
        data: { status: "failed", csv: "", failureMessage: "Could not publish the import to RabbitMQ" },
      });
      return NextResponse.json({ error: "Could not queue this import. Check RabbitMQ and try again" }, { status: 503 });
    }
    return NextResponse.json({ jobId: job.id, status: "queued" }, { status: 202 });
  }

  const body = await request.json() as {rows?:ImportRow[];commit?:boolean};
  if (!Array.isArray(body.rows)||body.rows.length===0||body.rows.length>1000) {
    return NextResponse.json({error:"Upload between 1 and 1,000 resident rows"},{status:400});
  }
  const result=await prisma.$transaction(async transaction=>{
    const checked=await validate(transaction,body.rows!);
    if (!body.commit) return {valid:checked.valid.length,errors:checked.errors};
    let imported=0;
    for (const entry of checked.valid) {
      const name=String(entry.row.name).trim();
      await transaction.resident.create({
        data:{
          name,
          phone:String(entry.row.phone).trim(),
          email:String(entry.row.email||""),
          room:entry.room,
          property:entry.property,
          status:"Pending",
          balance:entry.balance,
          checkIn:new Date(`${new Date().toISOString().slice(0,10)}T00:00:00.000Z`),
          avatar:name.split(/\s+/).map(part=>part[0]).join("").slice(0,2).toUpperCase(),
        },
      });
      if (entry.roomId) {
        const room=await transaction.room.findUniqueOrThrow({where:{id:entry.roomId},select:{occupied:true}});
        await transaction.room.update({
          where:{id:entry.roomId},
          data:{reserved:{increment:1},status:room.occupied===0?"Reserved":"Partially occupied"},
        });
      }
      imported++;
    }
    return {imported,skipped:body.rows!.length-imported,errors:checked.errors};
  });
  return NextResponse.json(body.commit?result:result,{status:body.commit?201:200});
}
