import { createPool, schemaReady } from "@unfold/storage";

export const dynamic = "force-dynamic";
let pool: ReturnType<typeof createPool> | undefined;

export async function GET(): Promise<Response> {
  // Next also loads route modules during builds, before runtime configuration exists.
  const databaseUrl = process.env.DATABASE_URL;
  if (databaseUrl) pool ??= createPool(databaseUrl);
  const ready = pool ? await schemaReady(pool) : false;

  return Response.json({ status: ready ? "ready" : "unavailable" }, {
    status: ready ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
