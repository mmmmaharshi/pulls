import { describe, expect, test } from "bun:test";
import worker from "../worker.ts";
import type { WorkerEnv } from "../worker.ts";

function makeEnv(overrides: Partial<WorkerEnv> = {}): WorkerEnv {
  return {
    ASSETS: {
      fetch: (_request) => Promise.resolve(new Response("asset", {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "public, max-age=300",
        },
      })),
    },
    PRS: {
      get: () => Promise.resolve(null),
      put: () => Promise.resolve(),
    },
    ...overrides,
  };
}

describe("worker fetch", () => {
  test("redirects public HTTP requests to HTTPS with 301", async () => {
    const response = await worker.fetch(
      new Request("http://pullboard.pmanoharmaharshi.workers.dev/list?x=1"),
      makeEnv(),
    );
    expect(response.status).toBe(301);
    expect(response.headers.get("Location")).toBe("https://pullboard.pmanoharmaharshi.workers.dev/list?x=1");
    expect(response.headers.get("Strict-Transport-Security")).toContain("max-age=31536000");
  });

  test("keeps local HTTP requests working", async () => {
    const response = await worker.fetch(
      new Request("http://127.0.0.1:8787/"),
      makeEnv(),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Location")).toBeNull();
  });

  test("redirects /index.html to /", async () => {
    const response = await worker.fetch(
      new Request("https://pullboard.pmanoharmaharshi.workers.dev/index.html"),
      makeEnv(),
    );
    expect(response.status).toBe(301);
    expect(response.headers.get("Location")).toBe("https://pullboard.pmanoharmaharshi.workers.dev/");
  });

  test("adds security headers and keeps asset cache headers", async () => {
    const response = await worker.fetch(
      new Request("https://pullboard.pmanoharmaharshi.workers.dev/"),
      makeEnv(),
    );
    expect(response.headers.get("Cache-Control")).toBe("public, max-age=300");
    expect(response.headers.get("Content-Security-Policy")).toContain("default-src 'self'");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(response.headers.get("Permissions-Policy")).toBe("camera=(), microphone=(), geolocation=()");
  });

  test("serves data.js from KV when present", async () => {
    const response = await worker.fetch(
      new Request("https://pullboard.pmanoharmaharshi.workers.dev/data.js"),
      makeEnv({
        PRS: {
          get: () => Promise.resolve("window.PR_DATA = {};"),
          put: () => Promise.resolve(),
        },
      }),
    );
    expect(response.headers.get("Content-Type")).toBe("text/javascript; charset=utf-8");
    expect(response.headers.get("Cache-Control")).toBe("public, max-age=60");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(await response.text()).toBe("window.PR_DATA = {};");
  });
});
