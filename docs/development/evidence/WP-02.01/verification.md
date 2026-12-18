# WP-02.01 Verification — 18 Dec 2026

Local source copy, fresh node_modules from pinned lockfile. Commands executed in a separate clean copy of the proposed repo.

| Check | Actual command | Result |
|---|---|---|
| Registry resolution | pnpm install | PASS final, strict minimum release age; no exclusion |
| Reproducibility | pnpm install --frozen-lockfile --reporter=append-only | PASS, exit 0 |
| Lint | pnpm lint | PASS final exit 0, max warnings 0 |
| TypeScript | pnpm typecheck | PASS final exit 0, route types and tsc |
| Unit | pnpm test:unit | PASS final 3 tests / 1 file |
| Build | NEXT_TELEMETRY_DISABLED=1 ROUTE_PROVIDER=mock pnpm build | PASS final exit 0, static / and /_not-found |
| HTTP smoke | local next start on 127.0.0.1:4311 + Python urllib | PASS HTTP 200, lang=id and mock status |
| Browser E2E | PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium pnpm test:e2e | BLOCKED; 2 tests could not launch browser; wrapper binary /usr/lib/chromium/chromium absent |
| Browser install | pnpm exec playwright install chromium --only-shell | BLOCKED CDN unavailable |
| GitHub Actions | not triggered | NOT RUN pending quota/owner approval |
| Baseline import | Python byte comparisons + SHA-256 manifest | PASS 18 files |

Initial resolution selected a too-recent Playwright; strict guard rejected it, replaced by 1.65.1 and resolved clean lockfile. Initial lint anonymous export corrected. Initial build incomplete during Vitest config rename; reruns passed after changes were complete. Browser unavailable, not passing assertions. No production, cloud, account, maps, worker, database or API calls; those tests belong to later work. No dependency audit performed. ESLint 9 deprecated, peer compatibility documented in ADR. No commit or push; repository private and empty before and after remote read verification.
