# WP-02.04 — local partial security foundation
Date: 21 Dec 2026. Base commit 8baf11e729a02d6a7e0222b110b91055820829b1; WP-02.03 passed isolated PostgreSQL CI. Initial draft superseded by authorized implementation for isolated CI; verification still pending. Source DB design §6, §8–9, §12–13; backlog WP-02.04.

## Implemented draft
- 004 guest sessions + generation jobs, scope XOR, composite owner/trip/revision references, idempotency and lifecycle constraints/indexes.
- 005 quota buckets/reservations/allocations, operation keys, share hashes and fixed revision references. Seven additional tables: 24 total.
- 006 default deny on private tables, owner conditional reads, column-restricted revision projection, NOLOGIN API/worker roles with narrow function execution only, guest scoped status, deterministic SKIP LOCKED claim, fenced failure-only termination, immutable-historical update guards.
- Internal three-bucket reserve primitive locks in UUID order, checks scope/metric/window, lease/fence/time and capacity, writes reservation/allocations and debits atomically; intentionally NOT granted to worker/API pending actor-key binding and settlement design.
- 007: local-only security fixtures/assertions in tests/integration/db, optional flag TRAVEL_PLANNER_TEST_SECURITY=1. No production fixture migrations, no new cloud resources.

## Checks
- bash -n tests/integration/db/run-local.sh: PASS.
- TRAVEL_PLANNER_TEST_SECURITY=1 bash tests/integration/db/run-local.sh: BLOCKED exit 2, initdb missing. No DB execution of 004–006/security tests. SQL syntax/behavior not certified.
- Test draft covers portions of DB-09/10 (A/B read scope, writes and snapshot deny), DB-11 (guest cross-read), DB-23 (private direct deny), sequential competing claim/stale fence, and all-or-none quota reserve/reject. Actual concurrent sessions/races, cancellation, full child chain, guest cancel, revoked/expired scopes, settlement/recovery, all catalog-safe projections and share projection/revoke remain incomplete.

## Explicitly open
- Rights and field provenance decisions needed before published catalog view/grant; stays denied, including public assets. Owner metadata projection is intentionally narrow. Full Supabase/JWT and authorization chain not tested by stub.
- Success/partial finalization and accepted revision insertion/deletion orchestration, lease renewal/reaper/requeue, scoped cancel, guest binding, atomic dispatch/settle/release/uncertain reconciliation, API operation replay and share lookup/revoke are not complete. Worker role has no direct table grants and no billable provider dispatch; role memberships not assigned.
- Reserve requires server-derived opaque actor key; binding and approved SKU/budget configuration are not implemented. No paid API call, deployment or live credentials. Internal SQL function draft is not an authorized spending mechanism.
- Next: review remaining design and extend tests, publish only with permission and run isolated CI under $0 budget. Do not mark WP-02.04 done or advance to WP-02.05.


## Continued implementation — 21 Dec 2026
- Added guarded guest cancel, worker renewal and bounded reaper (fences invalidated on reclaim, retry/cancel/deadline decisions); no success/partial write yet.
- Added internal dispatch CAS marker and reconciliation primitives, including conservative uncertainty and atomic settlement across buckets. No provider invocation and no API/worker grant; external dispatch remains disabled. Actor-key binding, approved quota configuration and provider billing reconciliation remain future work.
- Added true two-connection race suite (claim, stale fence after requeue, concurrent quota admission) using only standard Python and psql. Extended scoped cancellation, revocation, renewal, uncertainty and overage settlement SQL assertions.
- Local bash syntax and Python compile passed; actual SQL still blocked by missing initdb. Manual database workflow now enables WP-02.04 security checks along with 001–003 regression; no automatic workflow trigger.
- Await isolated CI before acceptance. Rights-aware catalog/share projection, validated success/partial proposals, account mutation, production auth integration and production cleanup remain fail closed or unimplemented; do not treat this as a deployable authorization layer.

- First manual CI #2 at 29620ff: PostgreSQL 18.7 executed migrations 001–006, prior DB-01–05, A/B ownership, guest scope, worker claim/renew/fail and internal reserve/settle assertions. Failed at combined reaper assertion (security.sql line 84); race suite not reached. Split reaper invocation and read assertion into separate statements to avoid same-statement snapshot ambiguity and improve diagnostics; rerun required.
- Before CI #2: GitHub Free, compute $0.04/$12 included, storage 0/0.5 GB included, billable $0 and Actions $0 budget Usage blocked. No billing setting changed.
