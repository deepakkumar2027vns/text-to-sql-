import { createNeonAuth } from "@neondatabase/auth/next/server";

export function getAuthServer() {
  const baseUrl = process.env.NEON_AUTH_BASE_URL;
  const cookieSecret = process.env.NEON_AUTH_COOKIE_SECRET;
  if (!baseUrl || !cookieSecret) return null;

  return createNeonAuth({
    baseUrl,
    cookies: { secret: cookieSecret },
  });
}

export async function requireUser() {
  const auth = getAuthServer();
  if (!auth) {
    const { AppError } = await import("@/lib/errors");
    throw new AppError("Configure Neon Auth to use the live workspace.", 503, "AUTH_NOT_CONFIGURED");
  }

  const { data, error } = await auth.getSession();
  if (error || !data?.user?.id) {
    const { AppError } = await import("@/lib/errors");
    throw new AppError("Sign in to access your workspace.", 401, "UNAUTHENTICATED");
  }

  return {
    id: data.user.id,
    name: data.user.name ?? data.user.email ?? "Workspace member",
    email: data.user.email ?? "",
    image: data.user.image ?? null,
  };
}
