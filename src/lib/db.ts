import { PrismaClient } from "@prisma/client";

declare global {
  var prismaClient: PrismaClient | undefined;
}

function createPrismaClient() {
  if (!process.env.MONGODB_URI) {
    throw new Error("MONGODB_URI is required. Configure a MongoDB connection before using the app.");
  }
  return new PrismaClient();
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

export function isObjectId(value: unknown): value is string {
  return typeof value === "string" && /^[a-f\d]{24}$/i.test(value);
}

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
