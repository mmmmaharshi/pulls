import {
  buildPayload,
  isJsonArray,
  isRecord,
  PR_QUERY,
} from "./shared.ts";
import type {
  BuildPayloadResult,
  RawPullRequest,
  User,
} from "./shared.ts";

interface SearchPage {
  hasNextPage: boolean;
  endCursor: string | null;
  nodes: Array<RawPullRequest>;
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isUser(value: unknown): value is User {
  return isRecord(value) && typeof value.login === "string";
}

function isRawPullRequest(value: unknown): value is RawPullRequest {
  if (!isRecord(value)) {
    return false;
  }
  const repository = value.repository;
  if (!isRecord(repository)) {
    return false;
  }
  const owner = repository.owner;
  if (!isRecord(owner)) {
    return false;
  }
  return typeof value.number === "number"
    && typeof value.title === "string"
    && typeof value.url === "string"
    && typeof value.state === "string"
    && typeof value.isDraft === "boolean"
    && typeof value.createdAt === "string"
    && typeof value.updatedAt === "string"
    && isNullableString(value.closedAt)
    && isNullableString(value.mergedAt)
    && typeof repository.nameWithOwner === "string"
    && typeof repository.isPrivate === "boolean"
    && typeof owner.login === "string";
}

function parseViewer(data: unknown): User {
  if (!isRecord(data)) {
    throw new Error("GitHub API returned an invalid viewer");
  }
  const viewer = data.viewer;
  if (!isUser(viewer)) {
    throw new Error("GitHub API returned an invalid viewer");
  }
  return viewer;
}

function parseSearchPage(data: unknown): SearchPage {
  if (!isRecord(data)) {
    throw new Error("GitHub API returned an invalid search response");
  }
  const search = data.search;
  if (!isRecord(search)) {
    throw new Error("GitHub API returned an invalid search response");
  }
  const pageInfo = search.pageInfo;
  const rawNodes = search.nodes;
  if (
    !isRecord(pageInfo)
    || typeof pageInfo.hasNextPage !== "boolean"
    || !isNullableString(pageInfo.endCursor)
    || !isJsonArray(rawNodes)
  ) {
    throw new Error("GitHub API returned an invalid search page");
  }
  const nodes: Array<RawPullRequest> = [];
  for (const node of rawNodes) {
    if (node === null) {
      continue;
    }
    if (!isRawPullRequest(node)) {
      throw new Error("GitHub API returned an invalid pull request");
    }
    nodes.push(node);
  }
  return {
    hasNextPage: pageInfo.hasNextPage,
    endCursor: pageInfo.endCursor,
    nodes,
  };
}

async function githubGraphql<T>(
  token: string,
  query: string,
  parse: (data: unknown) => T,
  variables: Record<string, string | null> = {},
): Promise<T> {
  const response = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `bearer ${token}`,
      "Content-Type": "application/json",
      "User-Agent": "pullboard",
    },
    body: JSON.stringify({ query, variables }),
  });

  if (!response.ok) {
    throw new Error(`GitHub API returned HTTP ${response.status}`);
  }

  const payload: unknown = await response.json();
  if (!isRecord(payload)) {
    throw new Error("GitHub API returned invalid JSON");
  }
  const errors = payload.errors;
  if (isJsonArray(errors) && errors.length > 0) {
    const messages: Array<string> = [];
    for (const error of errors) {
      if (isRecord(error) && typeof error.message === "string") {
        messages.push(error.message);
      }
    }
    throw new Error(messages.join("; ") || "GitHub API returned errors");
  }
  if (payload.data === undefined || payload.data === null) {
    throw new Error("GitHub API returned no data");
  }
  return parse(payload.data);
}

async function fetchViewer(token: string): Promise<User> {
  return await githubGraphql(token, "query { viewer { login } }", parseViewer);
}

async function fetchAllPullRequests(
  token: string,
  login: string,
): Promise<Array<RawPullRequest>> {
  const nodes: Array<RawPullRequest> = [];
  let after: string | null = null;

  while (true) {
    const page: SearchPage = await githubGraphql<SearchPage>(token, PR_QUERY, parseSearchPage, {
      search: `is:pr author:${login}`,
      after,
    });
    nodes.push(...page.nodes);
    if (!page.hasNextPage) {
      break;
    }
    after = page.endCursor;
  }

  return nodes;
}

export async function fetchLiveData(
  token: string,
  publicOnly: boolean,
): Promise<BuildPayloadResult> {
  const user = await fetchViewer(token);
  const allPrs = await fetchAllPullRequests(token, user.login);
  return buildPayload(user, allPrs, publicOnly);
}
