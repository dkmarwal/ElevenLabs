import fs from "node:fs/promises";
import path from "node:path";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

function getStorageDriver(): "s3" | "local" {
  return process.env.STORAGE_DRIVER === "s3" ? "s3" : "local";
}

function sanitizeKey(key: string): string {
  const cleaned = key.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!cleaned || cleaned.includes("..")) {
    throw new Error("Invalid storage object key");
  }
  return cleaned;
}

function getLocalStorageRoot(): string {
  const configured = process.env.LOCAL_STORAGE_DIR || "../../.local-data/audio";
  return path.isAbsolute(configured) ? configured : path.resolve(process.cwd(), configured);
}

let s3ClientSingleton: S3Client | null = null;
function getS3Client(): S3Client {
  if (!s3ClientSingleton) {
    s3ClientSingleton = new S3Client({
      endpoint: process.env.S3_ENDPOINT || "http://localhost:9000",
      region: process.env.S3_REGION || "us-east-1",
      forcePathStyle: true,
      credentials: {
        accessKeyId: process.env.S3_ACCESS_KEY || "minioadmin",
        secretAccessKey: process.env.S3_SECRET_KEY || "minioadmin",
      },
    });
  }
  return s3ClientSingleton;
}

export async function putAudioObject(
  key: string,
  buffer: Buffer,
  contentType: string
): Promise<void> {
  const safeKey = sanitizeKey(key);
  if (getStorageDriver() === "s3") {
    const bucket = process.env.S3_BUCKET || "voxstudio-audio";
    await getS3Client().send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: safeKey,
        Body: buffer,
        ContentType: contentType,
      })
    );
    return;
  }

  const fullPath = path.resolve(getLocalStorageRoot(), safeKey);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, buffer);
}

export async function getAudioObject(key: string): Promise<Buffer | null> {
  const safeKey = sanitizeKey(key);
  if (getStorageDriver() === "s3") {
    const bucket = process.env.S3_BUCKET || "voxstudio-audio";
    try {
      const resp = await getS3Client().send(
        new GetObjectCommand({
          Bucket: bucket,
          Key: safeKey,
        })
      );
      if (!resp.Body) return null;
      const bytes = await resp.Body.transformToByteArray();
      return Buffer.from(bytes);
    } catch {
      return null;
    }
  }

  const fullPath = path.resolve(getLocalStorageRoot(), safeKey);
  try {
    return await fs.readFile(fullPath);
  } catch {
    return null;
  }
}

export async function deleteAudioObject(key: string): Promise<void> {
  const safeKey = sanitizeKey(key);
  if (getStorageDriver() === "s3") {
    const bucket = process.env.S3_BUCKET || "voxstudio-audio";
    await getS3Client().send(
      new DeleteObjectCommand({
        Bucket: bucket,
        Key: safeKey,
      })
    );
    return;
  }

  const fullPath = path.resolve(getLocalStorageRoot(), safeKey);
  try {
    await fs.unlink(fullPath);
  } catch {
    // Ignore missing local file
  }
}
