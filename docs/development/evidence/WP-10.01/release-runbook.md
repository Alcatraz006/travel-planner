# WP-10.01 — Release/rollback runbook (mock rehearsal only)
23 December 2026 WIB · owner accepted WP-09.04 and closed Phase 09 in mock scope. No production/staging action authorized.

## Configuration and separation
The allowlisted `config/release.mock.json` is an offline rehearsal plan, not a hosting manifest. It contains slots, no credentials. `tests/integration/db/release-plan.ts` rejects unknown fields, non-loopback/non-HTTPS origins, shared slots, non-mock providers, positive spend and any promotion authorization. The runner creates two distinct private Unix-socket clusters with separate synthetic data and randomly generated in-memory CSRF secrets. Local mock HTTPS uses a one-day self-signed certificate and explicit trust of that certificate, not disabled certificate verification. The fixed loopback upstream and proxy are test tools only; not a deployable proxy.

| Setting | Mock source/candidate | Production-like offline block |
|---|---|---|
| APP_BASE_URL | HTTPS loopback only | Same test origin, not an external URL |
| DB | A/B separate temporary owner-only Unix sockets; TCP disabled | Real database and credentials unavailable/not authorized |
| GENERATION_CSRF_KEY | Unique random 32-byte fixture keys | No production credential provisioned |
| AUTH_MODE | local-mock | disabled |
| GENERATION_MODE | local-fixture | disabled |
| CATALOG_MODE | local-review | disabled |
| PWA_MODE | local-mock | disabled |
| ROUTE_PROVIDER | mock | mock (no live calls) |
| Provider credentials | none; synthetic build canaries only | none |
| Spend | Rp0, no billable overage | Rp0, blocked |

Production mode must refuse the fixture API/worker even if flags and a valid disposable DB socket are supplied. Existing build may still contain demo/fixture assets or code; runtime gating and synthetic marker audit do **not** establish physical exclusion from a shipping artifact. Production packaging exclusion, host/TLS/HSTS/proxy policy, independent hosted DB and keys, production auth/worker, real certificate and release configuration require separate approval and actual verification. No deployment command or secret setup is supplied.

## Mock release checklist
1. Check private repository main matches reviewed commit, owner approval of mock scope, dependencies frozen, no unexpected change to API/product/data rights, zero spend budget and included Actions allowance.
2. Check Phase 09 evidence (79 mapped mock scenarios; performance/restore and quota results). Local review catalog only; mock fixture engine and source rights are not real publication authorization.
3. Validate plan and negative variants; lint, types, unit, production build and client marker audit.
4. Create disposable cluster A; initialize through migration 015 in the same order as previous DB verification (013/014 applied before 011/012 as proven baseline). Load synthetic legacy owner trips/revisions and guest/job data. Stop all app/worker writes. Check database name, socket, role and pre-upgrade row/schema digests; pg_dump custom snapshot in owner-only temporary directory.
5. Exercise wrong target guard and failed SQL transaction; assert no residual schema/data. Apply 016 and 017 (additive tables, revised authorization, share functions). Verify prior rows unchanged, added tables, RLS isolation and scoped share read. Do not replay any migration on the already-upgraded schema.
6. Simulate failed pre-promotion gate while writes are still stopped. Rename disposable database, create empty test database with the required original name and restore snapshot, verify logical schema (DDL object blocks, column metadata, named constraints, ownership/effective ACLs), exact row digests and previous owner-scoped reads. Only internal pg_attver IDs and two explicitly enumerated equivalent CHECK serializations are normalized; invalid time-window inserts must fail the named CHECKs. RTO threshold 10 minutes; RPO 0 relative to quiesced snapshot only. Reapply forward migrations once and repeat compatibility checks.
7. Start separate cluster B at final schema; confirm A cookie/job inaccessible from B and mismatched CSRF denied. Use trusted loopback TLS to exercise real HTTP. Disable mock flags, restart API, stop/refuse worker; ensure generation, discovery, auth, trip, point, route and share access fail closed. Re-enable only in A; queued job remains unchanged, then explicitly cancel. Run local production build with deliberately enabled mock flags, verify blocked endpoints/worker. Destroy both isolated clusters, temp snapshots and TLS keys.
8. Gather aggregate evidence (no token, key, dump, private payload or artifact upload), compare files and push only reviewed code/docs; no auto-deploy or promotion.

## Promotion decision and rollback
**Current promotion decision = NO-GO for staging, beta or production.** Proceed only with mock rehearsal. For future authorized staging: separate instance/least-privilege roles and fresh key IDs, trusted HTTPS, approved hosting and budget, tested migration ordering/downtime, no fixtures in shipping artifact, approved catalog publication rights, actual auth/mail and routes, manual accessibility, dependency advisory review, observability/redaction/kill switch, real backup policy and restoration. Obtain separate owner approval for staging provisioning, migration, beta communication and production release, not bundled.

Abort mock or future authorized promotion on unauthorized credentials/remote targets, missed integrity/security guard, unapproved rights or cost, critical/high defect, quota overage, latency or recovery failure. Stop admissions and workers first, preserve evidence without secrets, do not retry blindly. Release rollback in this WP is a **quiesced pre-promotion** restore only; no post-snapshot user writes. In a real incident, never blindly restore an earlier backup over an active database or resurrect erased accounts/revoked links. Escalate to owner, assess schema/data compatibility and recovery point, fence traffic and reconcile deletion/revocation before any separately approved restore or roll-forward. WP-09.04 post-deletion restore evidence remains separately valid for its mock snapshot. No production down migration generated.

## Approval ledger
- WP-09.04 accepted, Phase 09 mock closed: owner explicit.
- WP-10.01 mock testing, documentation, commit/push: owner explicit.
- Real data/credentials, paid services/billing, external hosting, API live, actual migration/promotion/deployment: not authorized.
- WP-10.02 human participant consent, beta rollout or closed beta: not started, separate approval required.

## Rehearsal result
[Run #6](https://github.com/Alcatraz006/travel-planner/actions/runs/51197633733) passed all mock gates, including rollback 1,320 ms and reapply. See [verification](verification.md) for failed attempts, correction details, evidence and cost. This does not change the production/staging NO-GO decision.
