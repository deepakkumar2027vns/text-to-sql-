# Atlas RAG Chat Workspace

Atlas is a document-grounded chat app based on the original text-to-SQL notebooks. The repository now includes a Next.js workspace for uploading files, indexing their text, and asking questions with source references. The original notebooks remain in the root for reference.

## Stack

- Next.js App Router and React with a Node.js backend
- Tailwind CSS with shadcn-style UI primitives, Heroicons, and Motion animations
- Neon Postgres with pgvector for documents, chat history, and semantic search
- Neon Auth for account sessions
- Gemini embeddings and chat responses
- Neon Object Storage for private document and image/video files

## Run locally

1. Install Node.js 20.9 or later.
2. Install dependencies: `npm install`
3. Copy `.env.example` to `.env.local` and add your service values.
4. Start the app: `npm run dev`
5. Open [http://localhost:3000](http://localhost:3000).

The dashboard opens in preview mode without service credentials. Preview mode displays example documents and the interface but does not upload files or send real AI requests.

## Configure services

- **Neon Postgres:** set `DATABASE_URL` to a pooled Neon connection string. The app creates its tables and vector index on its first authenticated database request. The database role must be able to enable `vector`.
- **Neon Auth:** enable Neon Auth in your Neon project, then set `NEON_AUTH_BASE_URL`, `NEXT_PUBLIC_NEON_AUTH_URL`, and `NEON_AUTH_COOKIE_SECRET` (use a random value with at least 32 characters).
- **Gemini:** set `GEMINI_API_KEY`. `GEMINI_CHAT_MODEL` defaults to `gemini-3.8-flash`.
- **Neon Object Storage:** `neon.ts` declares the private `assets` bucket. Link the project and branch, then run `neon deploy`; Neon provisions the bucket and writes `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3`, and `AWS_REGION` to `.env.local` (or `.env` if present). Run `neon env pull` to refresh those values later.

Once configured, sign in through Neon Auth. Document uploads accept PDF, DOCX, TXT, and Markdown up to `MAX_UPLOAD_MB` (default 15 MB). Text is extracted on the Node server, split into overlapping passages, embedded with Gemini, and saved in Neon. Original documents and media are stored in the private `assets` bucket; the app returns one-hour signed URLs for media. Existing ImageKit objects are not copied automatically, and existing media records continue to use their saved ImageKit URLs.

## Database

The reference schema is in [`db/schema.sql`](db/schema.sql). The app bootstraps the same schema on its first authenticated API request, including the `vector` extension and HNSW cosine index. You can also run the SQL manually in the Neon SQL Editor.

## API routes

- `GET /api/health` — service configuration and database connectivity
- `GET /api/documents`, `POST /api/documents` — list and index documents
- `DELETE /api/documents/:id` — remove a document and its passages
- `GET /api/media`, `POST /api/media` — list and store private Neon Object Storage media
- `GET /api/conversations`, `POST /api/chat` — chat history and RAG answers
- `/api/auth/*` — Neon Auth route handler

All workspace data APIs require an authenticated Neon Auth session. Neon Object Storage credentials and the Gemini API key stay on the server.
