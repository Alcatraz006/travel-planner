# WP-05.04 — Bounded optimization, edit and route repair

Date: 22 Dec 2026 (Asia/Jakarta). Baseline main 8dae684fd64e629a6d66702b9a0158b389941f30. Owner accepted WP-05.03 and authorized WP-05.04; no paid services or deployment.

## Scope
- objective.ts, scheduler.ts: shared lexicographic score, reusable independent finalization.
- local-improve.ts: deterministic bounded insert/replace/move/swap/reverse, strict improvements, supplied graph re-verification and conservative affected-day repair. Shared caps, safe partial status, explicit unplaced, no live route access.
- edit.ts: strict request/authorized base and confirmed permission validation; exact-preserving preview vs rescheduling, synthetic lock replay, conflict without proposal, actual lock/required constraints preserved.
- optimization.test.ts: 12 added unit cases including ENG-06/07/18/23/24 behavior, grouping/travel improvement, required precedence, changed graph repair and caps, seeded determinism, maximum manual input, exact edits/reschedule/protected permission checks. See ADR-007.

## Verification
- Initial unit run: 141/141 passed (18 files).
- Final local OpenAPI (24 ops, 52 schemas, six examples and generated DTOs), lint (removed unused test import), typecheck, 141/141 unit, production build and both discovery/point-resolve HTTP smoke modes passed. Local browser testing not claimed.
- Before manual CI dispatch: GitHub Free billable $0, $0.34/$12 included compute, 0/0.5 GB storage, account Actions $0 budget Usage blocked; no settings changed. CI subsequently passed.

## Limitations
Bounded heuristic, no guarantee of global optimum or minimal displaced candidates. Exact preview does not accept arbitrary duration changes; normalized authorized duration must match. Authority/base/permission injection is a domain contract, not API authentication. Verification uses supplied synthetic graph snapshots, not Google Maps or live estimates. No auto recommendation, job queue, database persistence, UI changes, new dependencies or deployment.

## Final CI verification

- Foundation verification #16, https://github.com/Alcatraz006/travel-planner/actions/runs/50975330505, job 157370347409 success. Exact checkout SHA verified in log: bbc09017692972af0b753090cc95a9753dfdeff9. All 18 workflow steps passed: frozen install, OpenAPI, lint, typecheck, 18 files/141 unit, build, both HTTP suites, 18 production and 33 development E2E. 192/192 unit/browser cases passed; no skips. Existing Node 20 runtime deprecation (checkout/setup-node v4 forced to Node 24) and punycode warnings did not fail verification. Free included allowance and $0 budget verified before dispatch, no billing changes or deployment.
- Owner review pending. 14/36 done (38.9%), 15/36 (41.7%) after approval. Next WP-05.05 durable queue, worker, idempotency and lifecycle.
