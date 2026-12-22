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
