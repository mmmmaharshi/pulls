export const DATA_FILE = "data.js";
export const DATA_GLOBAL = "PR_DATA";
export const PULL_REQUEST_STATUSES = ["open", "draft", "merged", "closed"] as const;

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
  pullRequests: PullRequest[];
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
  if (state === "MERGED") return "merged";
  if (state === "CLOSED") return "closed";
  return pr.isDraft ? "draft" : "open";
}

export function filterPullRequests(
  all: RawPullRequest[],
  login: string,
  publicOnly: boolean,
): {
  included: RawPullRequest[];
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
  allPrs: RawPullRequest[],
  publicOnly: boolean,
): BuildPayloadResult {
  const { included, excludedOwn, excludedPrivate } = filterPullRequests(
    allPrs,
    user.login,
    publicOnly,
  );
  const pullRequests = [...included]
    .sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""))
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
  const counts = Object.fromEntries(
    PULL_REQUEST_STATUSES.map((status) => [status, 0]),
  ) as Record<PullRequestStatus, number>;
  for (const pr of pullRequests) counts[pr.status] += 1;
  return counts;
}

export function serializeDataFile(payload: DataPayload): string {
  const raw = JSON.stringify(payload, null, 2)
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
  return `window.${DATA_GLOBAL} = ${raw};\n`;
}

export function parseDataFile(source: string): DataPayload {
  const prefix = `window.${DATA_GLOBAL} = `;
  const trimmed = source.trim();
  if (!trimmed.startsWith(prefix) || !trimmed.endsWith(";")) {
    throw new Error("Invalid data file format");
  }
  return JSON.parse(trimmed.slice(prefix.length, -1)) as DataPayload;
}

export function parsePublicOnly(value?: string): boolean {
  return value === "1" || value?.toLowerCase() === "true";
}
