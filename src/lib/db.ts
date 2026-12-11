import { readFileSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

declare global {
  var prismaClient: PrismaClient | undefined;
}

function createPrismaClient() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is required. Configure a PostgreSQL connection before using the app.");
  }

  const sslEnabled = process.env.DATABASE_SSL === "true";
  const caPath = process.env.DATABASE_SSL_CA;
  const ssl = sslEnabled
    ? { rejectUnauthorized: true, ...(caPath ? { ca: readFileSync(caPath, "utf8") } : {}) }
    : undefined;

  const adapter = new PrismaPg({ connectionString, ssl });
  return new PrismaClient({ adapter });
}

function getPrismaClient() {
  globalThis.prismaClient ??= createPrismaClient();
  return globalThis.prismaClient;
}

export const prisma = new Proxy({} as PrismaClient, {
  get(_target, property) {
    const client = getPrismaClient();
    const value = Reflect.get(client, property, client);
    return typeof value === "function" ? value.bind(client) : value;
  },
});

const dateOnlyFields = new Set(["date", "checkIn", "dueDate", "fromDate", "toDate"]);

function toApiValue(value: unknown, fieldName?: string): unknown {
  if (value instanceof Date) {
    const iso = value.toISOString();
    return fieldName && dateOnlyFields.has(fieldName) ? iso.slice(0, 10) : iso;
  }
  if (Array.isArray(value)) return value.map(item => toApiValue(item));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => {
      const snakeCaseKey = key.replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`);
      return [snakeCaseKey, toApiValue(item, key)];
    }));
  }
  return value;
}

export function toApi<T>(value: T) {
  return toApiValue(value);
}
