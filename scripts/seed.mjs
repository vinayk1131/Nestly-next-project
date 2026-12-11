import { readFile } from "node:fs/promises";
import pg from "pg";

const { Pool } = pg;
const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("Set DATABASE_URL to a PostgreSQL connection string before seeding.");
}

const ssl = process.env.DATABASE_SSL === "true"
  ? {
      rejectUnauthorized: true,
      ...(process.env.DATABASE_SSL_CA
        ? { ca: await readFile(process.env.DATABASE_SSL_CA, "utf8") }
        : {}),
    }
  : undefined;
const pool = new Pool({ connectionString, ssl });

try {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const schema = await readFile(new URL("./schema.sql", import.meta.url), "utf8");
    await client.query(schema);

    const propertyIds = new Map();
    for (const [name, address, city] of [
      ["Green Valley Hostel", "42 Residency Road", "Bengaluru"],
      ["Sunrise PG", "18 Lakeview Avenue", "Pune"],
      ["Campus Corner", "7 University Road", "Delhi"],
    ]) {
      const { rows } = await client.query(
        `INSERT INTO properties (name,address,city,status) VALUES ($1,$2,$3,'Active')
         ON CONFLICT (name) DO NOTHING RETURNING id`,
        [name, address, city],
      );
      const existing = rows[0] ?? (await client.query("SELECT id FROM properties WHERE name=$1", [name])).rows[0];
      propertyIds.set(name, existing.id);
    }

    const roomRows = [
      ["Green Valley Hostel", "A-101", 3, 1, 0, "Partially occupied", 12500],
      ["Green Valley Hostel", "A-102", 2, 1, 0, "Partially occupied", 14000],
      ["Green Valley Hostel", "A-103", 3, 0, 1, "Reserved", 12000],
      ["Green Valley Hostel", "B-204", 2, 1, 0, "Partially occupied", 14500],
      ["Sunrise PG", "P-11", 2, 1, 0, "Partially occupied", 11000],
      ["Campus Corner", "C-01", 4, 1, 0, "Partially occupied", 9800],
    ];
    for (const [property, name, capacity, occupied, reserved, status, rent] of roomRows) {
      await client.query(
        `INSERT INTO rooms (property_id,name,capacity,occupied,reserved,status,rent)
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (property_id,name) DO NOTHING`,
        [propertyIds.get(property), name, capacity, occupied, reserved, status, rent],
      );
    }
    for (const [property] of [
      ["Green Valley Hostel", 10],
      ["Sunrise PG", 2],
      ["Campus Corner", 4],
    ]) {
      await client.query(
        "UPDATE properties SET total_beds=(SELECT COALESCE(SUM(capacity),0) FROM rooms WHERE property_id=$1) WHERE id=$1",
        [propertyIds.get(property)],
      );
    }

    const residentRows = [
      ["Aarav Sharma", "+91 98765 43210", "aarav@example.com", "A-101", "Green Valley Hostel", "Active", 2400, "2026-10-03", "AS"],
      ["Meera Kapoor", "+91 98765 43211", "meera@example.com", "A-102", "Green Valley Hostel", "Active", 0, "2026-09-15", "MK"],
      ["Rohan Nair", "+91 98765 43212", "rohan@example.com", "B-204", "Green Valley Hostel", "Active", 7200, "2026-08-22", "RN"],
      ["Ananya Verma", "+91 98765 43213", "ananya@example.com", "P-11", "Sunrise PG", "Active", 12500, "2026-11-01", "AV"],
      ["Kabir Singh", "+91 98765 43214", "kabir@example.com", "C-01", "Campus Corner", "Notice given", 3200, "2026-07-12", "KS"],
      ["Isha Patel", "+91 98765 43215", "isha@example.com", "A-103", "Green Valley Hostel", "Pending", 0, "2026-12-09", "IP"],
    ];
    const residentIds = new Map();
    for (const [name, phone, email, room, property, status, balance, checkIn, avatar] of residentRows) {
      const { rows } = await client.query(
        `INSERT INTO residents (name,phone,email,room,property,status,balance,check_in,avatar)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         ON CONFLICT (phone) DO NOTHING RETURNING id`,
        [name, phone, email, room, property, status, balance, checkIn, avatar],
      );
      const existing = rows[0] ?? (await client.query("SELECT id FROM residents WHERE phone=$1", [phone])).rows[0];
      residentIds.set(name, existing.id);
    }

    const payments = [
      ["Aarav Sharma", 12500, "UPI", "Completed", "2026-12-11", "UPI-88421"],
      ["Meera Kapoor", 14000, "Bank transfer", "Completed", "2026-12-10", "NEFT-22109"],
      ["Rohan Nair", 14500, "Cash", "Completed", "2026-12-09", "CASH-11082"],
      ["Ananya Verma", 11000, "UPI", "Pending", "2026-12-08", "UPI-77419"],
    ];
    for (const [name, amount, method, status, date, reference] of payments) {
      await client.query(
        `INSERT INTO payments (resident_id,resident_name,amount,method,status,date,reference)
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (reference) DO NOTHING`,
        [residentIds.get(name), name, amount, method, status, date, reference],
      );
    }

    const complaints = [
      ["Aarav Sharma", "Maintenance", "Air conditioner not cooling", "Open", "High", "2026-12-11"],
      ["Rohan Nair", "Electrical", "Corridor light flickering", "In progress", "Medium", "2026-12-10"],
      ["Meera Kapoor", "Housekeeping", "Bathroom cleaning request", "Resolved", "Low", "2026-12-08"],
      ["Ananya Verma", "Internet", "Wi-Fi intermittent", "Open", "High", "2026-12-07"],
    ];
    for (const [resident, category, title, status, priority, date] of complaints) {
      await client.query(
        `INSERT INTO complaints (resident_name,category,title,status,priority,date)
         SELECT $1,$2,$3,$4,$5,$6
         WHERE NOT EXISTS (SELECT 1 FROM complaints WHERE resident_name=$1 AND title=$3)`,
        [resident, category, title, status, priority, date],
      );
    }

    for (const [category, description, amount, vendor, date] of [
      ["Utilities", "December electricity bill", 18600, "BESCOM", "2026-12-10"],
      ["Housekeeping", "Monthly housekeeping supplies", 4200, "Clean Home Supplies", "2026-12-08"],
    ]) {
      await client.query(
        `INSERT INTO expenses (category,description,amount,vendor,date)
         SELECT $1,$2,$3,$4,$5
         WHERE NOT EXISTS (SELECT 1 FROM expenses WHERE description=$2 AND vendor=$4)`,
        [category,description,amount,vendor,date],
      );
    }

    for (const [name, status, note] of [
      ["Aarav Sharma", "Present", "Morning roll call"],
      ["Ananya Verma", "Present", "Morning roll call"],
    ]) {
      await client.query(
        `INSERT INTO attendance (resident_id,resident_name,date,status,note)
         SELECT id,name,'2026-12-11',$2,$3 FROM residents WHERE name=$1
         ON CONFLICT (resident_id,date) DO NOTHING`,
        [name,status,note],
      );
    }

    await client.query(
      `INSERT INTO leave_requests (resident_id,resident_name,from_date,to_date,reason,status,created_at)
       SELECT id,name,'2026-12-15','2026-12-18','Family visit','Pending','2026-12-10T09:00:00.000Z'
       FROM residents WHERE name='Meera Kapoor'
       AND NOT EXISTS (SELECT 1 FROM leave_requests WHERE resident_name='Meera Kapoor' AND from_date='2026-12-15')`,
    );

    await client.query(
      `INSERT INTO visitors (visitor_name,resident_name,phone,purpose,entry_time,status)
       SELECT 'Nikhil Kapoor','Meera Kapoor','+91 98765 40000','Family visit','2026-12-11T10:30:00.000Z','Inside'
       WHERE NOT EXISTS (SELECT 1 FROM visitors WHERE visitor_name='Nikhil Kapoor' AND resident_name='Meera Kapoor' AND entry_time::date='2026-12-11')`,
    );

    await client.query(
      `INSERT INTO announcements (title,message,audience,created_at)
       SELECT 'Water tank cleaning','Water supply will be interrupted from 2 PM to 4 PM for scheduled maintenance.','All residents','2026-12-10T08:00:00.000Z'
       WHERE NOT EXISTS (SELECT 1 FROM announcements WHERE title='Water tank cleaning')`,
    );

    for (const [key, value] of [
      ["organizationName", "Sharma Residency Services"],
      ["currency", "INR"],
      ["timezone", "Asia/Kolkata"],
    ]) {
      await client.query(
        "INSERT INTO settings (key,value) VALUES ($1,$2) ON CONFLICT (key) DO NOTHING",
        [key, value],
      );
    }

    await client.query("COMMIT");
    console.log("Demo data seeded (safe to run again).");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
} finally {
  await pool.end();
}
