# WP-10.01 — Mock staging readiness verification

Owner accepted WP-09.04 and mock Phase 09 closure; 33/36 accepted (91.7%). See [runbook](release-runbook.md) for approved scope, exact rehearsal steps, failure criteria and blocked promotion ledger.

| Gate | Evidence/status |
|---|---|
| Offline mock config & no promotion | 15 policy unit cases including unsafe alternatives; pass |
| Regression | 248 unit cases across 36 files; lint/typecheck pass |
| Separate DB/key, HTTPS | PASS — independent socket clusters, distinct CSRF keys, trusted loopback TLS, cross-cluster denial (#6) |
| Compatible migration and rollback | PASS — 29 prior tables preserved, 31 final; wrong target, injected failure and time-window CHECKs denied; logical restore 1,320 ms; reapply (#6) |
| Kill switch; production fail closed | PASS — 10 API operations, share and worker blocked; re-enable/cancel; production-mode guard (#6) |
| Data rights/product | prior mock scope accepted, local catalog only; live rights approval remains blocked |
| Cost | PASS — Actions billable USD 0; gross USD 1.48 offset by USD 1.48 included discounts; zero overage budget active |
| Production staging | NO-GO: no live hosting, credentials, migrations, deployment, beta or billing |

Local PostgreSQL tools unavailable in this environment; manual CI executed successfully on run #6. No code/application schema modifications, only rehearsal/test config/docs. Existing physical production artifact fixture exclusion and real hosted separation/TLS not verified, no production readiness claim. Actual manual AT, advisory review, production rights/security/cost/release gates remain open. WP-10.02 not begun.

First workflow [Mock release rehearsal #1](https://github.com/Alcatraz006/travel-planner/actions/runs/51192993805) on cddc88421ca7dfe2bb054b485755e6656c469107: frozen install, 15 plan tests, production build/26-asset marker audit, initial migration/forward checks passed, but combined raw schema-dump/row equality assertion after restore failed. No completion claim. Corrected comparison to normalize by logical DDL object blocks (not dependency traversal order), separately compare table inventory, ownership and effective grants, with targeted mismatch diagnostics. Rerun pending. Local initial build caught duplicate ROUTE_PROVIDER property in test harness; fixed and rerun build, OpenAPI 24/52/6 and production fail-closed smoke passed.
Second workflow [#2](https://github.com/Alcatraz006/travel-planner/actions/runs/51193407436) failed before migration on ambiguous PostgreSQL concatenation of default ACL object type (`text || "char"`). Explicit text cast added to the test query only; no security policy or app change. Third verification pending.
Third workflow [#3](https://github.com/Alcatraz006/travel-planner/actions/runs/51193786273) passed row equality after restore; DDL comparison still differed on the serialized table blocks for `public.itinerary_days` and `public.trip_preferences` (both contain cross-column CHECK definitions). Added semantic table/catalog comparison of ordered columns, type/default/nullability/options, all named constraint definitions/validation/deferrability, and RLS; all other DDL object blocks and independent effective ACL checks remain mandatory. No application/migration change; no claim that the difference was harmless before verification. Fourth run pending.
Fourth workflow [#4](https://github.com/Alcatraz006/travel-planner/actions/runs/51194174713) still failed exact catalog table-metadata comparison after matching row inventory and other DDL blocks. Treat as an unresolved compatibility finding, not a pass. Added synthetic metadata field diagnostics; runtime tests may proceed on a fresh independently initialized cluster if rollback fails, but overall workflow still exits nonzero. No application/production change.

Fifth workflow [#5](https://github.com/Alcatraz006/travel-planner/actions/runs/51194530614) matched restored row inventory; metadata differences pinpointed internal per-attribute `pg_attver` and left-associated vs flat AND deparsing for exactly two time-window CHECKs. Independently passed trusted loopback HTTPS, separate DB/CSRF keys and foreign session/job denial, kill switch (10 API operations + share/worker), re-enable/cancel and local production-mode deny guard. Overall failure retained. Revised comparison allows only the internal attribute version and the two exact equivalent CHECK serializations; all other metadata/DDL/data/ACL checks remain and invalid time-window inserts must fail the named constraints before and after restore/upgrade. Sixth verification pending.

## Final evidence — 23 December 2026 WIB

[Mock release rehearsal #6](https://github.com/Alcatraz006/travel-planner/actions/runs/51197633733/job/158132353313), implementation `e101a76857458697f97cdb62967717ddcd984a98`, result **SUCCESS**. All job steps passed: frozen install, 15/15 plan unit tests, production build, bundle marker audit (26 assets / 982,479 bytes, zero matches), disposable PostgreSQL and runtime rehearsal. Local 248/248 unit tests (includes 15 plan tests, not additive), lint, typecheck and OpenAPI 24/52/6 verified earlier in this WP; subsequent changes were test harness/docs only.

- Compatible migration 015→017: preserved all 29 pre-existing tables' row counts/digests, 31 final tables, owner-scoped reads and share ACL validated. Wrong database and injected transactional failure rejected.
- Quiesced rollback: 1,320 ms vs 600,000 ms threshold; zero observed row loss relative to the snapshot. Verified logical DDL/catalog, ownership and effective ACL equality, exact row digest inventory; only the narrowly defined serialization/internal version distinctions above normalized. Time-window invalid inserts rejected at named CHECKs before and after rollback/upgrade/reapply. Reapply passed.
- Independent synthetic socket clusters and in-memory keys: foreign session/job and mismatched CSRF denied; HTTPS loopback explicitly trusted.
- Kill switch: 10 API operations, share and worker fail closed, re-enabling preserves queued state then explicit cancel succeeds. Local production-mode guard independently denies same operations even with mock flags and disposable DB socket.
- GitHub billing view after run: USD 0 billable, USD 1.48/12 included compute, 0/0.5 GB storage; budget USD 0/0 with overage usage blocked verified before dispatch. No billing settings changed; no paid service, live API, live hosting or deployment.

Mock WP-10.01 ready for owner review, not automatically accepted. 33/36 accepted (91.7%); 34/36 (94.4%) after owner approval. Phase 10 remains open. Production/staging NO-GO (physical fixture exclusion, rights, real hosting/TLS/auth/worker, manual accessibility, advisory and other release gates outstanding). No actual migration or production data used. WP-10.02 not started; only mock protocol/prototype simulation eligible without separate participant consent and rollout approval.
