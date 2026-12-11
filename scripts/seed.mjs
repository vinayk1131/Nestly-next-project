import prismaPackage from "@prisma/client";

if (!process.env.MONGODB_URI) {
  throw new Error("Set MONGODB_URI to a MongoDB connection string before seeding.");
}

const { PrismaClient } = prismaPackage;
const prisma = new PrismaClient();
const date = value => new Date(`${value}T00:00:00.000Z`);

try {
  const propertyRows = [
    ["Green Valley Hostel", "42 Residency Road", "Bengaluru"],
    ["Sunrise PG", "18 Lakeview Avenue", "Pune"],
    ["Campus Corner", "7 University Road", "Delhi"],
  ];
  const properties = new Map();
  for (const [name, address, city] of propertyRows) {
    const property = await prisma.property.upsert({
      where: { name },
      create: { name, address, city },
      update: {},
      select: { id: true },
    });
    properties.set(name, property.id);
  }

  const roomRows = [
    ["Green Valley Hostel", "A-101", 3, 1, 0, "Partially occupied", 12500],
    ["Green Valley Hostel", "A-102", 2, 1, 0, "Partially occupied", 14000],
    ["Green Valley Hostel", "A-103", 3, 0, 1, "Reserved", 12000],
    ["Green Valley Hostel", "B-204", 2, 1, 0, "Partially occupied", 14500],
    ["Sunrise PG", "P-11", 2, 1, 0, "Partially occupied", 11000],
    ["Campus Corner", "C-01", 4, 1, 0, "Partially occupied", 9800],
  ];
  for (const [propertyName, name, capacity, occupied, reserved, status, rent] of roomRows) {
    const propertyId = properties.get(propertyName);
    await prisma.room.upsert({
      where: { propertyId_name: { propertyId, name } },
      create: { propertyId, name, capacity, occupied, reserved, status, rent },
      update: {},
    });
  }
  for (const propertyId of properties.values()) {
    const rooms = await prisma.room.findMany({ where: { propertyId }, select: { capacity: true } });
    await prisma.property.update({
      where: { id: propertyId },
      data: { totalBeds: rooms.reduce((total, room) => total + room.capacity, 0) },
    });
  }

  const residentRows = [
    ["Aarav Sharma", "+91 98765 43210", "aarav@example.com", "A-101", "Green Valley Hostel", "Active", 2400, "2026-10-03", "AS"],
    ["Meera Kapoor", "+91 98765 43211", "meera@example.com", "A-102", "Green Valley Hostel", "Active", 0, "2026-09-15", "MK"],
    ["Rohan Nair", "+91 98765 43212", "rohan@example.com", "B-204", "Green Valley Hostel", "Active", 7200, "2026-08-22", "RN"],
    ["Ananya Verma", "+91 98765 43213", "ananya@example.com", "P-11", "Sunrise PG", "Active", 12500, "2026-11-01", "AV"],
    ["Kabir Singh", "+91 98765 43214", "kabir@example.com", "C-01", "Campus Corner", "Notice given", 3200, "2026-07-12", "KS"],
    ["Isha Patel", "+91 98765 43215", "isha@example.com", "A-103", "Green Valley Hostel", "Pending", 0, "2026-12-09", "IP"],
  ];
  const residents = new Map();
  for (const [name, phone, email, room, property, status, balance, checkIn, avatar] of residentRows) {
    const resident = await prisma.resident.upsert({
      where: { phone },
      create: { name, phone, email, room, property, status, balance, checkIn: date(checkIn), avatar },
      update: {},
      select: { id: true },
    });
    residents.set(name, resident.id);
  }

  for (const [name, amount, method, status, paymentDate, reference] of [
    ["Aarav Sharma", 12500, "UPI", "Completed", "2026-12-11", "UPI-88421"],
    ["Meera Kapoor", 14000, "Bank transfer", "Completed", "2026-12-10", "NEFT-22109"],
    ["Rohan Nair", 14500, "Cash", "Completed", "2026-12-09", "CASH-11082"],
    ["Ananya Verma", 11000, "UPI", "Pending", "2026-12-08", "UPI-77419"],
  ]) {
    await prisma.payment.upsert({
      where: { reference },
      create: { residentId: residents.get(name), residentName: name, amount, method, status, date: date(paymentDate), reference },
      update: {},
    });
  }

  for (const [residentName, category, title, status, priority, complaintDate] of [
    ["Aarav Sharma", "Maintenance", "Air conditioner not cooling", "Open", "High", "2026-12-11"],
    ["Rohan Nair", "Electrical", "Corridor light flickering", "In progress", "Medium", "2026-12-10"],
    ["Meera Kapoor", "Housekeeping", "Bathroom cleaning request", "Resolved", "Low", "2026-12-08"],
    ["Ananya Verma", "Internet", "Wi-Fi intermittent", "Open", "High", "2026-12-07"],
  ]) {
    if (!await prisma.complaint.findFirst({ where: { residentName, title } })) {
      await prisma.complaint.create({ data: { residentName, category, title, status, priority, date: date(complaintDate) } });
    }
  }

  for (const [category, description, amount, vendor, expenseDate] of [
    ["Utilities", "December electricity bill", 18600, "BESCOM", "2026-12-10"],
    ["Housekeeping", "Monthly housekeeping supplies", 4200, "Clean Home Supplies", "2026-12-08"],
  ]) {
    if (!await prisma.expense.findFirst({ where: { description, vendor } })) {
      await prisma.expense.create({ data: { category, description, amount, vendor, date: date(expenseDate) } });
    }
  }

  for (const [name, note] of [["Aarav Sharma", "Morning roll call"], ["Ananya Verma", "Morning roll call"]]) {
    const residentId = residents.get(name);
    await prisma.attendance.upsert({
      where: { residentId_date: { residentId, date: date("2026-12-11") } },
      create: { residentId, residentName: name, date: date("2026-12-11"), status: "Present", note },
      update: {},
    });
  }

  const meeraId = residents.get("Meera Kapoor");
  const leaveFrom = date("2026-12-15");
  if (!await prisma.leaveRequest.findFirst({ where: { residentId: meeraId, fromDate: leaveFrom } })) {
    await prisma.leaveRequest.create({
      data: {
        residentId: meeraId,
        residentName: "Meera Kapoor",
        fromDate: leaveFrom,
        toDate: date("2026-12-18"),
        reason: "Family visit",
        status: "Pending",
        createdAt: new Date("2026-12-10T09:00:00.000Z"),
      },
    });
  }

  const visitorEntry = new Date("2026-12-11T10:30:00.000Z");
  if (!await prisma.visitor.findFirst({ where: { visitorName: "Nikhil Kapoor", residentName: "Meera Kapoor", entryTime: visitorEntry } })) {
    await prisma.visitor.create({
      data: {
        visitorName: "Nikhil Kapoor",
        residentName: "Meera Kapoor",
        phone: "+91 98765 40000",
        purpose: "Family visit",
        entryTime: visitorEntry,
        status: "Inside",
      },
    });
  }

  if (!await prisma.announcement.findFirst({ where: { title: "Water tank cleaning" } })) {
    await prisma.announcement.create({
      data: {
        title: "Water tank cleaning",
        message: "Water supply will be interrupted from 2 PM to 4 PM for scheduled maintenance.",
        audience: "All residents",
        createdAt: new Date("2026-12-10T08:00:00.000Z"),
      },
    });
  }

  for (const [key, value] of [
    ["organizationName", "Sharma Residency Services"],
    ["currency", "INR"],
    ["timezone", "Asia/Kolkata"],
  ]) {
    await prisma.setting.upsert({ where: { key }, create: { key, value }, update: {} });
  }

  console.log("Demo data seeded (safe to run again).");
} finally {
  await prisma.$disconnect();
}
