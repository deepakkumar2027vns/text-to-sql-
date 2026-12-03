import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { randomUUID } from "node:crypto";
import { AppError } from "@/lib/errors";

const bucket = "assets";
const signedUrlLifetimeSeconds = 3600;
let client: S3Client | undefined;

function getStorageClient() {
  const endpoint = process.env.AWS_ENDPOINT_URL_S3;
  const region = process.env.AWS_REGION;
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;

  if (!endpoint || !region || !accessKeyId || !secretAccessKey) {
    throw new AppError(
      "Configure Neon Object Storage by running `neon deploy` or `neon env pull`.",
      503,
      "STORAGE_NOT_CONFIGURED",
    );
  }

  if (!client) {
    client = new S3Client({
      endpoint,
      region,
      credentials: { accessKeyId, secretAccessKey },
      forcePathStyle: true,
    });
  }

  return client;
}

export function createStorageKey(folder: "documents" | "media", userId: string, fileName: string) {
  const safeUserId = encodeURIComponent(userId);
  const safeFileName = fileName
    .normalize("NFKC")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120) || "file";

  return `${folder}/${safeUserId}/${randomUUID()}-${safeFileName}`;
}

export async function uploadObject(input: { key: string; body: Buffer; contentType: string }) {
  try {
    await getStorageClient().send(new PutObjectCommand({
      Bucket: bucket,
      Key: input.key,
      Body: input.body,
      ContentType: input.contentType,
    }));
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError("Neon Object Storage could not store this file. Check your bucket and storage credentials.", 502, "STORAGE_UPLOAD_FAILED");
  }
}

export async function getObjectUrl(key: string) {
  try {
    return await getSignedUrl(
      getStorageClient(),
      new GetObjectCommand({ Bucket: bucket, Key: key }),
      { expiresIn: signedUrlLifetimeSeconds },
    );
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError("Neon Object Storage could not create a download link.", 502, "STORAGE_SIGN_FAILED");
  }
}

export async function deleteObject(key: string) {
  try {
    await getStorageClient().send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError("Neon Object Storage could not remove this file.", 502, "STORAGE_DELETE_FAILED");
  }
}
