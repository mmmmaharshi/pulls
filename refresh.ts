#!/usr/bin/env bun
import path from "node:path";
import { fetchLiveData } from "./github.ts";
import { getLocalGithubToken } from "./local-token.ts";
import {
  countStatuses,
  DATA_FILE,
  parsePublicOnly,
  PULL_REQUEST_STATUSES,
  serializeDataFile,
} from "./shared.ts";

async function main(): Promise<void> {
  if (Bun.argv.length > 2) {
    throw new Error(
      "This command takes no arguments. Use PUBLIC_ONLY=true bun run refresh to hide private repositories.",
    );
  }
  const token = getLocalGithubToken();
  if (!token) {
    throw new Error("GitHub token not found. Run gh auth login or set GITHUB_TOKEN.");
  }

  const publicOnly = parsePublicOnly(Bun.env.PUBLIC_ONLY);
  const { payload, excludedOwn, excludedPrivate } = await fetchLiveData(token, publicOnly);
  await Bun.write(path.join(import.meta.dir, DATA_FILE), serializeDataFile(payload));

  const counts = countStatuses(payload.pullRequests);
  console.log(`Wrote ${payload.pullRequests.length} pull requests for @${payload.user.login} to ${DATA_FILE}`);
  console.log(
    "  " + PULL_REQUEST_STATUSES.map((key) => `${counts[key]} ${key}`).join(", "),
  );
  if (excludedOwn > 0) {
    console.log(`Skipped ${excludedOwn} pull requests in @${payload.user.login}'s own repositories`);
  }
  if (excludedPrivate > 0) {
    console.log(`Skipped ${excludedPrivate} pull requests from private repositories`);
  }
}

if (import.meta.main) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
