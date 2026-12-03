import { getAuthServer } from "@/lib/auth/server";

export const runtime = "nodejs";

function notConfigured() {
  return Response.json(
    { error: { code: "AUTH_NOT_CONFIGURED", message: "Configure Neon Auth before signing in." } },
    { status: 503 },
  );
}

const auth = getAuthServer();
const handlers = auth?.handler();

export const GET = handlers?.GET ?? notConfigured;
export const POST = handlers?.POST ?? notConfigured;
