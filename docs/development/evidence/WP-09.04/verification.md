# WP-09.04 — Mock performance, quota and disaster recovery
Owner approved WP-09.03 (32/36 accepted, 88.9%) and the following mock-only profile. Phase 09 remains open.
 
| Gate | Approved threshold |
| --- | --- |
| Warm sequential search baseline | 30 requests, concurrency 1, p95 ≤ 3 s |
| Search load | 100 requests, maximum 5 in flight, p95 ≤ 3 s |
| Generation | 10 jobs, alternating five manual/five auto, maximum 2, p95 ≤ 30 s including admission, queue, worker and polling |
| Technical success | ≥95%; integrity 100% |
| Synthetic quota | alert at ≥80%, block further admission at 100%; actual spend Rp0 |
| Recovery | RPO 0 for quiesced logical snapshot only; RTO ≤10 minutes including restored data and access verification |

Manual-only workflow `performance.yml` has read-only repository permission; no automatic dispatch, deployment, hosted DB, live provider, activation of billing or external backup. Dispatch only after verifying included GitHub Actions allowance and blocked overage. Actual quota counters observed at 193/256 (normal), 205/256 (warning) and 256/256 (blocked), with an independent request rejected at full capacity; warning is a test/report signal, not production alerting. This uses the existing real local ledger against synthetic jobs, not paid matrix calls.

Harness measures full HTTP responses using monotonic clock and nearest-rank p95; warm discovery excluded. The generation benchmark includes guest bootstrap and independent fixture workers. Both technical and integrity assertions are required; the implementation is more conservative than the allowed 95% technical success (any failure fails the drill). Search runs use reviewed Bali catalog local mode, generation uses synthetic fixture exclusively. Results cannot be extrapolated to production load. No user content or external backup; dump is inside owner-only temporary directory removed by EXIT trap. Source DB renamed in same disposable socket-only cluster; restore into newly created empty database with original fixture-only name. Same-cluster logical disaster drill, not regional/host disaster recovery. Compare row counts and stable row hashes for all application/auth tables, then retest surviving accepted trip, active/revoked share, erased account and its share, and deletion tombstone via restored application. DB-22 pending execution.

Local lint, typecheck, 233 unit tests across 35 files (including two metrics tests), shell syntax and Python compilation passed. PostgreSQL tooling absent in current local environment. End-to-end benchmark, quota and recovery results pending manual CI. No acceptance or Phase 09 closure before verified evidence and owner review.

## First run
[Mock performance and recovery #1](https://github.com/Alcatraz006/travel-planner/actions/runs/51187795956) at 5f7ac58572e367f4ea296ffc566153795dff902b: 30/30 sequential p95 14 ms; 100/100 at concurrency 5 p95 41 ms; 10/10 generation at concurrency 2 p95 4,799 ms. Quiesced DB restore compared 31 tables, zero lost rows and RTO 4,662 ms; erased and revoked share denied, surviving trip and public projection identical. Workflow failed afterwards because migration 012 explicitly disallows worker access to old unbound reserve. Harness correction uses the existing digest-bound worker function and adapter in final-schema test only; old checkpoint regression continues to exercise its original function. No permission or application change. Rerun pending; quota gate remains open.

## Final verification — 23 December 2026 WIB
[Mock performance and recovery #2](https://github.com/Alcatraz006/travel-planner/actions/runs/51188248870) **SUCCESS**, implementation 9fbab298ecb80b097f719f1513622b5a7759e03d, [job](https://github.com/Alcatraz006/travel-planner/actions/runs/51188248870/job/158100324391), PostgreSQL 18.7.

| Measured outcome | Result |
| --- | --- |
| Sequential search 30, max 1 | 30/30, p95 20 ms |
| Search 100, max 5 | 100/100, p95 35 ms |
| Generation 10, max 2 (5 manual, 5 auto) | 10/10 ready, zero partial, p95 2,694 ms |
| Technical success/integrity | 140/140 and all assertions passed; 100% within this test |
| Mock quota | 193/256 normal; 205/256 warning (80.08%); 256/256 blocked; subsequent admission rejected |
| Recovery (DB-22 mock only) | 31 tables compared, zero rows lost (RPO 0 at quiesced snapshot); RTO 5,213 ms; survivor trip/active projection identical, revoked and erased access denied |

Local 233/233 unit tests, lint/types, Python compilation/shell syntax passed. Post-correction lint/types and syntax passed; no app, API or migration modifications in WP-09.04. Prior Foundation #30 and Database #21 retained as regression evidence, not rerun. DB-22 now has disposable mock restore evidence; all 79 canonical rows mapped to executed direct/composed mock evidence. No production/staging SLA, backup policy, actual host disaster, live cost dashboard, production alerts, or load-capacity claim. Physical accessibility/non-Chromium audit, dependency advisory review, live integrations, security/hosting and release gates remain open.

Billing UI after #2: Actions billable USD 0, included compute USD 1.43/12; storage 0/0.5 GB; no billed overage. Account pre-dispatch Actions USD 0/0 budget Usage blocked; no changes to billing. No paid services, billing activation, live API or deployment. Status: **mock verification passed, owner checkpoint review pending**; 32/36 accepted (88.9%); 33/36 (91.7%) only with owner approval, and Phase 09 mock-only closure needs explicit approval. WP-10.01 not started.
