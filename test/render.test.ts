import { describe, expect, test } from "bun:test";
import { renderPage } from "../render.ts";
import { buildPayload } from "../shared.ts";
import type { RawPullRequest, User } from "../shared.ts";

const user: User = { login: "mmmmaharshi" };

function pr(
  number: number,
  title: string,
  options: { state?: string; isDraft?: boolean } = {},
): RawPullRequest {
  return {
    number,
    title,
    url: `https://github.com/someone/repo/pull/${number}`,
    state: options.state ?? "OPEN",
    isDraft: options.isDraft ?? false,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-02T00:00:00Z",
    closedAt: null,
    mergedAt: null,
    repository: {
      nameWithOwner: "someone/repo",
      isPrivate: false,
      owner: { login: "someone" },
    },
  };
}

async function template(): Promise<string> {
  return Bun.file(new URL("../index.html", import.meta.url)).text();
}

describe("renderPage", () => {
  test("pre-renders metadata content, stats, tabs, and escaped cards", async () => {
    const { payload } = buildPayload(
      user,
      [
        pr(1, "<script>alert('x')</script>"),
        pr(2, "Draft work", { isDraft: true }),
        pr(3, "Merged work", { state: "MERGED" }),
      ],
      false,
    );

    const html = renderPage(await template(), payload);
    expect(html).not.toContain("Loading…");
    expect(html).toContain('id="user-login">@mmmmaharshi</span>');
    expect(html).toContain('id="stat-total">3</strong>');
    expect(html).toContain('id="stat-waiting">2</strong>');
    expect(html).toContain('id="stat-merged">1</strong>');
    expect(html).toContain('id="result-count" aria-live="polite">3 pull requests</p>');
    expect(html).toContain('data-count="waiting">2</span>');
    expect(html).toContain('data-count="merged">1</span>');
    expect(html).toContain('<h2 class="pr-title-row">');
    expect(html).toContain("&lt;script&gt;alert(&#39;x&#39;)&lt;/script&gt;");
    expect(html).not.toContain("<script>alert('x')</script>");
    expect(html.match(/class="pr-card"/g)?.length).toBe(3);
  });
});
