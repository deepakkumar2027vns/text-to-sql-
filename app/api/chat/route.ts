import { z } from "zod";
import { answerWithGemini, embedText } from "@/lib/ai";
import { requireUser } from "@/lib/auth/server";
import { ensureSchema, getSql } from "@/lib/db";
import { AppError, errorResponse } from "@/lib/errors";

export const runtime = "nodejs";
export const maxDuration = 60;

const chatRequest = z.object({
  question: z.string().trim().min(2).max(2000),
  conversationId: z.string().uuid().optional().nullable(),
});

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const parsed = chatRequest.safeParse(await request.json());
    if (!parsed.success) throw new AppError("Enter a question between 2 and 2,000 characters.", 400, "INVALID_QUESTION");
    const { question } = parsed.data;
    const sql = getSql();
    await ensureSchema();

    let conversationId = parsed.data.conversationId ?? null;
    if (conversationId) {
      const [ownedConversation] = await sql`
        SELECT id FROM conversations WHERE id = ${conversationId}::uuid AND user_id = ${user.id}
      `;
      if (!ownedConversation) throw new AppError("That conversation is unavailable.", 404, "CONVERSATION_NOT_FOUND");
    } else {
      const title = question.length > 72 ? `${question.slice(0, 69)}…` : question;
      const [conversation] = await sql`
        INSERT INTO conversations (user_id, title) VALUES (${user.id}, ${title}) RETURNING id
      `;
      conversationId = conversation.id;
    }

    const previous = await sql`
      SELECT role, content FROM chat_messages
      WHERE conversation_id = ${conversationId}::uuid AND user_id = ${user.id}
      ORDER BY created_at DESC LIMIT 8
    `;
    const history = previous.reverse().map((item) => ({
      role: item.role as "user" | "assistant",
      content: String(item.content),
    }));

    const queryEmbedding = await embedText(question, "RETRIEVAL_QUERY");
    const vector = `[${queryEmbedding.join(",")}]`;
    const matches = await sql`
      SELECT chunks.content, documents.name, chunks.chunk_index AS "chunkIndex",
             1 - (chunks.embedding <=> ${vector}::vector) AS similarity
      FROM document_chunks AS chunks
      JOIN documents ON documents.id = chunks.document_id
      WHERE chunks.user_id = ${user.id} AND documents.status = 'indexed'
      ORDER BY chunks.embedding <=> ${vector}::vector
      LIMIT 5
    `;
    if (!matches.length) {
      throw new AppError("Upload a document first so I have something to search.", 409, "NO_INDEXED_DOCUMENTS");
    }

    const context = matches.map((match) => ({
      name: String(match.name),
      chunk: String(match.content),
      page: null as number | null,
    }));
    const answer = await answerWithGemini({ question, history, context });
    const citations = context.map((item, index) => ({
      index: index + 1,
      document: item.name,
      excerpt: item.chunk.slice(0, 240),
    }));

    await sql.begin(async (transaction) => {
      await transaction`
        INSERT INTO chat_messages (conversation_id, user_id, role, content)
        VALUES (${conversationId}::uuid, ${user.id}, 'user', ${question})
      `;
      await transaction`
        INSERT INTO chat_messages (conversation_id, user_id, role, content, citations)
        VALUES (${conversationId}::uuid, ${user.id}, 'assistant', ${answer}, ${JSON.stringify(citations)}::jsonb)
      `;
      await transaction`
        UPDATE conversations SET updated_at = NOW() WHERE id = ${conversationId}::uuid AND user_id = ${user.id}
      `;
    });

    return Response.json({ conversationId, answer, citations });
  } catch (error) {
    return errorResponse(error);
  }
}
