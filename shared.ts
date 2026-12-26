export const DATA_FILE = "data.js";
export const DATA_GLOBAL = "PR_DATA";
export const PULL_REQUEST_STATUSES = ["open", "draft", "merged", "closed"] as const;

export type JsonValue = string | number | boolean | null | Array<JsonValue> | JsonObject;
export type JsonObject = { [key: string]: JsonValue };
export type PullRequestStatus = typeof PULL_REQUEST_STATUSES[number];

export interface Repository {
  nameWithOwner: string;
  isPrivate: boolean;
  owner: {
    login: string;
  };
}

export interface RawPullRequest {
  number: number;
  title: string;
  url: string;
  state: string;
  isDraft: boolean;
  createdAt: string;
  updatedAt: string;
  closedAt: string | null;
  mergedAt: string | null;
  repository: Repository;
}

export interface PullRequest {
  number: number;
  title: string;
  url: string;
  status: PullRequestStatus;
  createdAt: string;
  updatedAt: string;
  closedAt: string | null;
  mergedAt: string | null;
  repository: {
    nameWithOwner: string;
    isPrivate: boolean;
  };
}

export interface User {
  login: string;
}

export interface SearchResponse {
  search: {
    pageInfo: {
      hasNextPage: boolean;
      endCursor: string | null;
    };
    nodes: Array<RawPullRequest | null>;
  };
}

export interface DataPayload {
  generatedAt: string;
  user: User;
  publicOnly: boolean;
  pullRequests: Array<PullRequest>;
}

export interface BuildPayloadResult {
  payload: DataPayload;
  excludedOwn: number;
  excludedPrivate: number;
}

export const PR_QUERY = `
query($search: String!, $after: String) {
  search(query: $search, type: ISSUE, first: 100, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes {
      ... on PullRequest {
        number
        title
        url
        state
        isDraft
        createdAt
        updatedAt
        closedAt
        mergedAt
        repository {
          nameWithOwner
          isPrivate
          owner { login }
        }
      }
    }
  }
}
`.trim();

export function pullRequestStatus(
  pr: Pick<RawPullRequest, "state" | "isDraft">,
): PullRequestStatus {
  const state = pr.state.toUpperCase();
  if (state === "MERGED") {
    return "merged";
  }
  if (state === "CLOSED") {
    return "closed";
  }
  return pr.isDraft ? "draft" : "open";
}

export function isRecord(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null;
}

export function isJsonArray(value: unknown): value is Array<JsonValue> {
  return Array.isArray(value);
}

function isPullRequestStatus(value: unknown): value is PullRequestStatus {
  return PULL_REQUEST_STATUSES.some((status) => status === value);
}

function isUser(value: unknown): value is User {
  return isRecord(value) && typeof value.login === "string";
}

function isPullRequest(value: unknown): value is PullRequest {
  if (!isRecord(value) || !isRecord(value.repository)) {
    return false;
  }
  const repository = value.repository;
  return typeof value.number === "number"
    && typeof value.title === "string"
    && typeof value.url === "string"
    && isPullRequestStatus(value.status)
    && typeof value.createdAt === "string"
    && typeof value.updatedAt === "string"
    && (value.closedAt === null || typeof value.closedAt === "string")
    && (value.mergedAt === null || typeof value.mergedAt === "string")
    && typeof repository.nameWithOwner === "string"
    && typeof repository.isPrivate === "boolean";
}

function isDataPayload(value: unknown): value is DataPayload {
  if (!isRecord(value)) {
    return false;
  }
  return typeof value.generatedAt === "string"
    && isUser(value.user)
    && typeof value.publicOnly === "boolean"
    && isJsonArray(value.pullRequests)
    && value.pullRequests.every(isPullRequest);
}

export function filterPullRequests(
  all: Array<RawPullRequest>,
  login: string,
  publicOnly: boolean,
): {
  included: Array<RawPullRequest>;
  excludedOwn: number;
  excludedPrivate: number;
} {
  const ownLogin = login.toLowerCase();
  const isOwn = (pr: RawPullRequest) =>
    pr.repository.owner.login.toLowerCase() === ownLogin;
  const own = all.filter(isOwn);
  const external = all.filter((pr) => !isOwn(pr));
  const included = publicOnly
    ? external.filter((pr) => !pr.repository.isPrivate)
    : external;

  return {
    included,
    excludedOwn: own.length,
    excludedPrivate: external.length - included.length,
  };
}

export function buildPayload(
  user: User,
  allPrs: Array<RawPullRequest>,
  publicOnly: boolean,
): BuildPayloadResult {
  const { included, excludedOwn, excludedPrivate } = filterPullRequests(
    allPrs,
    user.login,
    publicOnly,
  );
  const pullRequests = included
    .toSorted((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""))
    .map((pr): PullRequest => ({
      number: pr.number,
      title: pr.title,
      url: pr.url,
      status: pullRequestStatus(pr),
      createdAt: pr.createdAt,
      updatedAt: pr.updatedAt,
      closedAt: pr.closedAt,
      mergedAt: pr.mergedAt,
      repository: {
        nameWithOwner: pr.repository.nameWithOwner,
        isPrivate: pr.repository.isPrivate,
      },
    }));

  return {
    payload: {
      generatedAt: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
      user,
      publicOnly,
      pullRequests,
    },
    excludedOwn,
    excludedPrivate,
  };
}

export function countStatuses(
  pullRequests: Array<Pick<PullRequest, "status">>,
): Record<PullRequestStatus, number> {
  const counts: Record<PullRequestStatus, number> = {
    open: 0,
    draft: 0,
    merged: 0,
    closed: 0,
  };
  for (const pr of pullRequests) {
    counts[pr.status] += 1;
  }
  return counts;
}

export function serializeDataFile(payload: DataPayload): string {
  const raw = JSON.stringify(payload, null, 2)
    .replaceAll(String.fromCharCode(0x20_28), String.raw`\u2028`)
    .replaceAll(String.fromCharCode(0x20_29), String.raw`\u2029`);
  return `window.${DATA_GLOBAL} = ${raw};\n`;
}

export function parseDataFile(source: string): DataPayload {
  const prefix = `window.${DATA_GLOBAL} = `;
  const trimmed = source.trim();
  if (!trimmed.startsWith(prefix) || !trimmed.endsWith(";")) {
    throw new Error("Invalid data file format");
  }
  const parsed: unknown = JSON.parse(trimmed.slice(prefix.length, -1));
  if (!isDataPayload(parsed)) {
    throw new Error("Invalid data file payload");
  }
  return parsed;
}

export function parsePublicOnly(value?: string): boolean {
  return value === "1" || value?.toLowerCase() === "true";
}
