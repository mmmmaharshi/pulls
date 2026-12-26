const DATA = window.PR_DATA ?? {
  generatedAt: null,
  user: { login: "" },
  publicOnly: false,
  pullRequests: [],
};
const PRS = DATA.pullRequests;
const USER = DATA.user;

const DEFAULT_STATE = {
  filter: "all",
  query: "",
  repo: "all",
  sort: "waiting",
};
const state = { ...DEFAULT_STATE };

const ICONS = {
  open: '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M13 6h3a2 2 0 0 1 2 2v7"/><path d="M6 9v12"/>',
  draft: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  merged: '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M6 21V9a9 9 0 0 0 9 9"/>',
  closed: '<circle cx="12" cy="12" r="9"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/>',
  lock: '<rect width="14" height="11" x="5" y="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
};

const STATUS = {
  open: { label: "Waiting", tab: "waiting", rank: 0, dateLabel: "Updated", dateField: "updatedAt" },
  draft: { label: "Draft", tab: "waiting", rank: 0, dateLabel: "Updated", dateField: "updatedAt" },
  merged: { label: "Merged", tab: "merged", rank: 1, dateLabel: "Merged", dateField: "mergedAt" },
  closed: { label: "Closed", tab: "closed", rank: 2, dateLabel: "Closed", dateField: "closedAt" },
};

const STATUS_PHRASE = {
  all: ["pull request", "pull requests"],
  waiting: ["waiting pull request", "waiting pull requests"],
  merged: ["merged pull request", "merged pull requests"],
  closed: ["closed pull request", "closed pull requests"],
};

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  year: "numeric",
});

const fullDateFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

const updatedFormatter = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

function icon(name) {
  const template = document.createElement("template");
  template.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] ?? ""}</svg>`;
  return template.content.firstElementChild;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

function matchesFilter(pr) {
  if (state.filter === "all") {
    return true;
  }
  return STATUS[pr.status]?.tab === state.filter;
}

function matchesRepo(pr) {
  return state.repo === "all" || pr.repository.nameWithOwner === state.repo;
}

function matchesQuery(pr) {
  const query = state.query.trim().toLowerCase();
  if (!query) {
    return true;
  }
  const haystack = [
    pr.title,
    pr.repository.nameWithOwner,
    `#${pr.number}`,
    String(pr.number),
  ].join(" ").toLowerCase();
  return haystack.includes(query);
}

function parseDate(value) {
  const parsed = Date.parse(value ?? "");
  return Number.isNaN(parsed) ? null : new Date(parsed);
}

function timeValue(value) {
  return parseDate(value)?.getTime() ?? 0;
}

const SORTERS = {
  waiting: (a, b) => {
    return (STATUS[a.status]?.rank ?? 9) - (STATUS[b.status]?.rank ?? 9)
      || timeValue(b.updatedAt) - timeValue(a.updatedAt);
  },
  updated: (a, b) => timeValue(b.updatedAt) - timeValue(a.updatedAt),
  newest: (a, b) => timeValue(b.createdAt) - timeValue(a.createdAt),
  oldest: (a, b) => timeValue(a.createdAt) - timeValue(b.createdAt),
  repo: (a, b) => {
    return a.repository.nameWithOwner.localeCompare(b.repository.nameWithOwner)
      || timeValue(b.updatedAt) - timeValue(a.updatedAt);
  },
};

function formatDate(value) {
  const date = parseDate(value);
  return date ? dateFormatter.format(date) : "—";
}

function fullDate(value) {
  const date = parseDate(value);
  return date ? fullDateFormatter.format(date) : "";
}

function formatUpdated(value) {
  const date = parseDate(value);
  return date ? updatedFormatter.format(date) : "—";
}

function pluralize(count, forms) {
  return count === 1 ? forms[0] : forms[1];
}

function percent(part, total) {
  if (!total) {
    return 0;
  }
  return (part / total) * 100;
}

function setupStaticChrome() {
  const login = USER.login;
  document.getElementById("user-login").textContent = login ? `@${login}` : "";
  document.getElementById("github-profile-link").href = login
    ? `https://github.com/${encodeURIComponent(login)}`
    : "https://github.com";
  if (login) {
    document.title = `Pullboard — @${login} pull requests: Open, Merged, Closed`;
    document.querySelector('meta[name="description"]')?.setAttribute(
      "content",
      `Track pull requests by @${login} in Pullboard: waiting, merged, and closed pull requests across repositories, refreshed hourly.`,
    );
  }

  const generatedAt = document.getElementById("generated-at");
  generatedAt.textContent = DATA.generatedAt
    ? `Updated ${formatUpdated(DATA.generatedAt)}`
    : "Update time unknown";
  generatedAt.title = fullDate(DATA.generatedAt);
}

function setupSummary() {
  const total = PRS.length;
  const statusCounts = Object.fromEntries(Object.keys(STATUS).map((status) => [status, 0]));
  const tabCounts = Object.fromEntries(Object.keys(STATUS_PHRASE).map((tab) => [tab, 0]));
  for (const pr of PRS) {
    const info = STATUS[pr.status];
    if (info) {
      statusCounts[pr.status] += 1;
      tabCounts[info.tab] += 1;
    }
    tabCounts.all += 1;
  }
  const { open, draft, merged, closed } = statusCounts;
  const waiting = tabCounts.waiting;
  const repoCount = new Set(PRS.map((pr) => pr.repository.nameWithOwner)).size;
  const privateCount = PRS.filter((pr) => pr.repository.isPrivate).length;
  const mergeRate = percent(merged, total);

  document.getElementById("stat-total").textContent = String(total);
  document.getElementById("stat-total-detail").textContent = `${repoCount} ${pluralize(repoCount, ["repository", "repositories"])}`;

  document.getElementById("stat-waiting").textContent = String(waiting);
  document.getElementById("stat-waiting-detail").textContent = `${open} open, ${draft} draft`;

  document.getElementById("stat-merged").textContent = String(merged);
  document.getElementById("stat-merged-detail").textContent = total
    ? `${mergeRate.toFixed(1)}% of all pull requests`
    : "No pull requests";

  document.getElementById("stat-closed").textContent = String(closed);
  document.getElementById("stat-closed-detail").textContent = total
    ? `${percent(closed, total).toFixed(1)}% of all pull requests`
    : "No pull requests";

  const privatePill = document.getElementById("private-pill");
  privatePill.hidden = privateCount === 0;
  privatePill.textContent = `Includes ${privateCount} private pull request${privateCount === 1 ? "" : "s"}`;
  document.getElementById("public-only-pill").hidden = !DATA.publicOnly;

  document.querySelectorAll("[data-count]").forEach((node) => {
    node.textContent = String(tabCounts[node.dataset.count] ?? 0);
  });

  const footerPrivacy = document.getElementById("footer-privacy");
  if (privateCount > 0) {
    const where = privateCount === 1 ? "a private repository" : "private repositories";
    footerPrivacy.textContent = `This page includes ${privateCount} pull request${privateCount === 1 ? "" : "s"} from ${where}. Do not publish data.js. To make a public copy, run PUBLIC_ONLY=true bun run refresh.`;
  } else if (DATA.publicOnly) {
    footerPrivacy.textContent = "This page contains public repositories only.";
  }
  document.getElementById("site-footer").hidden = !footerPrivacy.textContent;
}

function setupRepoFilter() {
  const counts = new Map();
  for (const pr of PRS) {
    const repo = pr.repository.nameWithOwner;
    counts.set(repo, (counts.get(repo) || 0) + 1);
  }

  const ordered = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const select = document.getElementById("repo-filter");
  select.replaceChildren(new Option(`All repositories (${PRS.length})`, "all"));

  for (const [repo, count] of ordered) {
    select.add(new Option(`${repo} (${count})`, repo));
  }
}

function buildCard(pr) {
  const status = pr.status;
  const card = el("article", "pr-card");
  card.dataset.status = status;

  const statusIcon = el("div", "pr-status-icon");
  statusIcon.append(icon(status));

  const main = el("div", "pr-main");

  const titleRow = el("h2", "pr-title-row");
  const titleLink = el("a", "pr-title", pr.title);
  titleLink.href = pr.url;
  titleLink.target = "_blank";
  titleLink.rel = "noopener noreferrer";
  titleRow.append(titleLink, el("span", "pr-number", `#${pr.number}`));

  const meta = el("div", "pr-meta");
  meta.append(el("span", "repo-chip", pr.repository.nameWithOwner));

  if (pr.repository.isPrivate) {
    const privateTag = el("span", "tag");
    privateTag.append(icon("lock"), document.createTextNode("Private"));
    meta.append(privateTag);
  }

  const opened = el("span", "meta-time", `Opened ${formatDate(pr.createdAt)}`);
  opened.title = fullDate(pr.createdAt);
  meta.append(opened);

  main.append(titleRow, meta);

  const statusInfo = STATUS[status] ?? STATUS.open;
  const dateValue = pr[statusInfo.dateField];
  const side = el("div", "pr-side");
  side.append(el("span", "status-badge", statusInfo.label));

  const statusDate = el("span", "status-date", `${statusInfo.dateLabel} ${formatDate(dateValue)}`);
  statusDate.title = fullDate(dateValue);
  side.append(statusDate);

  card.append(statusIcon, main, side);
  return card;
}

function syncControls() {
  document.querySelectorAll("[data-filter]").forEach((tab) => {
    const active = tab.dataset.filter === state.filter;
    tab.classList.toggle("is-active", active);
    tab.setAttribute("aria-pressed", String(active));
  });

  document.getElementById("search-input").value = state.query;
  document.getElementById("repo-filter").value = state.repo;
  document.getElementById("sort-select").value = state.sort;

  const dirty = Object.keys(DEFAULT_STATE).some((key) => {
    if (key === "query") {
      return state.query.trim() !== DEFAULT_STATE.query;
    }
    return state[key] !== DEFAULT_STATE[key];
  });
  document.getElementById("clear-filters").hidden = !dirty;
}

function render() {
  syncControls();

  const scoped = PRS.filter(matchesFilter);
  const visible = scoped
    .filter(matchesRepo)
    .filter(matchesQuery)
    .sort(SORTERS[state.sort] || SORTERS.waiting);

  const forms = STATUS_PHRASE[state.filter] || STATUS_PHRASE.all;
  const scopedNoun = pluralize(scoped.length, forms);
  const resultCount = document.getElementById("result-count");
  if (visible.length === scoped.length) {
    resultCount.textContent = `${scoped.length} ${scopedNoun}`;
  } else {
    resultCount.textContent = `${visible.length} of ${scoped.length} ${scopedNoun}`;
  }

  const list = document.getElementById("pr-list");
  const empty = document.getElementById("empty-state");
  const fragment = document.createDocumentFragment();

  visible.forEach((pr) => fragment.append(buildCard(pr)));
  list.replaceChildren(fragment);
  empty.hidden = visible.length > 0;
  list.hidden = visible.length === 0;
}

function resetFilters() {
  Object.assign(state, DEFAULT_STATE);
  render();
}

function setupEvents() {
  document.querySelectorAll("[data-filter]").forEach((tab) => {
    tab.addEventListener("click", () => {
      state.filter = tab.dataset.filter;
      render();
    });
  });

  document.getElementById("search-input").addEventListener("input", (event) => {
    state.query = event.target.value;
    render();
  });

  document.getElementById("repo-filter").addEventListener("change", (event) => {
    state.repo = event.target.value;
    render();
  });

  document.getElementById("sort-select").addEventListener("change", (event) => {
    state.sort = event.target.value;
    render();
  });

  document.getElementById("clear-filters").addEventListener("click", resetFilters);
  document.getElementById("empty-reset").addEventListener("click", resetFilters);

  document.addEventListener("keydown", (event) => {
    const target = event.target;
    const typing = target !== null
      && "tagName" in target
      && (target.tagName === "INPUT" || target.tagName === "SELECT" || target.tagName === "TEXTAREA" || target.isContentEditable === true);
    const search = document.getElementById("search-input");

    if (event.key === "/" && !typing && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      search.focus();
      search.select();
    } else if (event.key === "Escape" && document.activeElement === search) {
      if (search.value) {
        search.value = "";
        state.query = "";
        render();
      } else {
        search.blur();
      }
    }
  });
}

function init() {
  setupStaticChrome();
  setupSummary();
  setupRepoFilter();
  setupEvents();
  render();
}

init();
