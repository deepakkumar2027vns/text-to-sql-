const requiredServices = [
  {
    id: "database",
    name: "Neon Postgres",
    env: ["DATABASE_URL"],
  },
  {
    id: "auth",
    name: "Neon Auth",
    env: ["NEON_AUTH_BASE_URL", "NEON_AUTH_COOKIE_SECRET"],
  },
  {
    id: "ai",
    name: "Gemini",
    env: ["GEMINI_API_KEY"],
  },
  {
    id: "media",
    name: "Neon Object Storage",
    env: ["AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_ENDPOINT_URL_S3", "AWS_REGION"],
  },
] as const;

export function getServiceStatus() {
  const services = requiredServices.map((service) => ({
    id: service.id,
    name: service.name,
    configured: service.env.every((key) => Boolean(process.env[key]?.trim())),
  }));

  const missing = requiredServices
    .flatMap((service) => service.env.map((key) => ({ key, service: service.name })))
    .filter(({ key }) => !process.env[key]?.trim())
    .map(({ key }) => key);

  return {
    mode: missing.length === 0 ? "live" : "preview",
    ready: missing.length === 0,
    services,
    missing,
  };
}

export function getUploadLimitBytes() {
  const megabytes = Number(process.env.MAX_UPLOAD_MB ?? 15);
  const safeMegabytes = Number.isFinite(megabytes) && megabytes > 0 ? megabytes : 15;
  return Math.min(safeMegabytes, 50) * 1024 * 1024;
}
