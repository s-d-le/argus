import mongoose from "mongoose";

const MONGODB_URI = process.env.MONGODB_URI || "mongodb://localhost:27017/argus";

let connected = false;

export async function connectDB(): Promise<void> {
  if (connected) return;

  try {
    await mongoose.connect(MONGODB_URI);
    connected = true;
    console.log("[DB] Connected to MongoDB");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[DB] Connection failed: ${message}`);
    throw error;
  }
}

export async function disconnectDB(): Promise<void> {
  if (!connected) return;
  await mongoose.disconnect();
  connected = false;
}
