import { requireUser } from "@/lib/auth/server";
import { ensureSchema, getSql } from "@/lib/db";
import { AppError, errorResponse } from "@/lib/errors";
import { deleteObject } from "@/lib/storage";

export const runtime = "nodejs";

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await params;
    const sql = getSql();
    await ensureSchema();
    const [document] = await sql`
      DELETE FROM documents
      WHERE id = ${id}::uuid AND user_id = ${user.id}
      RETURNING storage_key AS "storageKey", imagekit_file_id AS "legacyFileId"
    `;
    if (!document) throw new AppError("Document not found.", 404, "DOCUMENT_NOT_FOUND");
    if (document.storageKey) {
      try {
        await deleteObject(document.storageKey);
      } catch (cleanupError) {
        console.error("Could not remove document from Neon Object Storage:", cleanupError);
      }
    } else if (document.legacyFileId && process.env.IMAGEKIT_PUBLIC_KEY && process.env.IMAGEKIT_PRIVATE_KEY) {
      try {
        const { deleteFromImageKit } = await import("@/lib/imagekit");
        await deleteFromImageKit(document.legacyFileId);
      } catch (cleanupError) {
        console.error("Could not remove legacy document from ImageKit:", cleanupError);
      }
    }
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
