import {
  buildPayload,
  PR_QUERY,
  type BuildPayloadResult,
  type RawPullRequest,
  type SearchResponse,
  type User,
} from "./shared.ts";

interface GraphqlPayload<T> {
  data?: T;
  errors?: Array<{ message: string }>;
}

async function githubGraphql<T>(
  token: string,
  query: string,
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

  const payload = await response.json() as GraphqlPayload<T>;
  if (payload.errors?.length) {
    throw new Error(payload.errors.map((error) => error.message).join("; "));
  }
  if (!payload.data) throw new Error("GitHub API returned no data");
  return payload.data;
}

async function fetchViewer(token: string): Promise<User> {
  const data = await githubGraphql<{ viewer: User }>(
    token,
    "query { viewer { login } }",
  );
  return data.viewer;
}

async function fetchAllPullRequests(
  token: string,
  login: string,
): Promise<RawPullRequest[]> {
  const nodes: RawPullRequest[] = [];
  let after: string | null = null;

  while (true) {
    const page: { search: SearchResponse["search"] } = await githubGraphql(
      token,
      PR_QUERY,
      { search: `is:pr author:${login}`, after },
    );
    const search = page.search;
    nodes.push(
      ...search.nodes.filter((node): node is RawPullRequest => node !== null),
    );
    if (!search.pageInfo.hasNextPage) break;
    after = search.pageInfo.endCursor;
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
