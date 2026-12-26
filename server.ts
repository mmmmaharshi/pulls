import path from "node:path";
import { fetchLiveData } from "./github.ts";
import { getLocalGithubToken } from "./local-token.ts";
import {
  DATA_FILE,
  parsePublicOnly,
  serializeDataFile,
} from "./shared.ts";
import { STATIC_FILES } from "./static-files.ts";

const root = import.meta.dir;
const REFRESH_INTERVAL_MS = 60 * 60 * 1000;
const snapshotPath = path.join(root, DATA_FILE);

let currentData = await Bun.file(snapshotPath).text();
let lastError = "";

async function refreshLiveData(): Promise<void> {
  const token = getLocalGithubToken();
  if (!token) {
    return;
  }
  try {
    const { payload } = await fetchLiveData(token, parsePublicOnly(Bun.env.PUBLIC_ONLY));
    currentData = serializeDataFile(payload);
    lastError = "";
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message !== lastError) {
      lastError = message;
      console.error("Live refresh failed:", message);
    }
  }
}

function staticResponse(relativePath: string): Response {
  return new Response(Bun.file(path.join(root, relativePath)));
}

const routes: Record<string, () => Response> = Object.fromEntries(
  STATIC_FILES.map((file) => [`/${file}`, () => staticResponse(file)]),
);
routes["/"] = () => staticResponse("index.html");
routes[`/${DATA_FILE}`] = () =>
  new Response(currentData, {
    headers: {
      "Content-Type": "text/javascript; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });

void refreshLiveData();
setInterval(() => void refreshLiveData(), REFRESH_INTERVAL_MS);

const server = Bun.serve({
  port: Number(Bun.env.PORT ?? 3000),
  routes,
});

console.log(`Listening on ${server.url}`);
