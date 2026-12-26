import { countStatuses } from "./shared.ts";
import type { DataPayload, PullRequest, PullRequestStatus } from "./shared.ts";

const STATUS_LABEL: Record<PullRequestStatus, string> = {
  open: "Waiting",
  draft: "Draft",
  merged: "Merged",
  closed: "Closed",
};

const STATUS_DATE_LABEL: Record<PullRequestStatus, string> = {
  open: "Updated",
  draft: "Updated",
  merged: "Merged",
  closed: "Closed",
};

const ICONS: Record<string, string> = {
  open: '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M13 6h3a2 2 0 0 1 2 2v7"/><path d="M6 9v12"/>',
  draft: '<path d="M12 20h9"/><path d="M16.5 3.5a2 2 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  merged: '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M6 21V9a9 9 0 0 0 9 9"/>',
  closed: '<circle cx="12" cy="12" r="9"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/>',
  lock: '<rect width="14" height="11" x="5" y="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
};

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

const updatedFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "UTC",
  timeZoneName: "short",
});

function escapeHtml(value: string): string {
  return value.replaceAll(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;",
  })[character] ?? character);
}

function date(value: string | null): string {
  const parsed = Date.parse(value ?? "");
  return Number.isNaN(parsed) ? "—" : dateFormatter.format(new Date(parsed));
}

function icon(name: string): string {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] ?? ""}</svg>`;
}

function renderCard(pr: PullRequest): string {
  const repo = escapeHtml(pr.repository.nameWithOwner);
  const title = escapeHtml(pr.title);
  const url = escapeHtml(pr.url);
  const label = STATUS_LABEL[pr.status];
  const dateLabel = STATUS_DATE_LABEL[pr.status];
  const statusValue = pr.status === "merged"
    ? pr.mergedAt
    : pr.status === "closed"
      ? pr.closedAt
      : pr.updatedAt;
  const privateTag = pr.repository.isPrivate
    ? `<span class="tag">${icon("lock")}Private</span>`
    : "";

  return `<article class="pr-card" data-status="${pr.status}">
  <div class="pr-status-icon">${icon(pr.status)}</div>
  <div class="pr-main">
    <h2 class="pr-title-row"><a class="pr-title" href="${url}" target="_blank" rel="noopener noreferrer">${title}</a> <span class="pr-number">#${pr.number}</span></h2>
    <div class="pr-meta"><span class="repo-chip">${repo}</span>${privateTag}<span class="meta-time">Opened ${date(pr.createdAt)}</span></div>
  </div>
  <div class="pr-side"><span class="status-badge">${label}</span><span class="status-date">${dateLabel} ${date(statusValue)}</span></div>
</article>`;
}

function replaceInner(html: string, id: string, content: string): string {
  const pattern = new RegExp(`(<([a-zA-Z0-9]+)[^>]*\\bid="${id}"[^>]*>)([\\s\\S]*?)(</\\2>)`);
  if (!pattern.test(html)) {
    throw new Error(`Missing template element: #${id}`);
  }
  return html.replace(pattern, (_match, open, _tag, _old, close) => `${open}${content}${close}`);
}

function replaceTabCount(html: string, tab: string, value: number): string {
  const pattern = new RegExp(`(<span class="tab-count" data-count="${tab}">)[^<]*(</span>)`);
  if (!pattern.test(html)) {
    throw new Error(`Missing tab count: ${tab}`);
  }
  return html.replace(pattern, `$1${value}$2`);
}

export function renderPage(template: string, payload: DataPayload): string {
  const total = payload.pullRequests.length;
  const counts = countStatuses(payload.pullRequests);
  const waiting = counts.open + counts.draft;
  const repoCount = new Set(payload.pullRequests.map((pr) => pr.repository.nameWithOwner)).size;
  const updated = Date.parse(payload.generatedAt);
  const updatedText = Number.isNaN(updated)
    ? "Update time unknown"
    : `Updated ${updatedFormatter.format(new Date(updated))}`;

  let html = replaceInner(template, "user-login", `@${escapeHtml(payload.user.login)}`);
  html = replaceInner(html, "generated-at", escapeHtml(updatedText));
  html = replaceInner(html, "stat-total", String(total));
  html = replaceInner(
    html,
    "stat-total-detail",
    `${repoCount} ${repoCount === 1 ? "repository" : "repositories"}`,
  );
  html = replaceInner(html, "stat-waiting", String(waiting));
  html = replaceInner(html, "stat-waiting-detail", `${counts.open} open, ${counts.draft} draft`);
  html = replaceInner(html, "stat-merged", String(counts.merged));
  html = replaceInner(
    html,
    "stat-merged-detail",
    total ? `${((counts.merged / total) * 100).toFixed(1)}% of all pull requests` : "No pull requests",
  );
  html = replaceInner(html, "stat-closed", String(counts.closed));
  html = replaceInner(
    html,
    "stat-closed-detail",
    total ? `${((counts.closed / total) * 100).toFixed(1)}% of all pull requests` : "No pull requests",
  );
  html = replaceInner(html, "result-count", `${total} ${total === 1 ? "pull request" : "pull requests"}`);
  html = replaceInner(html, "pr-list", payload.pullRequests.map(renderCard).join("\n"));
  html = replaceTabCount(html, "all", total);
  html = replaceTabCount(html, "waiting", waiting);
  html = replaceTabCount(html, "merged", counts.merged);
  html = replaceTabCount(html, "closed", counts.closed);

  return html;
}
