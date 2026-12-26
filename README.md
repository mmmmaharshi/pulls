# Pullboard

This site shows pull requests by `@mmmmaharshi`. It hides pull requests in `@mmmmaharshi`'s own repositories.

## Run locally

1. Install packages with `bun install`.
2. Start the server with `bun run dev`.
3. Open <http://localhost:3000>.

The local server gets your GitHub token from `gh auth token`. Sign in to the GitHub CLI first with `gh auth login`.

## How data refreshes

The browser does not poll GitHub. The server updates `data.js` in the background.

- Local server: refreshes every hour in memory and serves the latest `data.js`.
- Cloudflare: a Cron Trigger refreshes every hour into Workers KV. The Worker serves `/data.js` from KV.
- If live data is missing, the Worker and local server use the saved `data.js` copy.

To update the saved copy by hand, run `bun run refresh`. To hide private repositories everywhere, set `PUBLIC_ONLY=true`:

- Saved copy: `PUBLIC_ONLY=true bun run refresh`
- Local server: `PUBLIC_ONLY=true bun run dev`
- Cloudflare: set `PUBLIC_ONLY` to `"true"` in `wrangler.jsonc`

## Check

Run `bun run test`, `bun run check`, and `bun run lint` to verify changes. Lint uses `@cloudflare/oxlint-config` through `oxlint.config.ts`.

## Build

Run `bun run build`. Bun copies the site files and `data.js` to `dist/`.

## Deploy to Cloudflare

The KV namespace binding is already set in `wrangler.jsonc`.

1. Sign in with `bunx wrangler login`.
2. Add a GitHub token with `bunx wrangler secret put GITHUB_TOKEN`.
3. Run `bun run deploy`.

For a different Cloudflare account, create a KV namespace with `bunx wrangler kv namespace create PULLBOARD_DATA` and replace the id in `wrangler.jsonc`.

Pushes to `main` also deploy through Cloudflare Workers Builds. The build runs `bun run build`, then `bunx wrangler deploy`.

Live site: <https://pullboard.pmanoharmaharshi.workers.dev>

The page works without the token, but refresh jobs need it. Run `bun run preview` to test Cloudflare locally, or `bun run deploy:dry-run` to check the build without uploading.

## Files

- `index.html`, `styles.css`, `app.js` — page
- `data.js`, `refresh.ts`, `shared.ts`, `github.ts` — saved data and GitHub fetch
- `server.ts`, `worker.ts`, `local-token.ts`, `static-files.ts` — local server and Cloudflare worker
- `build.ts`, `wrangler.jsonc`, `robots.txt`, `sitemap.xml`, `_headers` — build and Cloudflare config
- `tsconfig.json`, `oxlint.config.ts` — type check and lint config
- `test/`, `fonts/` — Bun tests and Geist Mono
