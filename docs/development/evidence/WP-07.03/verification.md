# WP-07.03 verification
22 Dec 2026 · Base 3269aaa32547e7c82781768e81bbc01d09b102ea · Owner accepted WP-07.02; 21/36 approved (58.3%).
Owner permitted mock-only implementation, testing, docs and push; no paid service, billing activation, live API, key provisioning or deployment. Live gate blocked.

| Acceptance | Evidence |
|---|---|
| Only fixed allowlist/masks, directed edges, missing/failure typed | Server provider contracts, fixture-only authorization and strict matrix normalization; official mask reference in ADR-013. Google adapter always blocked. |
| Reserve verify budget, at most one transient retry | Existing WP-07.02 atomic reserve and settlement, SHA-256 binding in migration 012, exact ordered ID payload, same-size different digest denied; 429 no retry; outage/uncertain deny. |
| Policy-safe persistence, no raw response | Private digest only; no response persistence or actual coordinates, no public API/UI change. Static fixture graph unchanged. |
| Actual live only approval | No live call/transport or credentials, zero live allowance, no deployment. |
 
- Unit tests exercise approved point, ordered direction, digest changes, injection/rights rejection, diagonal unit accounting, unknown/unreachable/malformed and timeout/429/outage; real DB tests for bound retry, no duplicate, role grants and actual mock adapter.
- PostgreSQL local preflight missing initdb (exit 2); tests authored in existing disposable runner. Shell syntax passed. Existing free manual database workflow needed for actual execution.
- Future work WP-07.04 route verification/repair/preview; separate authorization for actual provider rights, quota, host and credentials. No live smoke or route ETA claim. ADR-013 documents limits and decisions.
- GitHub Free account checked before manual DB workflow: billable $0 after $0.65 included discount, compute $0.65/$12 included, storage 0/0.5 GB, account Actions $0/$0 Usage blocked. No setting changed.
- Local OpenAPI subset 24 operations, 52 schemas, 6 examples; lint, typecheck, 191/191 unit across 26 files; production build all PASS. Initial lint flagged unused mock parameter; typecheck exposed union narrowing; corrected typed mock and explicit discriminant projection before final passing run. No UI/API/solver modifications; no new Foundation browser CI dispatch planned.
