import { MongoClient, ServerApiVersion } from "mongodb";

let client;
let db;

export async function connectDB() {
  if (db) return db; // আগেই connect থাকলে আবার করবে না

  if (!process.env.MONGODB_URI) {
    throw new Error("MONGODB_URI is missing in .env");
  }

  client = new MongoClient(process.env.MONGODB_URI, {
    serverApi: { version: ServerApiVersion.v1, strict: true, deprecationErrors: true },
  });

  await client.connect();
  db = client.db(process.env.DB_NAME || "bechedaw");
  console.log("MongoDB connected");
  return db;
}

export const getDB = () => {
  if (!db) throw new Error("Database not connected yet");
  return db;
};