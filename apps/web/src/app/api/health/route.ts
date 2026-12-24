import { NextResponse } from "next/server";
import { ensureDatabaseInitialized } from "@/db";
import { checkWorkerHealth } from "@/lib/ai-worker";

export async function GET() {
  await ensureDatabaseInitialized();
  const worker = await checkWorkerHealth();
  return NextResponse.json({
    status: "ok",
    database: "ready",
    storageDriver: process.env.STORAGE_DRIVER === "s3" ? "s3" : "local",
    worker,
  });
}
