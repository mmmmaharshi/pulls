import { fetchLiveData } from "./github.ts";
import {
  DATA_FILE,
  parsePublicOnly,
  serializeDataFile,
} from "./shared.ts";

interface AssetsBinding {
  fetch(request: Request): Promise<Response>;
}

interface KvBinding {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
}

interface Env {
  GITHUB_TOKEN?: string;
  PUBLIC_ONLY?: string;
  ASSETS: AssetsBinding;
  PRS: KvBinding;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === `/${DATA_FILE}`) {
      const liveData = await env.PRS.get(DATA_FILE);
      if (liveData) {
        return new Response(liveData, {
          headers: {
            "Content-Type": "text/javascript; charset=utf-8",
            "Cache-Control": "public, max-age=60",
          },
        });
      }
    }
    return env.ASSETS.fetch(request);
  },

  async scheduled(_event: unknown, env: Env): Promise<void> {
    if (!env.GITHUB_TOKEN) {
      console.error("Skipping live refresh: GITHUB_TOKEN is not set.");
      return;
    }
    try {
      const { payload } = await fetchLiveData(
        env.GITHUB_TOKEN,
        parsePublicOnly(env.PUBLIC_ONLY),
      );
      await env.PRS.put(DATA_FILE, serializeDataFile(payload));
    } catch (error) {
      console.error(
        "Live refresh failed:",
        error instanceof Error ? error.message : String(error),
      );
    }
  },
};
