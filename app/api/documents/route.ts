import { embedText } from "@/lib/ai";
import { requireUser } from "@/lib/auth/server";
import { getUploadLimitBytes, getServiceStatus } from "@/lib/config";
import { ensureSchema, getSql } from "@/lib/db";
import { extractDocumentText, getDocumentMimeType, splitIntoChunks } from "@/lib/documents";
import { AppError, errorResponse } from "@/lib/errors";
import { createStorageKey, deleteObject, uploadObject } from "@/lib/storage";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET() {
  try {
    const user = await requireUser();
    const sql = getSql();
    await ensureSchema();
    const documents = await sql`
      SELECT id, name, mime_type AS "mimeType", size_bytes AS "sizeBytes",
             status, chunk_count AS "chunkCount", created_at AS "createdAt"
      FROM documents
      WHERE user_id = ${user.id}
      ORDER BY created_at DESC
    `;
    return Response.json({ documents });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  let uploadedStorageKey: string | undefined;
  try {
    const user = await requireUser();
    const services = getServiceStatus();
    if (!services.ready) {
      throw new AppError(`Configure ${services.missing.join(", ")} before uploading.`, 503, "SERVICES_NOT_CONFIGURED");
    }

    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new AppError("Choose a file to upload.", 400, "FILE_REQUIRED");
    if (file.size > getUploadLimitBytes()) throw new AppError("This file is larger than the configured upload limit.", 413, "FILE_TOO_LARGE");

    const mimeType = getDocumentMimeType(file.name);
    const buffer = Buffer.from(await file.arrayBuffer());
    const text = await extractDocumentText(buffer, file.name);
    const chunks = splitIntoChunks(text);
    if (chunks.length > 250) throw new AppError("This document is too long to index in one upload.", 413, "DOCUMENT_TOO_LONG");

    const embeddedChunks = await Promise.all(chunks.map(async (content) => ({
      content,
      embedding: await embedText(content, "RETRIEVAL_DOCUMENT"),
    })));

    const storageKey = createStorageKey("documents", user.id, file.name);
    uploadedStorageKey = storageKey;
    await uploadObject({ key: storageKey, body: buffer, contentType: mimeType });

    const sql = getSql();
    await ensureSchema();
    const inserted = await sql.begin(async (transaction) => {
      const [document] = await transaction`
        INSERT INTO documents (user_id, name, mime_type, size_bytes, storage_key, status, chunk_count)
        VALUES (${user.id}, ${file.name}, ${mimeType}, ${file.size}, ${storageKey}, 'indexed', ${embeddedChunks.length})
        RETURNING id, name, mime_type AS "mimeType", size_bytes AS "sizeBytes", status,
                  chunk_count AS "chunkCount", created_at AS "createdAt"
      `;

      for (const [index, chunk] of embeddedChunks.entries()) {
        const vector = `[${chunk.embedding.join(",")}]`;
        await transaction`
          INSERT INTO document_chunks (document_id, user_id, chunk_index, content, embedding)
          VALUES (${document.id}, ${user.id}, ${index}, ${chunk.content}, ${vector}::vector)
        `;
      }

      return document;
    });

    return Response.json({ document: inserted }, { status: 201 });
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
