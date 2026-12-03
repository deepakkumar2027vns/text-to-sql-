import { z } from "zod";
import { requireUser } from "@/lib/auth/server";
import { ensureSchema, getSql } from "@/lib/db";
import { AppError, errorResponse } from "@/lib/errors";

export const runtime = "nodejs";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await params;
    if (!z.string().uuid().safeParse(id).success) {
      throw new AppError("That conversation is unavailable.", 400, "INVALID_CONVERSATION_ID");
    }

    const sql = getSql();
    await ensureSchema();
    const [conversation] = await sql`
      SELECT id FROM conversations WHERE id = ${id}::uuid AND user_id = ${user.id}
    `;
    if (!conversation) throw new AppError("That conversation is unavailable.", 404, "CONVERSATION_NOT_FOUND");

    const messages = await sql`
      SELECT id, role, content, citations, created_at AS "createdAt"
      FROM chat_messages
      WHERE conversation_id = ${id}::uuid AND user_id = ${user.id}
      ORDER BY created_at ASC
    `;
    return Response.json({ conversationId: id, messages });
  } catch (error) {
    return errorResponse(error);
  }
}
