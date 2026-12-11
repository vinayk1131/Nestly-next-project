import mongoose, { type ClientSession } from "mongoose";

declare global {
  var mongooseConnection: Promise<typeof mongoose> | undefined;
}

const dateOnlyFields = new Set(["date", "check_in", "due_date", "from_date", "to_date"]);

export async function connectDb() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is required. Configure a MongoDB connection before using the app.");
  if (mongoose.connection.readyState === 1) return mongoose;

  globalThis.mongooseConnection ??= mongoose.connect(uri).catch(error => {
    globalThis.mongooseConnection = undefined;
    throw error;
  });
  return globalThis.mongooseConnection;
}

export async function withTransaction<T>(callback: (session: ClientSession) => Promise<T>) {
  await connectDb();
  const session = await mongoose.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await callback(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

export function isObjectId(value: unknown): value is string {
  return typeof value === "string" && /^[a-f\d]{24}$/i.test(value);
}

function toApiValue(value: unknown, fieldName?: string): unknown {
  if (value instanceof mongoose.Document) return toApiValue(value.toObject({ virtuals: false }));
  if (value instanceof mongoose.Types.ObjectId) return value.toHexString();
  if (value instanceof Date) {
    const iso = value.toISOString();
    return fieldName && dateOnlyFields.has(fieldName) ? iso.slice(0, 10) : iso;
  }
  if (Array.isArray(value)) return value.map(item => toApiValue(item));
  if (value && typeof value === "object") {
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      if (key === "__v") continue;
      const outputKey = key === "_id" ? "id" : key;
      result[outputKey] = toApiValue(item, key);
    }
    return result;
  }
  return value;
}

export function toApi<T>(value: T) {
  return toApiValue(value);
}