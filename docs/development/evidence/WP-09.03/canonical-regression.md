# Canonical regression matrix — WP-09.03
All 79 baseline IDs tracked without renumbering. Evidence types: U = unit/domain (actual pure code, mock ports where stated); D = existing disposable PostgreSQL + HTTP/independent worker suite; B = browser fixture; H = loopback production/review smoke. This is a mapping of assertions, not an execution result. See verification.md for exact run status. Live/staging and restoration remain blocked; no production-equivalence claim.

| ID | Assertion/evidence location | Type / limitation |
|---|---|---|
| DB-01 | constraints.sql duplicate selection/category/candidate/sequence | D |
| DB-02 | constraints.sql mismatched venue/region | D |
| DB-03 | constraints.sql wrong revision/day/candidate | D |
| DB-04 | constraints.sql wrong active revision | D |
| DB-05 | constraints.sql negative duration/day/window | D |
| DB-06 | trip-runtime.ts partial/duplicate accounting/rollback | D |
| DB-07 | itinerary/schedule.test.ts final validator gap/overlap/zero | U domain equivalence; trip-runtime blocked accept |
| DB-08 | trip-runtime.ts independent concurrent CAS | D |
| DB-09 | security.sql A/B and anon; trip-runtime foreign read | D |
| DB-10 | security.sql owner direct writes denied | D |
| DB-11 | security.sql scoped guest; generation-runtime foreign reads/cancel | D |
| DB-12 | generation-runtime replay/conflict | D |
| DB-13 | generation-race.py and security-race.py lease/fence | D |
| DB-14 | mock-quota.py concurrent reserve | D |
| DB-15 | mock-quota.py uncertain retry/double settlement | D |
| DB-16 | trip-runtime share digest/revoke/expiry/foreign owner | D |
| DB-17 | catalog.test.ts rights/raw-field gate; catalog.sql publication | U/D; live source rights not verified |
| DB-18 | account-erase-runtime.ts mutation/deletion/revoke/resume/fence | D |
| DB-19 | itinerary/schedule.test.ts null date/zone | U domain equivalence |
| DB-20 | discovery-e2e/draft.spec.ts refresh and trips.spec.ts explicit import; trip-runtime stable clientDraftId/replay/conflict | B/D, synthetic IndexedDB/account |
| DB-21 | catalog.test.ts fixture gate; constraints seed guard; generation-disabled-smoke.mjs | U/D/H; no actual deployment |
| DB-22 | staging restore backup including revocation/deletion | OPEN, planned WP-09.04 disposable recovery drill; production/staging restore not authorized |
| DB-23 | security.sql, generation-grants.sql and later role checks in runtime SQL/tests | D local roles, not production Supabase |
| API-01 | discovery.test.ts ambiguity and empty/filter | U/H |
| API-02 | discovery.test.ts and catalog.sql withdrawn/draft rights | U/D/H |
| API-03 | discovery.test.ts cursor/UUID; generation.test.ts malformed JSON | U/H |
| API-04 | identity.test.ts invalid origin/expiry/CSRF; trip-runtime mixed auth | U/D |
| API-05 | generation-runtime manual ready/partial actual worker | D |
| API-06 | generation-runtime auto culture/required/no-match actual worker | D |
| API-07 | itinerary/input.test.ts locks/durations; generation.test.ts partial | U/D |
| API-08 | generation-runtime same/different request replay | D |
| API-09 | generation-runtime 100 polls/zero attempts | D |
| API-10 | generation-race.py, mock-quota.py, independent worker restart | D separate compositional coverage, no live charge |
| API-11 | generation-runtime cancellation states; security-race.py | D |
| API-12 | generation-runtime guest cross-scope, trip-runtime account scopes | D |
| API-13 | trip-runtime explicit guest import and input match | D |
| API-14 | trip-runtime duplicate clientDraftId and conflict | D |
| API-15 | trip-runtime stale patch/parallel CAS | D |
| API-16 | generation-runtime scoped edit/reject/cancel and locks; trip-runtime immutable revisions | D |
| API-17 | trip-runtime wrong trip/expired generation | D |
| API-18 | trip-runtime partial acknowledgement/invalid acceptance | D |
| API-19 | generation-runtime target/replay/refresh cap; security-regression.test.ts invalid URL and size | D/U |
| API-20 | route-preview.test.ts unknown/null/flexible | U/B; no real navigation |
| API-21 | trip-runtime replay/expiry/revoke; share.test.ts | D/U |
| API-22 | share.test.ts, poster.test.ts, trip-runtime public projection; visual browser PNG | U/D/B |
| API-23 | trip-runtime trip deletion and account-erase-runtime job/share fence | D |
| API-24 | account-erase-runtime proof expiry/explicit confirmation/resume | D |
| API-25 | generation-disabled-smoke.mjs and production e2e denial | H/B; no production deployment |
| API-26 | contracts.test.ts and api:check (24 operations/52 schemas/6 examples) | U/H structural and semantic subsets |
| ENG-01 | itinerary/scheduler.test.ts baseline, generation-runtime | U/D |
| ENG-02 | recommendation/rank.test.ts known candidates/factor reasons | U/D |
| ENG-03 | itinerary/input.test.ts overlap | U |
| ENG-04 | itinerary/input.test.ts duplicate | U |
| ENG-05 | itinerary/scheduler.test.ts conflicting windows | U |
| ENG-06 | itinerary/optimization.test.ts exact locks | U |
| ENG-07 | itinerary/optimization.test.ts incompatible locks | U |
| ENG-08 | itinerary/windows.test.ts unknown event slot | U |
| ENG-09 | itinerary/scheduler.test.ts closed all days | U |
| ENG-10 | itinerary/scheduler.test.ts tentative unknown hours | U |
| ENG-11 | itinerary/graph.test.ts missing directed return | U |
| ENG-12 | itinerary/input.test.ts unresolved origin | U |
| ENG-13 | itinerary/graph.test.ts asymmetric cost | U |
| ENG-14 | itinerary/graph.test.ts verified same-venue transfer | U |
| ENG-15 | itinerary/schedule.test.ts meal/check-in conflict | U |
| ENG-16 | mock-quota.test.ts denied before dispatch and retry cap; mock-quota.py | U/D; no live provider |
| ENG-17 | itinerary/optimization.test.ts repair after changed graph | U |
| ENG-18 | itinerary/optimization.test.ts exact edit conflict | U/D |
| ENG-19 | generation-runtime edit cancel immutable base, trip-runtime accepted pointer | D |
| ENG-20 | itinerary/windows.test.ts date null timezone | U |
| ENG-21 | itinerary/windows.test.ts dated closure | U |
| ENG-22 | catalog.test.ts rights withdrawn | U/D; fixture only |
| ENG-23 | itinerary/optimization.test.ts deterministic and cap | U |
| ENG-24 | itinerary/optimization.test.ts 20 candidates/7 days | U; mock-quota bound separate |
| ENG-25 | itinerary/scheduler.test.ts archived explicit | U |
| ENG-26 | recommendation/rank.test.ts shortage/no match | U |
| ENG-27 | route-preview.test.ts both modes changed return and optimization repair | U |
| ENG-28 | generation-race.py and trip-runtime CAS/fence | D |
| ENG-29 | itinerary/scheduler.test.ts all infeasible | U |
| ENG-30 | itinerary/input.test.ts production fixture rejection; generation-disabled-smoke.mjs | U/H |

78 rows mapped to test assertions or composed equivalence; DB-22 explicitly open, not passed. Mapping by scenario is not a count of individual test functions. No production claims or live-provider testing. DB/API references under tests/integration/db or tests/unit; browser specs under tests/discovery-e2e and tests/e2e.

## Verification outcome — 23 December 2026 WIB
Foundation #30 SUCCESS (231 unit, 36 production E2E, 90 discovery E2E) and Database #21 SUCCESS (actual disposable PostgreSQL and HTTP/worker suite) at 82fc1e52aabcb66dcab6236e8d42c94816247150. The 78 mapped rows have direct or composed mock regression evidence across these suites; not 78 separate individually counted test functions and not live equivalence. DB-22 restore remains explicitly open for WP-09.04. See [verification](verification.md) for exact runs, limitations and owner checkpoint status.

## WP-09.04 follow-up — 23 December 2026 WIB
DB-22 now has executed **mock-only** evidence: quiesced PostgreSQL logical snapshot restore into freshly created disposable test database, exact row count/hash match across 31 tables, restored active projection and surviving trip verified; revoked share, erased account and its share denied. RPO 0 and RTO 5,213 ms in this environment. See [WP-09.04 verification](../WP-09.04/verification.md). 79/79 canonical IDs now mapped to executed direct/composed evidence in mock scope; no real staging/production restore, live equivalence or production certification.
