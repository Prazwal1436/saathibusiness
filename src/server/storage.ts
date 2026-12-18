import "server-only";

import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { readEnv, requireEnv } from "@/lib/env";

let client: S3Client | null = null;

export function isStorageConfigured(): boolean {
  return Boolean(
    readEnv("S3_BUCKET") &&
      readEnv("S3_ACCESS_KEY_ID") &&
      readEnv("S3_SECRET_ACCESS_KEY"),
  );
}

function s3(): S3Client {
  if (!isStorageConfigured()) {
    throw new Error("Document storage is not configured (S3-compatible bucket).");
  }
  if (!client) {
    const endpoint = readEnv("S3_ENDPOINT");
    client = new S3Client({
      region: readEnv("S3_REGION") ?? "auto",
      ...(endpoint ? { endpoint, forcePathStyle: true } : {}),
      credentials: {
        accessKeyId: requireEnv("S3_ACCESS_KEY_ID"),
        secretAccessKey: requireEnv("S3_SECRET_ACCESS_KEY"),
      },
    });
  }
  return client;
}

/** Private object write. Buckets must not be public. */
export async function putDocumentObject(
  key: string,
  body: Buffer,
  contentType: string,
): Promise<void> {
  await s3().send(
    new PutObjectCommand({
      Bucket: requireEnv("S3_BUCKET"),
      Key: key,
      Body: body,
      ContentType: contentType,
    }),
  );
}

/** Short-lived signed URL; the bucket itself stays private. */
export async function getDocumentDownloadUrl(
  key: string,
  fileName: string,
): Promise<string> {
  const safeName = fileName.replace(/["\\\r\n]/g, "_");
  return getSignedUrl(
    s3(),
    new GetObjectCommand({
      Bucket: requireEnv("S3_BUCKET"),
      Key: key,
      ResponseContentDisposition: `attachment; filename="${safeName}"`,
    }),
    { expiresIn: 300 },
  );
}
