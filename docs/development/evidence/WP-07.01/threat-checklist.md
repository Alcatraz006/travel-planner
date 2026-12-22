# Threat and privacy checklist — WP-07.01

Design review only; not a completed security audit or runtime assertions. Live remains blocked. Checks marked planned require implementation and verification in later WP.

| Risk | Required safeguard | Evidence / status |
|---|---|---|
| Unexpected provider charges, retry/concurrency amplification | Deny live even with inherited flags, zero allowance, empty SKU list, kill switch; transactional scoped reserve before dispatch, retry new reserve, conservative uncertainty/settle once | Decision recorded; WP-07.02 DB-14/15, API-10, ENG-16 planned |
| DB outage, race, replay/cancel after dispatch | deny, atomic job/actor/global counters, CAS dispatch and fence; safe reconciliation without double spend or premature release | Existing local DB foundation; WP-07.02 service tests pending |
| Key disclosure / unauthorized API calls | No key now; separate restricted browser/server & dev/stage/prod keys if approved; no server key in public env, source, query, logs or telemetry; trusted egress/IP, rotate/revoke and monitor | No credential creation authorized; future host/keys decision blocked |
| Malicious input / SSRF / cost escalation | Trusted fixed HTTPS provider endpoints, validated scoped coords/IDs, fixed methods/masks/SKU allowlist, no arbitrary URLs/redirects/extra features, request and deadline bounds | Adapter mock tests WP-07.03 planned |
| Private location / identity leak | Explicit user handoff; public places only, omit private origin/end, no guest/account ID, email, token, free-text address/GPS, private referrer, analytics or logs; no provider transmission without separate approval | WP-07.05 tests planned; privacy notice and processor/region review before beta |
| Cross-owner access or stale revision | Guest session/owner and revision scope, trusted input, RLS and fenced worker, no poll provider requests; redact error details | Existing fixture baseline; new endpoint tests pending |
| Unlicensed persistence / derivative works | Per-field/use default deny, no raw provider responses, in-app route/ETA/map/derived scheduling denied; no offline storage, exports, screenshots, AI or copied tiles; attribution/rights and deletion tests before live | Matrix recorded, legal/contract review incomplete |
| False ETA or fixture contamination | Production fixture deny; unknown/partial/failed; no unverified travel estimates; no fake route preview; clearly external link and ordered fallback | Existing fixture controls; WP-07.04/05 regression planned |
| Host failure / unauthorized deployment | No deployment, no new cloud; local separate worker; future runtime/lease/restart/reaper, egress, regional privacy, secrets, budgets and latency smoke must pass | Host decision blocked; no live measurements |
| Sensitive telemetry / retention | Aggregate timings, stage/reason/SKU counts only; redact PII, coords, raw request/response, session token and itinerary; no external analytics; establish deletion, incident response, data-subject handling and retention policy before beta | Design only; owner-approved 24h mock guest TTL not production retention |
