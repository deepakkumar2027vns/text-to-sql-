import { requireUser } from "@/lib/auth/server";
import { ensureSchema, getSql } from "@/lib/db";
import { errorResponse } from "@/lib/errors";

export const runtime = "nodejs";

export async function GET() {
  try {
    const user = await requireUser();
    const sql = getSql();
    await ensureSchema();
    const conversations = await sql`
      SELECT id, title, updated_at AS "updatedAt"
      FROM conversations
      WHERE user_id = ${user.id}
      ORDER BY updated_at DESC
      LIMIT 30
    `;
    return Response.json({ conversations });
  } catch (error) {
    return errorResponse(error);
  }
}
