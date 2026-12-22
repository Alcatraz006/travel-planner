# WP-08.03 — Account deletion and revocation (mock)
Scope: FR-13/21, IA-17, DB-18, API-23/24. Owner accepted WP-08.02 and approved ADR-018 mock retention, erase, backup, and reauth decisions.
 
## Implementation and test plan
- Add migration 016 after 015: server-side session digest/reauth; first committed fence and share revoke, second atomic cleanup, retry token digest, tombstone/sweep, restrictive pending-account RLS. Trip deletion also fences and closes reservations.
- Account page with fixture login, reauth, confirmation, retry after reload and completion; production shell remains disabled.
- Independent-connections database/HTTP integration: logout/replay, expiry, reauth session binding, CSRF, confirmation, concurrent patch, stale worker, share revocation, actual cleanup rollback and retry, other-account/guest isolation, global aggregate accounting, explicit sweep, expiry and no resurrection.
- Playwright mock browser scenario and production fail-closed endpoints; existing tests remain.
- Local checks and GitHub Actions outcomes to be appended after execution. No production auth, public sharing endpoint (WP-08.05), external backups, live APIs or deployment. Browser cache cannot retract data already rendered; access is denied server-side; focus verification clears revoked session UI.

Local verification: lint, typecheck, OpenAPI (24 operations, 52 schemas, 6 examples), 212 unit tests (30 files), production build passed. PostgreSQL and Playwright executables are not installed locally; dedicated GitHub checks pending.

## Actual database and HTTP evidence
- Implementation commit: 78187dc26a25507e3c460da67ff2e806b2162c11 (verified 19 paths against remote blobs and fast-forwarded main).
- [Database #18](https://github.com/Alcatraz006/travel-planner/actions/runs/51079672912), SUCCESS: API-23 logout replay, explicit confirmation, session-bound proof, expiry and CSRF; DB-18/API-24 independent concurrent mutation, stale worker rejection, share revoke, forced actual rollback with access still blocked, safe retry/idempotent cleanup, unrelated account and guest isolation, conservative quota and no resurrection; explicit recovery and completed 24h tombstone expiry. Prior DB security/catalog/generation/revision regression passed.
- Local production HTTP: DELETE account, POST fixture reauth, GET erase status each returned 503. No production cookie created.
- Duplicate Database #19 cancelled while queued; no need to rerun it. Foundation #27 running; included usage reviewed before dispatch: $0 billable, $0.97/$12 included compute, Actions budget $0 with usage blocked.

## Final regression
- [Foundation #27](https://github.com/Alcatraz006/travel-planner/actions/runs/51079962749), SUCCESS for the identical implementation commit: OpenAPI, lint/typecheck, 212 unit tests in 30 files, build, development HTTP and production fail-closed smoke, 27/27 production E2E and 72/72 discovery/mock E2E (including WP-08.03 verification/confirm/pending retry on desktop, tablet and mobile). Total automated unit/browser tests: 311; database scenarios reported separately.
- GitHub billing after verification: billable $0; $1.06/$12 included compute; 0/0.5 GB included storage. Existing zero overage budget verified before dispatch. No billing activation, paid service, deployment or live API.
- Status: verified for mock scope; owner review pending. No production readiness claim. Existing pre-WP-08.03 session cookies must log in again because they lack a registered digest. Mock OTP code is public by design, proof is one-use; the local recovery sweep is manual, not a background service. Future WP-08.05 public share handling must enforce revocation and expiry. Pending markers retained until recovery succeeds; device-local guest drafts require separate deletion.
