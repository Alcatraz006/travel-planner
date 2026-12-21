# WP-04.01 — Local draft verification (22 Dec 2026, Asia/Jakarta)

Base remote main 2468c828f0d03939bced9e22b32de71ca70718b0. Owner approved WP-03.03/Phase 03 closure and WP-04.01 test/commit/push; no paid service or deployment.

## Design and scope
- Native IndexedDB travel-planner-local v1 / drafts with draftId key and unique regionId index. Atomic get-or-create per region avoids duplicate UUID; one active draft per region/browser profile until explicitly cleared. Multiple regions may have one each. No auth, access tokens, provider payload, raw API data, storage outside this DB, or network writes.
- Versioned strict local DTO; selected/required UUIDs unique and bounded to 20, required subset; mode null/manual/auto; initial preference/lock fields reserved (null/empty), dirty=true, localVersion increment only on committed mutation. CAS guards stale tabs on mode/delete. A valid draft remains local; no cloud import or authorization assertion.
- Initial migration DB 0→1 only; no earlier schema has been shipped. Unknown/corrupt DTO is not rewritten, cannot be opened, counted in list and kept until explicit user clear; raw export not implemented because rights/sensitive fields cannot be assumed. Unknown DB version or blocked storage fails closed. Browser storage eviction/private mode and cold offline launch remain limitations.
- IA-04 /trips/:draftId/method, IA-15 /trips. Validated local-review region/detail starts a guest draft, no automatic shortlist save. Method selection persisted after transaction commits. Device clear and per-draft delete require explicit confirmation; account/logout UI links to clear; no actual auth activation. Offline mode switching works when shell loaded; service worker/cold offline remains WP-09.
- DB-20 local portion: tests for one UUID, refresh, switch with seeded selections, two tabs conflict, explicit delete and unknown-version retention. Cloud import/idempotency is later WP and not claimed.

## Local checks
- OpenAPI 24 operations/52 schemas/6 examples, lint, typecheck, 58/58 unit (5 new draft schema), production build and both discovery HTTP smokes (5 dev endpoints, 5 production fail closed) passed. Playwright discovery suite lists 18 cases (9 prior + 9 new). Local Chromium executable absent; browser execution pending manual GitHub CI with verified $0 blocked budget.

## Remote verification — 22 Dec 2026 (Asia/Jakarta)
- Fast-forward implementation commit dd6acbf32811e05290eb7df71e4a9b4405e5f61c compared against base: exactly 14 intended changed/added paths and no deletions. Verified main after push.
- Manual Foundation verification #9, run 50918196138 job 157179944251 checked out this SHA: https://github.com/Alcatraz006/travel-planner/actions/runs/50918196138. All steps succeeded.
- Frozen install, OpenAPI 24 operations/52 schemas/6 examples, lint, typecheck, 58/58 unit (8 files), build and both API HTTP smokes (5 dev and 5 production 503) passed. Production 18/18 and development 18/18 E2E: 9 discovery regression plus 9 new IndexedDB tests (stable create/resume, reload, offline mode switch/selection retention, explicit single clear, stale-tab conflict, corrupt version retention/clear, blocked storage) at 360, 768, 1024. Actual Chromium in CI, no local browser launch claim. Existing checkout/setup-node v4 Node 20 runtime deprecation warning non-blocking, forced Node 24.
- Pre-dispatch GitHub Free: $0 billable, $0.13/$12 included compute, 0/0.5 GB storage, Actions $0/$0 budget Usage blocked. No billing settings changed, no paid services, live provider, publication or deployment.
- Ready for owner review, 8/36 done (22.2%), 9/36 on acceptance (25%). WP-04.02 not started. No cold offline startup, full visual/a11y audit, legacy migration or cloud import claim.
