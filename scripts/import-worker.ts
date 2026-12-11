import amqp from "amqplib";
import nodemailer from "nodemailer";
import mongoose from "mongoose";
import { connectDb } from "../src/lib/db";
import { Property, Resident, ResidentImportJob, Room } from "../src/lib/models";

const queueName = process.env.IMPORT_QUEUE_NAME || "resident-imports";
const maxRecords = 20_000;
const batchSize = 250;

for (const key of ["MONGODB_URI", "AMQP_URL", "SMTP_HOST", "SMTP_PORT"]) {
  if (!process.env[key]) throw new Error(`${key} is required to run the resident import worker.`);
}
if (!process.env.SMTP_FROM && !process.env.SMTP_USER) {
  throw new Error("Set SMTP_FROM or SMTP_USER so import notifications have a sender address.");
}

function parseCsv(text: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (character === '"' && quoted && text[index + 1] === '"') {
      cell += '"';
      index++;
    } else if (character === '"') {
      quoted = !quoted;
    } else if (character === "," && !quoted) {
      row.push(cell.trim());
      cell = "";
    } else if ((character === "\n" || character === "\r") && !quoted) {
      if (character === "\r" && text[index + 1] === "\n") index++;
      row.push(cell.trim());
      cell = "";
      if (row.some(value => value !== "")) rows.push(row);
      row = [];
    } else {
      cell += character;
    }
  }
  row.push(cell.trim());
  if (row.some(value => value !== "")) rows.push(row);
  return rows;
}

function getTransporter() {
  const port = Number(process.env.SMTP_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("SMTP_PORT must be a valid port number.");
  const password = process.env.SMTP_PASSWORD || process.env.SMTP_PASS;
  const auth = process.env.SMTP_USER && password ? { user: process.env.SMTP_USER, pass: password } : undefined;
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: process.env.SMTP_SECURE === "true",
    ...(auth ? { auth } : {}),
  });
}

async function sendNotice(job: { notification_email: string; fileName: string }, subject: string, text: string) {
  const from = process.env.SMTP_FROM ||
    `"${(process.env.SMTP_FROM_NAME || "Nestly").replaceAll('"', "")}" <${process.env.SMTP_USER}>`;
  await getTransporter().sendMail({ from, to: job.notification_email, subject, text });
}

function dateOnly(value: string) {
  return new Date(`${value}T00:00:00.000Z`);
}

async function processJob(jobId: string) {
  await connectDb();
  const job = await ResidentImportJob.findById(jobId);
  if (!job || job.status === "completed") return;

  job.status = "processing";
  await job.save();
  let total = 0;
  let imported = 0;
  const errors: { row: number; message: string }[] = [];
  let omittedErrors = 0;

  try {
    const csvRows = parseCsv(job.csv);
    const headers = csvRows.shift()?.map(value => value.toLowerCase().replaceAll(" ", "_")) || [];
    const missing = ["name", "phone", "property"].filter(header => !headers.includes(header));
    if (missing.length) throw new Error(`Missing required CSV columns: ${missing.join(", ")}`);
    if (new Set(headers).size !== headers.length) throw new Error("CSV column names must be unique.");

    const rows = csvRows.map(values => Object.fromEntries(headers.map((header, index) => [header, values[index] || ""])));
    total = rows.length;
    if (total === 0) throw new Error("The CSV contains no resident records.");
    if (total > maxRecords) throw new Error(`Imports are limited to ${maxRecords.toLocaleString()} records.`);
    job.total = total;
    await job.save();

    const phones = [...new Set(rows.map(row => String(row.phone || "").trim()).filter(Boolean))];
    const propertyNames = [...new Set(rows.map(row => String(row.property || "").trim()).filter(Boolean))];
    const [existingResidents, properties] = await Promise.all([
      Resident.find({ phone: { $in: phones } }).select("phone").lean(),
      Property.find({ name: { $in: propertyNames } }).select("name").lean(),
    ]);
    const existingPhones = new Set(existingResidents.map(resident => resident.phone));
    const propertiesByName = new Map(properties.map(property => [property.name, property]));
    const propertyNamesById = new Map(properties.map(property => [property._id.toString(), property.name]));
    const rooms = await Room.find({ property_id: { $in: properties.map(property => property._id) } }).lean();
    const roomsByPropertyAndName = new Map(rooms.map(room => [
      `${propertyNamesById.get(room.property_id.toString())}\u0000${room.name}`,
      room,
    ]));
    const reservations = new Map<string, number>();
    const seenPhones = new Set(existingPhones);
    const valid: { name: string; phone: string; email: string; property: string; room: string; roomId?: string; balance: number }[] = [];
    const addError = (row: number, message: string) => {
      if (errors.length < 100) errors.push({ row, message });
      else omittedErrors++;
    };

    for (const [index, row] of rows.entries()) {
      const line = index + 2;
      const name = String(row.name || "").trim();
      const phone = String(row.phone || "").trim();
      const propertyName = String(row.property || "").trim();
      const roomName = String(row.room || "").trim();
      const balance = Number(row.balance || 0);
      if (!name || !/^[+()\d\s-]{7,20}$/.test(phone)) {
        addError(line, "Name and valid phone number are required");
        continue;
      }
      if (seenPhones.has(phone)) {
        addError(line, "Phone number already exists in the import or resident list");
        continue;
      }
      if (!Number.isSafeInteger(balance) || balance < 0) {
        addError(line, "Balance must be a non-negative whole number");
        continue;
      }
      if (!propertiesByName.has(propertyName)) {
        addError(line, "Property does not match an existing property");
        continue;
      }
      const room = roomName ? roomsByPropertyAndName.get(`${propertyName}\u0000${roomName}`) : null;
      if (roomName && !room) {
        addError(line, "Room does not belong to the selected property");
        continue;
      }
      const roomId = room?._id.toString();
      const roomReserved = roomId ? reservations.get(roomId) || 0 : 0;
      if (room && (room.status === "Maintenance" || room.occupied + room.reserved + roomReserved >= room.capacity)) {
        addError(line, "Room has no available beds or is blocked");
        continue;
      }
      seenPhones.add(phone);
      if (roomId) reservations.set(roomId, roomReserved + 1);
      valid.push({ name, phone, email: String(row.email || ""), property: propertyName, room: roomName, roomId, balance });
    }

    const checkIn = dateOnly(new Date().toISOString().slice(0, 10));
    for (let offset = 0; offset < valid.length; offset += batchSize) {
      const batch = valid.slice(offset, offset + batchSize);
      const batchReservations = new Map<string, number>();
      for (const entry of batch) {
        if (entry.roomId) batchReservations.set(entry.roomId, (batchReservations.get(entry.roomId) || 0) + 1);
      }
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          await Resident.insertMany(batch.map(entry => ({
            name: entry.name,
            phone: entry.phone,
            email: entry.email,
            room: entry.room,
            property: entry.property,
            status: "Pending",
            balance: entry.balance,
            check_in: checkIn,
            avatar: entry.name.split(/\s+/).map(part => part[0]).join("").slice(0, 2).toUpperCase(),
          })), { session });
          for (const [roomId, count] of batchReservations) {
            const room = rooms.find(candidate => candidate._id.toString() === roomId);
            if (!room) throw new Error("Room disappeared during resident import");
            await Room.updateOne(
              { _id: roomId },
              { $inc: { reserved: count }, $set: { status: room.occupied === 0 ? "Reserved" : "Partially occupied" } },
              { session },
            );
          }
        });
      } finally {
        await session.endSession();
      }
      imported += batch.length;
      job.imported = imported;
      await job.save();
    }

    const skipped = total - imported;
    job.status = "completed";
    job.csv = "";
    job.skipped = skipped;
    job.errors = JSON.stringify({ items: errors, omitted: omittedErrors });
    job.completed_at = new Date();
    await job.save();
    const errorSummary = errors.length
      ? `\n\nExamples of skipped rows:\n${errors.map(issue => `Row ${issue.row}: ${issue.message}`).join("\n")}${omittedErrors ? `\n${omittedErrors} additional row errors omitted.` : ""}`
      : "";
    try {
      await sendNotice(
        job,
        `Resident import completed: ${job.fileName}`,
        `Your resident import has completed.\n\nFile: ${job.fileName}\nRecords: ${total}\nImported: ${imported}\nSkipped: ${skipped}${errorSummary}`,
      );
    } catch (mailError) {
      console.error("Resident import completed but email notification failed", mailError);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected import worker error";
    job.status = "failed";
    job.csv = "";
    job.total = total;
    job.imported = imported;
    job.skipped = Math.max(0, total - imported);
    job.failure_message = message;
    job.completed_at = new Date();
    await job.save();
    try {
      await sendNotice(
        job,
        `Resident import failed: ${job.fileName}`,
        `Your resident import could not be completed.\n\nFile: ${job.fileName}\nImported before failure: ${imported}\nError: ${message}`,
      );
    } catch (mailError) {
      console.error("Could not send resident import failure email", mailError);
    }
  }
}

async function startWorker() {
  await connectDb();
  const connection = await amqp.connect(process.env.AMQP_URL!);
  const channel = await connection.createChannel();
  await channel.assertQueue(queueName, { durable: true });
  await channel.prefetch(1);

  console.log(`Resident import worker is waiting on ${queueName}.`);
  await channel.consume(queueName, async message => {
    if (!message) return;
    try {
      const payload = JSON.parse(message.content.toString());
      if (typeof payload.jobId !== "string") throw new Error("Queue message has no job ID.");
      await processJob(payload.jobId);
      channel.ack(message);
    } catch (error) {
      console.error("Resident import queue message failed", error);
      channel.nack(message, false, false);
    }
  });

  async function shutdown() {
    await channel.close().catch(() => undefined);
    await connection.close().catch(() => undefined);
    await mongoose.disconnect();
    process.exit(0);
  }

  process.once("SIGINT", () => void shutdown());
  process.once("SIGTERM", () => void shutdown());
}

void startWorker();
