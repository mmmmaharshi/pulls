import { describe, expect, test } from "bun:test";
import {
  buildPayload,
  countStatuses,
  DATA_GLOBAL,
  filterPullRequests,
  parseDataFile,
  parsePublicOnly,
  serializeDataFile,
} from "../shared.ts";
import type { RawPullRequest, User } from "../shared.ts";

function pr(
  number: number,
  options: {
    owner: string;
    isPrivate?: boolean;
    state?: string;
    isDraft?: boolean;
  },
): RawPullRequest {
  return {
    number,
    title: `PR ${number}`,
    url: `https://github.com/${options.owner}/repo/pull/${number}`,
    state: options.state ?? "OPEN",
    isDraft: options.isDraft ?? false,
    createdAt: "2026-01-01T01:00:00Z",
    updatedAt: `2026-01-${String(number + 1).padStart(2, "0")}T00:00:00Z`,
    closedAt: null,
    mergedAt: null,
    repository: {
      nameWithOwner: `${options.owner}/repo`,
      isPrivate: options.isPrivate ?? false,
      owner: { login: options.owner },
    },
  };
}

const user: User = {
  login: "mmmmaharshi",
};

const fixtures = [
  pr(1, { owner: "mmmmaharshi" }),
  pr(2, { owner: "someone" }),
  pr(3, { owner: "someone", state: "MERGED" }),
  pr(4, { owner: "secret", isPrivate: true }),
];

describe("filterPullRequests", () => {
  test("hides pull requests in the user's own repositories", () => {
    const result = filterPullRequests(fixtures, "MMMMAHARSHI", false);
    expect(result.included.map((item) => item.number)).toEqual([2, 3, 4]);
    expect(result.excludedOwn).toBe(1);
    expect(result.excludedPrivate).toBe(0);
  });

  test("hides pull requests from private repositories when asked", () => {
    const result = filterPullRequests(fixtures, "mmmmaharshi", true);
    expect(result.included.map((item) => item.number)).toEqual([2, 3]);
    expect(result.excludedOwn).toBe(1);
    expect(result.excludedPrivate).toBe(1);
  });
});

describe("countStatuses", () => {
  test("counts open, draft, merged, and closed pull requests", () => {
    const counts = countStatuses([
      { status: "open" },
      { status: "draft" },
      { status: "merged" },
      { status: "closed" },
    ]);
    expect(counts).toEqual({ open: 1, draft: 1, merged: 1, closed: 1 });
  });
});

describe("buildPayload", () => {
  test("sorts, derives status, and trims repository details", () => {
    const { payload, excludedOwn, excludedPrivate } = buildPayload(user, fixtures, false);

    expect(payload.pullRequests.map((item) => item.number)).toEqual([4, 3, 2]);
    expect(payload.pullRequests.map((item) => item.status)).toEqual(["open", "merged", "open"]);
    expect(payload.pullRequests[0].repository).toEqual({
      nameWithOwner: "secret/repo",
      isPrivate: true,
    });
    expect("state" in payload.pullRequests[0]).toBe(false);
    expect("owner" in payload.pullRequests[0].repository).toBe(false);
    expect(excludedOwn).toBe(1);
    expect(excludedPrivate).toBe(0);
    expect(payload.generatedAt.endsWith("Z")).toBe(true);
  });

  test("drops private pull requests when public-only is set", () => {
    const { payload, excludedPrivate } = buildPayload(user, fixtures, true);
    expect(payload.pullRequests.map((item) => item.number)).toEqual([3, 2]);
    expect(excludedPrivate).toBe(1);
    expect(payload.publicOnly).toBe(true);
  });

  test("derives draft and closed statuses", () => {
    const { payload } = buildPayload(
      user,
      [
        pr(10, { owner: "someone", isDraft: true }),
        pr(11, { owner: "someone", state: "CLOSED" }),
      ],
      false,
    );
    expect(payload.pullRequests.map((item) => item.status)).toEqual(["closed", "draft"]);
  });
});

describe("serializeDataFile", () => {
  test("writes parseable data and escapes line separators", () => {
    const text = serializeDataFile({
      generatedAt: "2026-01-01T00:00:00Z",
      user,
      publicOnly: false,
      pullRequests: [{
        ...buildPayload(user, [pr(2, { owner: "someone" })], false).payload.pullRequests[0],
        title: "line\u2028break",
      }],
    });
    const prefix = `window.${DATA_GLOBAL} = `;
    expect(text.startsWith(`${prefix}{`)).toBe(true);
    expect(text.endsWith("};\n")).toBe(true);
    expect(text.includes(String.raw`\u2028`)).toBe(true);
    const parsed = parseDataFile(text);
    expect(parsed.pullRequests[0].title).toBe("line\u2028break");
  });

  test("rejects invalid payloads", () => {
    expect(() => parseDataFile(`window.${DATA_GLOBAL} = {"bad":true};`)).toThrow("Invalid data file payload");
  });
});

describe("parsePublicOnly", () => {
  test("accepts the documented enabled values", () => {
    expect(parsePublicOnly("1")).toBe(true);
    expect(parsePublicOnly("true")).toBe(true);
    expect(parsePublicOnly("TRUE")).toBe(true);
    expect(parsePublicOnly("false")).toBe(false);
    expect(parsePublicOnly(undefined)).toBe(false);
  });
});
