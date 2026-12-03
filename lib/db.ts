import postgres from "postgres";
import { AppError } from "@/lib/errors";

type SqlClient = ReturnType<typeof postgres>;

declare global {
  var ragSql: SqlClient | undefined;
  var ragSchemaReady: Promise<void> | undefined;
}

export function getSql() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new AppError("Set DATABASE_URL to connect a Neon Postgres database.", 503, "DATABASE_NOT_CONFIGURED");
  }

  if (!globalThis.ragSql) {
    globalThis.ragSql = postgres(connectionString, {
      ssl: "require",
      max: 5,
      idle_timeout: 20,
      connect_timeout: 15,
      prepare: false,
    });
  }

  return globalThis.ragSql;
}

export async function ensureSchema() {
  if (!globalThis.ragSchemaReady) {
    globalThis.ragSchemaReady = (async () => {
      const sql = getSql();
      await sql.unsafe("CREATE EXTENSION IF NOT EXISTS vector");
      await sql.unsafe(`
        CREATE TABLE IF NOT EXISTS documents (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id TEXT NOT NULL,
          name TEXT NOT NULL,
          mime_type TEXT NOT NULL,
          size_bytes BIGINT NOT NULL,
          storage_key TEXT,
          imagekit_file_id TEXT,
          imagekit_url TEXT,
          status TEXT NOT NULL DEFAULT 'indexed',
          chunk_count INTEGER NOT NULL DEFAULT 0,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      await sql.unsafe("ALTER TABLE documents ADD COLUMN IF NOT EXISTS storage_key TEXT");
      await sql.unsafe("CREATE INDEX IF NOT EXISTS documents_user_created_idx ON documents (user_id, created_at DESC)");
      await sql.unsafe(`
        CREATE TABLE IF NOT EXISTS document_chunks (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
          user_id TEXT NOT NULL,
          chunk_index INTEGER NOT NULL,
          content TEXT NOT NULL,
          embedding VECTOR(768) NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (document_id, chunk_index)
        )
      `);
      await sql.unsafe("CREATE INDEX IF NOT EXISTS document_chunks_user_idx ON document_chunks (user_id)");
      await sql.unsafe("CREATE INDEX IF NOT EXISTS document_chunks_embedding_idx ON document_chunks USING hnsw (embedding vector_cosine_ops)");
      await sql.unsafe(`
        CREATE TABLE IF NOT EXISTS conversations (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id TEXT NOT NULL,
          title TEXT NOT NULL DEFAULT 'New conversation',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      await sql.unsafe("CREATE INDEX IF NOT EXISTS conversations_user_updated_idx ON conversations (user_id, updated_at DESC)");
      await sql.unsafe(`
        CREATE TABLE IF NOT EXISTS chat_messages (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
          user_id TEXT NOT NULL,
          role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
          content TEXT NOT NULL,
          citations JSONB NOT NULL DEFAULT '[]'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      await sql.unsafe("CREATE INDEX IF NOT EXISTS chat_messages_conversation_created_idx ON chat_messages (conversation_id, created_at ASC)");
      await sql.unsafe(`
        CREATE TABLE IF NOT EXISTS media_assets (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id TEXT NOT NULL,
          file_name TEXT NOT NULL,
          mime_type TEXT NOT NULL,
          file_type TEXT NOT NULL CHECK (file_type IN ('image', 'video')),
          size_bytes BIGINT NOT NULL,
          storage_key TEXT,
          imagekit_file_id TEXT,
          imagekit_url TEXT,
          thumbnail_url TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      await sql.unsafe("ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS storage_key TEXT");
      await sql.unsafe("ALTER TABLE media_assets ALTER COLUMN imagekit_file_id DROP NOT NULL");
      await sql.unsafe("ALTER TABLE media_assets ALTER COLUMN imagekit_url DROP NOT NULL");
      await sql.unsafe("CREATE INDEX IF NOT EXISTS media_assets_user_created_idx ON media_assets (user_id, created_at DESC)");
    })().catch((error) => {
      globalThis.ragSchemaReady = undefined;
      throw error;
    });
  }

  await globalThis.ragSchemaReady;
}
