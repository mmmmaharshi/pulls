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

export interface WorkerEnv {
  GITHUB_TOKEN?: string;
  PUBLIC_ONLY?: string;
  ASSETS: AssetsBinding;
  PRS: KvBinding;
}

const SECURITY_HEADERS: Record<string, string> = {
  "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
};

function harden(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    headers.set(name, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function redirect(location: string): Response {
  return harden(new Response(null, {
    status: 301,
    headers: { Location: location },
  }));
}

function isLocalHost(hostname: string): boolean {
  return hostname === "localhost"
    || hostname === "127.0.0.1"
    || hostname === "[::1]"
    || hostname.endsWith(".localhost");
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.protocol === "http:" && !isLocalHost(url.hostname)) {
      const secure = new URL(url);
      secure.protocol = "https:";
      return redirect(secure.toString());
    }

    if (url.pathname === "/index.html") {
      return redirect(new URL("/", url).toString());
    }

    if (url.pathname === `/${DATA_FILE}`) {
      const liveData = await env.PRS.get(DATA_FILE);
      if (liveData) {
        return harden(new Response(liveData, {
          headers: {
            "Content-Type": "text/javascript; charset=utf-8",
            "Cache-Control": "public, max-age=60",
          },
        }));
      }
    }

    return harden(await env.ASSETS.fetch(request));
  },

  async scheduled(_event: unknown, env: WorkerEnv): Promise<void> {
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
