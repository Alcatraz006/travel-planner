# WP-02.05 — identity and API contract evidence

Date: 21 Dec 2026. Base remote c9193b652269c7cc4bebcea907a00a8e2b5ba1ee. Owner explicitly approved WP-02.04 result, WP-02.05 implementation, test, commit & push; no paid services or deployment. Owner selected Email OTP (passwordless), guest TTL 24h temporary test default.

## Scope and boundaries
- ADR-002: guest scope, HMAC CSRF, exact origin, auth bearer precedence/verified subject interface, fixed TTL, no auto import, local abuse guard, future provider and delivery approvals.
- Local guest session POST /api/v1/guest-sessions matches 201/200 DTO/cookie, no-store and generic error envelope; no raw token JSON, no persistent guest store, no real email, account JWT issuance or production credential. API disabled outside explicitly enabled local development.
- /auth and /account render local OTP demonstration (synthetic data, no verified account or API credential) and guest bootstrap. Logout changes demo state only: no storage traversal/import; actual SDK logout remains later gate.
- OpenAPI baseline unchanged. Tool checks 24 operations, 52 schema definitions, six embedded examples; generated typed DTOs and operation map. Explicit supported subset, not full 3.1 linter. Package install attempt offline blocked by supply-chain metadata; retained existing lockfile and pinned transitives, no policy bypass.
- API-04 and API-26 unit and contract tests authored, plus production shell fail-closed e2e. First HTTP smoke caught framework-normalized empty POST as non-null body; revised handling checks origin before payload, reads at most first chunk, rejects unexpected non-empty content. Retry required.

## Limitations/release gate
No real SDK or email delivery configured, production guest persistence/roles, distributed rate limiting, production retention, full OpenAPI 3.1 toolchain and all future endpoint semantic validation not certified. Target auth provider and free delivery must be approved/verified before pilot; no actual provider operation. Local test mode resets on process restart. No deployment, paid account, Supabase project, billing configuration changes or secrets.

## Local verification
- `pnpm api:check`: PASS — 24 operations, 52 schemas, six embedded examples; deterministic generated DTO file.
- `pnpm lint`: PASS, zero warnings.
- `pnpm typecheck`: PASS.
- `pnpm test:unit`: PASS 23/23 (four files; 6 existing + 17 identity/contract tests).
- Local dev smoke `AUTH_MODE=local-mock APP_BASE_URL=http://127.0.0.1:4315` with `node scripts/guest-smoke.mjs`: PASS /auth 200, cross-origin 403, bootstrap 201, recovery 200, same expiry/token, scope, secure cookie flags, no-store and raw token absent. Initial empty POST issue corrected; retry passed.
- GitHub account checked before manual CI: billable spend $0; compute $0.05/$12 included, storage 0/0.5 GB included; account Actions budget $0 with Usage blocked. No setting changed.
- `pnpm build`: PASS (all pages, dynamic /api/v1/guest-sessions).
- Production build local HTTP smoke: /account and /auth 200; guest bootstrap 503 even when AUTH_MODE=local-mock, no cookie and no-store. PASS.
- Local Playwright browser unavailable (system chromium wrapper references absent executable /usr/lib/chromium/chromium; no installed Playwright browser); browser E2E queued for manual free CI. No browser result claimed yet.

## CI verification — review ready
- Code commit: 91c747114a517aad7df87fbfba44ba80917e0822. Manual Foundation verification #4 succeeded: https://github.com/Alcatraz006/travel-planner/actions/runs/50743526095.
- Frozen lockfile install, OpenAPI current subset lint/generation/check (24 operations/52 schemas/6 examples), lint, typecheck, unit 23/23, production build, Chromium install, end-to-end 15/15 across existing desktop/tablet/mobile projects all passed. Added three production auth shell/disabled endpoint cases; mock local HTTP behavior checked separately with local smoke. Browser did not perform live email or actual account sign-in.
- WP-02.05 local/mock foundation is ready for owner review, not a production identity implementation. Full 3.1 independent linter and real SDK credentials/email delivery/account revocation/production guest persistence are not verified and remain disabled/deferred. Owner must accept this boundary before Phase 03. No paid provider, deployment, or billing change.
