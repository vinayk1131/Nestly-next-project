import { readFile } from "node:fs/promises";
import pg from "pg";

const { Pool } = pg;
const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("Set DATABASE_URL to a PostgreSQL connection string before running migrations.");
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
  const schema = await readFile(new URL("./schema.sql", import.meta.url), "utf8");
  await pool.query(schema);
  console.log("PostgreSQL schema is ready.");
} finally {
  await pool.end();
}
