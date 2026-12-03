import { getSql } from "@/lib/db";
import { getServiceStatus } from "@/lib/config";

export const runtime = "nodejs";

export async function GET() {
  const status = getServiceStatus();
  let databaseConnected = false;

  if (process.env.DATABASE_URL) {
    try {
      const sql = getSql();
      await sql`SELECT 1`;
      databaseConnected = true;
    } catch {
      databaseConnected = false;
    }
  }

  return Response.json({
    ...status,
    databaseConnected,
    checkedAt: new Date().toISOString(),
  });
}
