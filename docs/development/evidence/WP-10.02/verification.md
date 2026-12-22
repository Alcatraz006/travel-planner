# WP-10.02 — Synthetic pilot protocol verification
23 December 2026 WIB · owner accepted WP-10.01, 34/36 (94.4%) accepted. Authorization only for mock WP-10.02 testing, documentation, commit/push. Actual participants = 0, no invitations/consent collection, no closed beta, API live, billing activation, paid services or deployment.

## Coverage and evidence
| Backlog requirement | Mock evidence | Real gate |
|---|---|---|
| 5–8 prototype/task participants across both modes then limited beta | Six fictional sessions (3 manual/3 auto), task script T01–07 mapping IA-01–19; strict synthetic schema and both-mode tests | OPEN: no human sessions or rollout |
| Activation/TTV/technical success/integrity/save-share/satisfaction/recommendation acceptance/cost | Executable fixed-cohort evaluator with explicit counts and missing denominators, comparison pairs; blank moderator/consent form | OPEN: no empirical usability or cost baseline |
| Approved rollout only; stop on privacy/budget/critical failures | Policy literals false for recruitment, deployment, billing, live API, rollout; zero spend; STOP negatives; quota warning/block; integrity gate | OPEN: owner consent/approval, actual readiness and operations |

Prior mock product test evidence: Foundation #30 and Database #21 (WP-09.03), PWA #2 (WP-09.01), dual-mode QA #2 (WP-09.02), WP-09.04 recovery/performance and release rehearsal #6 (WP-10.01). These are not human usability or live release evidence and are not rerun in this test-only WP. Actual physical device/assistive technology, advisory, packaging, real rights and hosting gates remain open.

## Executed synthetic aggregate
Run from repo root: `pnpm exec jiti tests/integration/pilot/run-mock-pilot.ts`. No arguments or ingestion; only fixed JSON fixture, strict schema, aggregate output with no IDs. Values deliberately authored, not observed from UI, human participants or live usage. The table is exact evaluator output rounded for display.

| Metric | Manual | Auto | Overall | PRD target |
|---|---:|---:|---:|---|
| Primary search sessions | 3 | 3 | 6 | 5–8 future real study |
| Activation | 2/3 (66.7%) | 3/3 (100%) | 5/6 (83.3%) | >=40% |
| Median TTV (successful sessions only) | 220s (2) | 210s (3) | 210s (5) | <=300s |
| Technical success | 2/2 (100%) | 3/4 (75%) | 5/6 (83.3%) | >=95% |
| Integrity | 2/2 (100%) | 3/3 (100%) | 5/5 (100%) | 100% |
| Save OR share | 1/2 (50%) | 2/3 (66.7%) | 3/5 (60%) | >=30% |
| Mean satisfaction | 9/2 (4.5) | 11/3 (3.67) | 20/5 (4.0) | >=4/5 |
| Recommendation retention | N/A (0/0) | 7/9 (77.8%) | 7/9 (77.8%) | baseline only |
| Paired median seconds saved (vs synthetic baseline) | 165s (2 pairs) | 90s (3 pairs) | 90s (5 pairs) | exploratory |
| Simulated cost per successful itinerary | — | — | Rp0/5 = Rp0 | actual Rp0 |
| Simulated quota | — | — | 205/256 (80.08%) WARN | warn >=80%, block at 100% |

Outcome: **REVIEW_REQUIRED** because overall and auto technical success, plus auto satisfaction, fail the target. One fictional participant abandons before region selection; one auto script fails then retries successfully. These are intentional negative controls, not discovered app failures or empirical UX findings. All integrity examples are synthetic assertions. No actual pilot time, satisfaction, conversion, superiority or product-market fit conclusions. Positive-control rehearsal can return REHEARSAL_PASS but never authorizes rollout. STOP controls on each named incident, 256/256 quota, nonzero simulated API spend, or integrity false, missing result ratios remain null and cannot pass. Simulated quota warning not production alert; actual quota not consumed in this WP.

## Hypotheses for a future approved study
- Inspect auto retry/status clarity and recommendation review comprehension given the intentionally failing auto scenario; no product bug assigned from fictional data.
- Investigate region search abandonment with neutral usability task, not a user demographic claim.
- Validate save/share privacy comprehension and actual workflow with separate consent, not mock scores.
Do not decide GO/ITERATE/PAUSE or prioritize a vNext backlog here; WP-10.03 owner decision remains separate.

## Files
`tests/integration/pilot/{mock-pilot.ts,mock-cohort.json,run-mock-pilot.ts}`, `tests/unit/mock-pilot.test.ts`, pilot protocol, draft consent/feedback, verification, progress and changelog. No app/API/DB/CI/dependency changes. Tests local, no workflow dispatch; no added Actions usage by this WP. Initial attempt to run jiti with -e failed because CLI expects file path; added fixed-fixture runner and verified success.

## Final local checks
- `pnpm exec vitest run tests/unit/mock-pilot.test.ts`: 31/31 passed (policy, metric math, missing data, stop, quota, malformed input and positive-control tests).
- `pnpm exec jiti tests/integration/pilot/run-mock-pilot.ts`: success, aggregate above, expected REVIEW_REQUIRED.
- `pnpm api:check`: 24 operations, 52 schemas, 6 examples, DTO generation verified.
- `pnpm lint`, `pnpm typecheck`: passed.
- `pnpm test:unit`: 279/279 across 37 files (31 new included in 279).
- `pnpm build`: passed, 10/10 static pages generated. Local compiler build only, not a release artifact or deployment. Initial build printed standard Next.js telemetry notice; repeat `NEXT_TELEMETRY_DISABLED=1 ROUTE_PROVIDER=mock pnpm build` passed. No application analytics added.
- Full DB/Playwright CI not rerun (no runtime change); prior evidence retained. No paid services, billing activation, live application APIs or deployment; no workflow dispatched. Mock scope review pending, 34/36 accepted; 35/36 (97.2%) after owner approval; WP-10.03 not started. Actual human beta and production remain NO-GO.
