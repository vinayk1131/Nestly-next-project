import amqp from "amqplib";
import nodemailer from "nodemailer";
import prismaPackage from "@prisma/client";

const queueName = process.env.IMPORT_QUEUE_NAME || "resident-imports";
const maxRecords = 20_000;
const batchSize = 250;
const { PrismaClient } = prismaPackage;
const prisma = new PrismaClient();

for (const key of ["MONGODB_URI", "AMQP_URL", "SMTP_HOST", "SMTP_PORT"]) {
  if (!process.env[key]) throw new Error(`${key} is required to run the resident import worker.`);
}
if (!process.env.SMTP_FROM && !process.env.SMTP_USER) {
  throw new Error("Set SMTP_FROM or SMTP_USER so import notifications have a sender address.");
}

function parseCsv(text) {
  const rows = [];
  let row = [];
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
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("SMTP_PORT must be a valid port number.");
  }
  const password = process.env.SMTP_PASSWORD || process.env.SMTP_PASS;
  const auth = process.env.SMTP_USER && password
    ? { user: process.env.SMTP_USER, pass: password }
    : undefined;
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: process.env.SMTP_SECURE === "true",
    ...(auth ? { auth } : {}),
  });
}

async function sendNotice(job, subject, text) {
  const from = process.env.SMTP_FROM ||
    `"${(process.env.SMTP_FROM_NAME || "Nestly").replaceAll('"', "")}" <${process.env.SMTP_USER}>`;
  await getTransporter().sendMail({
    from,
    to: job.notificationEmail,
    subject,
    text,
  });
}

function dateOnly(value) {
  return new Date(`${value}T00:00:00.000Z`);
}

async function processJob(jobId) {
  const job = await prisma.residentImportJob.findUnique({ where: { id: jobId } });
  if (!job || job.status === "completed") return;

  await prisma.residentImportJob.update({ where: { id: jobId }, data: { status: "processing" } });
  let total = 0;
  let imported = 0;
  const errors = [];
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
    await prisma.residentImportJob.update({ where: { id: jobId }, data: { total } });

    const phones = [...new Set(rows.map(row => String(row.phone || "").trim()).filter(Boolean))];
    const [existingResidents, properties] = await Promise.all([
      prisma.resident.findMany({ where: { phone: { in: phones } }, select: { phone: true } }),
      prisma.property.findMany({
        where: { name: { in: [...new Set(rows.map(row => String(row.property || "").trim()).filter(Boolean))] } },
        select: { id: true, name: true },
      }),
    ]);
    const existingPhones = new Set(existingResidents.map(resident => resident.phone));
    const propertiesByName = new Map(properties.map(property => [property.name, property]));
    const rooms = await prisma.room.findMany({
      where: { propertyId: { in: properties.map(property => property.id) } },
      include: { property: { select: { name: true } } },
    });
    const roomsByPropertyAndName = new Map(rooms.map(room => [`${room.property.name}\u0000${room.name}`, room]));
    const reservations = new Map();
    const seenPhones = new Set(existingPhones);
    const valid = [];
    const addError = (row, message) => {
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
      const property = propertiesByName.get(propertyName);
      if (!property) {
        addError(line, "Property does not match an existing property");
        continue;
      }
      const room = roomName ? roomsByPropertyAndName.get(`${propertyName}\u0000${roomName}`) : null;
      if (roomName && !room) {
        addError(line, "Room does not belong to the selected property");
        continue;
      }
      const roomReserved = room ? reservations.get(room.id) || 0 : 0;
      if (room && (room.status === "Maintenance" || room.occupied + room.reserved + roomReserved >= room.capacity)) {
        addError(line, "Room has no available beds or is blocked");
        continue;
      }
      seenPhones.add(phone);
      if (room) reservations.set(room.id, roomReserved + 1);
      valid.push({ name, phone, email: String(row.email || ""), property: propertyName, room: roomName, roomId: room?.id, balance });
    }

    const checkIn = dateOnly(new Date().toISOString().slice(0, 10));
    for (let offset = 0; offset < valid.length; offset += batchSize) {
      const batch = valid.slice(offset, offset + batchSize);
      const batchReservations = new Map();
      for (const entry of batch) {
        if (entry.roomId) batchReservations.set(entry.roomId, (batchReservations.get(entry.roomId) || 0) + 1);
      }
      await prisma.$transaction(async transaction => {
        await transaction.resident.createMany({
          data: batch.map(entry => ({
            name: entry.name,
            phone: entry.phone,
            email: entry.email,
            room: entry.room,
            property: entry.property,
            status: "Pending",
            balance: entry.balance,
            checkIn,
            avatar: entry.name.split(/\s+/).map(part => part[0]).join("").slice(0, 2).toUpperCase(),
          })),
        });
        for (const [roomId, count] of batchReservations) {
          const room = rooms.find(candidate => candidate.id === roomId);
          await transaction.room.update({
            where: { id: roomId },
            data: {
              reserved: { increment: count },
              status: room.occupied === 0 ? "Reserved" : "Partially occupied",
            },
          });
        }
      });
      imported += batch.length;
      await prisma.residentImportJob.update({ where: { id: jobId }, data: { imported } });
    }

    const skipped = total - imported;
    const errorsText = JSON.stringify({ items: errors, omitted: omittedErrors });
    await prisma.residentImportJob.update({
      where: { id: jobId },
      data: { status: "completed", csv: "", total, imported, skipped, errors: errorsText, completedAt: new Date() },
    });
    const errorSummary = errors.length
      ? `\n\nExamples of skipped rows:\n${errors.map(issue => `Row ${issue.row}: ${issue.message}`).join("\n")}${omittedErrors ? `\n${omittedErrors} additional row errors omitted.` : ""}`
      : "";
    await sendNotice(
      job,
      `Resident import completed: ${job.fileName}`,
      `Your resident import has completed.\n\nFile: ${job.fileName}\nRecords: ${total}\nImported: ${imported}\nSkipped: ${skipped}${errorSummary}`,
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected import worker error";
    const skipped = Math.max(0, total - imported);
    await prisma.residentImportJob.update({
      where: { id: jobId },
      data: {
        status: "failed",
        csv: "",
        total,
        imported,
        skipped,
        failureMessage: message,
        completedAt: new Date(),
      },
    });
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

const connection = await amqp.connect(process.env.AMQP_URL);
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
  await prisma.$disconnect();
  process.exit(0);
}

process.once("SIGINT", () => void shutdown());
process.once("SIGTERM", () => void shutdown());
