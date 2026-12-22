# WP-08.03 — Account deletion and revocation (mock)
Scope: FR-13/21, IA-17, DB-18, API-23/24. Owner accepted WP-08.02 and approved ADR-018 mock retention, erase, backup, and reauth decisions.
 
## Implementation and test plan
- Add migration 016 after 015: server-side session digest/reauth; first committed fence and share revoke, second atomic cleanup, retry token digest, tombstone/sweep, restrictive pending-account RLS. Trip deletion also fences and closes reservations.
- Account page with fixture login, reauth, confirmation, retry after reload and completion; production shell remains disabled.
- Independent-connections database/HTTP integration: logout/replay, expiry, reauth session binding, CSRF, confirmation, concurrent patch, stale worker, share revocation, actual cleanup rollback and retry, other-account/guest isolation, global aggregate accounting, explicit sweep, expiry and no resurrection.
- Playwright mock browser scenario and production fail-closed endpoints; existing tests remain.
- Local checks and GitHub Actions outcomes to be appended after execution. No production auth, public sharing endpoint (WP-08.05), external backups, live APIs or deployment. Browser cache cannot retract data already rendered; access is denied server-side; focus verification clears revoked session UI.

Local verification: lint, typecheck, OpenAPI (24 operations, 52 schemas, 6 examples), 212 unit tests (30 files), production build passed. PostgreSQL and Playwright executables are not installed locally; dedicated GitHub checks pending.
