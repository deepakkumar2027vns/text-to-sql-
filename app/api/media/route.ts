import { requireUser } from "@/lib/auth/server";
import { getUploadLimitBytes } from "@/lib/config";
import { ensureSchema, getSql } from "@/lib/db";
import { AppError, errorResponse } from "@/lib/errors";
import { createStorageKey, deleteObject, getObjectUrl, uploadObject } from "@/lib/storage";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET() {
  try {
    const user = await requireUser();
    const sql = getSql();
    await ensureSchema();
    const rows = await sql`
      SELECT id, file_name AS "fileName", mime_type AS "mimeType", file_type AS "fileType",
             size_bytes AS "sizeBytes", storage_key AS "storageKey",
             imagekit_url AS "legacyUrl", thumbnail_url AS "thumbnailUrl",
             created_at AS "createdAt"
      FROM media_assets
      WHERE user_id = ${user.id}
      ORDER BY created_at DESC
    `;
    const assets = await Promise.all(rows.map(async (asset) => ({
      id: asset.id,
      fileName: asset.fileName,
      mimeType: asset.mimeType,
      fileType: asset.fileType,
      sizeBytes: asset.sizeBytes,
      url: asset.storageKey ? await getObjectUrl(asset.storageKey) : asset.legacyUrl ?? "",
      thumbnailUrl: asset.storageKey ? null : asset.thumbnailUrl,
      createdAt: asset.createdAt,
    })));
    return Response.json({ assets });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  let uploadedStorageKey: string | undefined;
  try {
    const user = await requireUser();
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new AppError("Choose an image or video to upload.", 400, "FILE_REQUIRED");
    if (!file.type.startsWith("image/") && !file.type.startsWith("video/")) {
      throw new AppError("This library accepts image and video files.", 415, "UNSUPPORTED_MEDIA_TYPE");
    }
    if (file.size > getUploadLimitBytes()) throw new AppError("This file is larger than the configured upload limit.", 413, "FILE_TOO_LARGE");

    uploadedStorageKey = createStorageKey("media", user.id, file.name);
    await uploadObject({
      key: uploadedStorageKey,
      body: Buffer.from(await file.arrayBuffer()),
      contentType: file.type,
    });
    const url = await getObjectUrl(uploadedStorageKey);
    const sql = getSql();
    await ensureSchema();
    const [asset] = await sql`
      INSERT INTO media_assets (user_id, file_name, mime_type, file_type, size_bytes,
                                storage_key)
      VALUES (${user.id}, ${file.name}, ${file.type}, ${file.type.startsWith("video/") ? "video" : "image"},
              ${file.size}, ${uploadedStorageKey})
      RETURNING id, file_name AS "fileName", mime_type AS "mimeType", file_type AS "fileType",
                size_bytes AS "sizeBytes",
                created_at AS "createdAt"
    `;
    return Response.json({ asset: { ...asset, url, thumbnailUrl: null } }, { status: 201 });
  } catch (error) {
    if (uploadedStorageKey) {
      try {
        await deleteObject(uploadedStorageKey);
      } catch (cleanupError) {
        console.error("Could not roll back Neon Object Storage upload:", cleanupError);
      }
    }
    return errorResponse(error);
  }
}
