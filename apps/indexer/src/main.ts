import { createServer } from "node:http";
import { runWorker } from "./import-worker.js";
import { createPool, schemaReady } from "@unfold/storage";

const pool = createPool(process.env.DATABASE_URL);
const stopping = new AbortController();
const worker = runWorker(pool, stopping.signal);
const server = createServer(async (request, response) => {
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("Content-Type", "application/json");
  if (request.url !== "/health/live" && request.url !== "/health/ready") {
    response.writeHead(404).end();
    return;
  }
  if (request.method !== "GET") {
    response.writeHead(405, { Allow: "GET" }).end();
    return;
  }
  if (request.url === "/health/live") {
    response.end(JSON.stringify({ status: "live" }));
    return;
  }
  const ready = await schemaReady(pool);
  response.writeHead(ready ? 200 : 503).end(JSON.stringify({ status: ready ? "ready" : "unavailable" }));
});

server.listen(3100, "0.0.0.0");
function shutdown(): void {
  stopping.abort();
  server.close(() => { void worker.finally(() => pool.end()); });
}
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
