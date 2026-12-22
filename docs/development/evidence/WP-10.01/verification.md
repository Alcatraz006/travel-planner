# WP-10.01 — Mock staging readiness verification

Owner accepted WP-09.04 and mock Phase 09 closure; 33/36 accepted (91.7%). See [runbook](release-runbook.md) for approved scope, exact rehearsal steps, failure criteria and blocked promotion ledger.

| Gate | Evidence/status |
|---|---|
| Offline mock config & no promotion | 15 policy unit cases including unsafe alternatives; pass |
| Regression | 248 unit cases across 36 files; lint/typecheck pass |
| Separate DB/key, HTTPS | actual disposable two-cluster/TLS rehearsal pending CI |
| Compatible migration and rollback | 015→017, legacy rows/RLS, wrong-target guard, injected failure, rollback/reapply pending CI |
| Kill switch; production fail closed | real HTTP/worker, disabled flags, deliberately enabled mock flags in local production mode pending CI |
| Data rights/product | prior mock scope accepted, local catalog only; live rights approval remains blocked |
| Cost | Rp0 required, free included Actions only with zero overage budget checked before dispatch |
| Production staging | NO-GO: no live hosting, credentials, migrations, deployment, beta or billing |

Local PostgreSQL tools unavailable in this environment; manual CI required. No code/application schema modifications, only rehearsal/test config/docs. Existing physical production artifact fixture exclusion and real hosted separation/TLS not verified, no production readiness claim. Actual manual AT, advisory review, production rights/security/cost/release gates remain open. WP-10.02 not begun.

First workflow [Mock release rehearsal #1](https://github.com/Alcatraz006/travel-planner/actions/runs/51192993805) on cddc88421ca7dfe2bb054b485755e6656c469107: frozen install, 15 plan tests, production build/26-asset marker audit, initial migration/forward checks passed, but combined raw schema-dump/row equality assertion after restore failed. No completion claim. Corrected comparison to normalize by logical DDL object blocks (not dependency traversal order), separately compare table inventory, ownership and effective grants, with targeted mismatch diagnostics. Rerun pending. Local initial build caught duplicate ROUTE_PROVIDER property in test harness; fixed and rerun build, OpenAPI 24/52/6 and production fail-closed smoke passed.
Second workflow [#2](https://github.com/Alcatraz006/travel-planner/actions/runs/51193407436) failed before migration on ambiguous PostgreSQL concatenation of default ACL object type (`text || "char"`). Explicit text cast added to the test query only; no security policy or app change. Third verification pending.
Third workflow [#3](https://github.com/Alcatraz006/travel-planner/actions/runs/51193786273) passed row equality after restore; DDL comparison still differed on the serialized table blocks for `public.itinerary_days` and `public.trip_preferences` (both contain cross-column CHECK definitions). Added semantic table/catalog comparison of ordered columns, type/default/nullability/options, all named constraint definitions/validation/deferrability, and RLS; all other DDL object blocks and independent effective ACL checks remain mandatory. No application/migration change; no claim that the difference was harmless before verification. Fourth run pending.
Fourth workflow [#4](https://github.com/Alcatraz006/travel-planner/actions/runs/51194174713) still failed exact catalog table-metadata comparison after matching row inventory and other DDL blocks. Treat as an unresolved compatibility finding, not a pass. Added synthetic metadata field diagnostics; runtime tests may proceed on a fresh independently initialized cluster if rollback fails, but overall workflow still exits nonzero. No application/production change.

Fifth workflow [#5](https://github.com/Alcatraz006/travel-planner/actions/runs/51194530614) matched restored row inventory; metadata differences pinpointed internal per-attribute `pg_attver` and left-associated vs flat AND deparsing for exactly two time-window CHECKs. Independently passed trusted loopback HTTPS, separate DB/CSRF keys and foreign session/job denial, kill switch (10 API operations + share/worker), re-enable/cancel and local production-mode deny guard. Overall failure retained. Revised comparison allows only the internal attribute version and the two exact equivalent CHECK serializations; all other metadata/DDL/data/ACL checks remain and invalid time-window inserts must fail the named constraints before and after restore/upgrade. Sixth verification pending.
