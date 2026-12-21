# WP-02.03 — Local migration draft evidence
Date: 21 Dec 2026. Source: WP-01.03 database design §§4–5, 7–8, 11–13 and WP-02.03 backlog. Base code commit 8f49614 verified green; WP-02.02 closeout docs local. No database service provisioned.

| Scope | Status |
|---|---|
| 001 private schema, required auth users/roles, default grants | Authored; unexecuted |
| 002 catalog, provenance, venue/region/schedule constraints | Authored; unexecuted |
| 003 trip/revision/day/candidate composite constraints and indexes | Authored; unexecuted |
| 17 tables RLS default-deny/revoke from PUBLIC, anon/authenticated | Authored; unexecuted |
| Synthetic fixture isolated by database name and explicit setting | Authored; unexecuted |
| DB-01–05 and role checks | Authored; unexecuted |
| bash -n tests/integration/db/run-local.sh | PASS |
| bash tests/integration/db/run-local.sh | BLOCKED (exit 2: missing initdb), no DB or SQL executed |

Decisions: timestamped migration names compatible with Supabase ordering. No client grants/policies in 001–003; later 006 adds eligible reads and controlled writes; no claim of complete RLS policy or publication/rights enforcement. The test runner targets a disposable PostgreSQL cluster with minimal auth schema and roles, not full Supabase Auth. Synthetic test seed is intentionally separate from migration directory and only works with designated DB/fixture setting; no live event schedules/coords/Place IDs. DB constraints do not implement acceptance transaction invariants (contiguous days, exact candidate outcome, locks, overlap, provenance/rights, time zone validity, immutable snapshots, CAS, ownership, or cleanup), all explicitly later requirements. Database execution (including migration syntax) and full Supabase integration remain required. No package dependency or CI change; no paid services, production access or deployment.

Static inventory: 3 migration files, 17 distinct CREATE TABLE declarations, explicit RLS table-name lists and BEGIN/COMMIT boundaries checked; this does not parse or execute SQL.

Owner approved publication and isolated PostgreSQL manual CI at zero cost on 21 Dec 2026.

## CI #1 — 21 Dec 2026
- Commit 8baf11e729a02d6a7e0222b110b91055820829b1; [Database verification #1](https://github.com/Alcatraz006/travel-planner/actions/runs/50739980709), success in 16 seconds.
- PostgreSQL 18.7, isolated cluster; migrations 001–003 committed. Seed rejected without flag (expected ERROR verified), then opt-in seed committed.
- DB-01 through DB-05 passed; 17 tables default-deny. Test transaction rolled back. No cloud database or deployment.
- Preflight billing: $0.03 / $12 included compute, 0 / 0.5 GB storage; billable $0; overage budget $0 usage blocked. No billing changes.
- Full Supabase integration and catalog rights/policy checks remain later WPs. Checkout action Node20 deprecation warning noted; no test failure.
