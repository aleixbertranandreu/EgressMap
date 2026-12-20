import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export const dynamic = "force-static";

const WORKER_CANDIDATES = [
  path.join(process.cwd(), "node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs"),
  path.join(process.cwd(), "apps/web/node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs"),
];

export function GET() {
  const workerPath = WORKER_CANDIDATES.find((candidate) => existsSync(candidate));
  if (!workerPath) {
    return new Response("MapLibre worker bundle not found", { status: 404 });
  }

  const workerSource = readFileSync(workerPath, "utf8");
  return new Response(workerSource, {
    headers: {
      "Content-Type": "text/javascript; charset=utf-8",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
