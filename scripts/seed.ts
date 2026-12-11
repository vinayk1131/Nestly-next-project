import mongoose from "mongoose";
import { connectDb } from "../src/lib/db";
import { Announcement, Attendance, Complaint, Expense, LeaveRequest, Payment, Property, Resident, Room, Setting, Visitor } from "../src/lib/models";

if (!process.env.MONGODB_URI) throw new Error("Set MONGODB_URI to a MongoDB connection string before seeding.");

const date = (value: string) => new Date(`${value}T00:00:00.000Z`);

async function main() {
  await connectDb();
  try {
  const propertyRows = [
    ["Green Valley Hostel", "42 Residency Road", "Bengaluru"],
    ["Sunrise PG", "18 Lakeview Avenue", "Pune"],
    ["Campus Corner", "7 University Road", "Delhi"],
  ];
  const properties = new Map<string, string>();
  for (const [name, address, city] of propertyRows) {
    const property = await Property.findOneAndUpdate(
      { name },
      { $setOnInsert: { name, address, city } },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
    );
    properties.set(name, property._id.toString());
  }

  const roomRows = [
    ["Green Valley Hostel", "A-101", 3, 1, 0, "Partially occupied", 12500],
    ["Green Valley Hostel", "A-102", 2, 1, 0, "Partially occupied", 14000],
    ["Green Valley Hostel", "A-103", 3, 0, 1, "Reserved", 12000],
    ["Green Valley Hostel", "B-204", 2, 1, 0, "Partially occupied", 14500],
    ["Sunrise PG", "P-11", 2, 1, 0, "Partially occupied", 11000],
    ["Campus Corner", "C-01", 4, 1, 0, "Partially occupied", 9800],
  ] as const;
  for (const [propertyName, name, capacity, occupied, reserved, status, rent] of roomRows) {
    const propertyId = properties.get(propertyName);
    if (!propertyId) throw new Error(`Missing property: ${propertyName}`);
    await Room.findOneAndUpdate(
      { property_id: propertyId, name },
      { $setOnInsert: { property_id: propertyId, name, capacity, occupied, reserved, status, rent } },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
    );
  }
  for (const propertyId of properties.values()) {
    const rooms = await Room.find({ property_id: propertyId }).select("capacity").lean();
    await Property.updateOne({ _id: propertyId }, { $set: { total_beds: rooms.reduce((total, room) => total + room.capacity, 0) } });
  }

  const residentRows = [
    ["Aarav Sharma", "+91 98765 43210", "aarav@example.com", "A-101", "Green Valley Hostel", "Active", 2400, "2026-10-03", "AS"],
    ["Meera Kapoor", "+91 98765 43211", "meera@example.com", "A-102", "Green Valley Hostel", "Active", 0, "2026-09-15", "MK"],
    ["Rohan Nair", "+91 98765 43212", "rohan@example.com", "B-204", "Green Valley Hostel", "Active", 7200, "2026-08-22", "RN"],
    ["Ananya Verma", "+91 98765 43213", "ananya@example.com", "P-11", "Sunrise PG", "Active", 12500, "2026-11-01", "AV"],
    ["Kabir Singh", "+91 98765 43214", "kabir@example.com", "C-01", "Campus Corner", "Notice given", 3200, "2026-07-12", "KS"],
    ["Isha Patel", "+91 98765 43215", "isha@example.com", "A-103", "Green Valley Hostel", "Pending", 0, "2026-12-09", "IP"],
  ] as const;
  const residents = new Map<string, string>();
  for (const [name, phone, email, room, property, status, balance, checkIn, avatar] of residentRows) {
    const resident = await Resident.findOneAndUpdate(
      { phone },
      { $setOnInsert: { name, phone, email, room, property, status, balance, check_in: date(checkIn), avatar } },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
    );
    residents.set(name, resident._id.toString());
  }

  for (const [name, amount, method, status, paymentDate, reference] of ([
    ["Aarav Sharma", 12500, "UPI", "Completed", "2026-12-11", "UPI-88421"],
    ["Meera Kapoor", 14000, "Bank transfer", "Completed", "2026-12-10", "NEFT-22109"],
    ["Rohan Nair", 14500, "Cash", "Completed", "2026-12-09", "CASH-11082"],
    ["Ananya Verma", 11000, "UPI", "Pending", "2026-12-08", "UPI-77419"],
  ] as const)) {
    await Payment.findOneAndUpdate(
      { reference },
      { $setOnInsert: { resident_id: residents.get(name), resident_name: name, amount, method, status, date: date(paymentDate), reference } },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
    );
  }

  for (const [resident_name, category, title, status, priority, complaintDate] of ([
    ["Aarav Sharma", "Maintenance", "Air conditioner not cooling", "Open", "High", "2026-12-11"],
    ["Rohan Nair", "Electrical", "Corridor light flickering", "In progress", "Medium", "2026-12-10"],
    ["Meera Kapoor", "Housekeeping", "Bathroom cleaning request", "Resolved", "Low", "2026-12-08"],
    ["Ananya Verma", "Internet", "Wi-Fi intermittent", "Open", "High", "2026-12-07"],
  ] as const)) {
    if (!await Complaint.exists({ resident_name, title })) {
      await Complaint.create({ resident_name, category, title, status, priority, date: date(complaintDate) });
    }
  }

  for (const [category, description, amount, vendor, expenseDate] of ([
    ["Utilities", "December electricity bill", 18600, "BESCOM", "2026-12-10"],
    ["Housekeeping", "Monthly housekeeping supplies", 4200, "Clean Home Supplies", "2026-12-08"],
  ] as const)) {
    if (!await Expense.exists({ description, vendor })) {
      await Expense.create({ category, description, amount, vendor, date: date(expenseDate) });
    }
  }

  for (const [name, note] of ([["Aarav Sharma", "Morning roll call"], ["Ananya Verma", "Morning roll call"]] as const)) {
    const residentId = residents.get(name);
    if (!residentId) continue;
    await Attendance.findOneAndUpdate(
      { resident_id: residentId, date: date("2026-12-11") },
      { $setOnInsert: { resident_id: residentId, resident_name: name, date: date("2026-12-11"), status: "Present", note } },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
    );
  }

  const meeraId = residents.get("Meera Kapoor");
  if (meeraId && !await LeaveRequest.exists({ resident_id: meeraId, from_date: date("2026-12-15") })) {
    await LeaveRequest.create({
      resident_id: meeraId,
      resident_name: "Meera Kapoor",
      from_date: date("2026-12-15"),
      to_date: date("2026-12-18"),
      reason: "Family visit",
      status: "Pending",
      created_at: new Date("2026-12-10T09:00:00.000Z"),
    });
  }

  const visitorEntry = new Date("2026-12-11T10:30:00.000Z");
  if (!await Visitor.exists({ visitor_name: "Nikhil Kapoor", resident_name: "Meera Kapoor", entry_time: visitorEntry })) {
    await Visitor.create({
      visitor_name: "Nikhil Kapoor",
      resident_name: "Meera Kapoor",
      phone: "+91 98765 40000",
      purpose: "Family visit",
      entry_time: visitorEntry,
      status: "Inside",
    });
  }

  if (!await Announcement.exists({ title: "Water tank cleaning" })) {
    await Announcement.create({
      title: "Water tank cleaning",
      message: "Water supply will be interrupted from 2 PM to 4 PM for scheduled maintenance.",
      audience: "All residents",
      created_at: new Date("2026-12-10T08:00:00.000Z"),
    });
  }

  for (const [key, value] of [
    ["organizationName", "Sharma Residency Services"],
    ["currency", "INR"],
    ["timezone", "Asia/Kolkata"],
  ]) {
    await Setting.findByIdAndUpdate(key, { $setOnInsert: { _id: key, value } }, { upsert: true, returnDocument: "after" });
  }

    console.log("Demo data seeded (safe to run again).");
  } finally {
    await mongoose.disconnect();
  }
}

void main();
