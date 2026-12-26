export function getLocalGithubToken(): string | undefined {
  if (Bun.env.GITHUB_TOKEN) {
    return Bun.env.GITHUB_TOKEN;
  }
  const result = Bun.spawnSync(["gh", "auth", "token"], {
    stdout: "pipe",
    stderr: "pipe",
  });
  if (result.exitCode !== 0) {
    return undefined;
  }
  const token = new TextDecoder().decode(result.stdout).trim();
  return token || undefined;
}
