# WP-07.01 — Provider gate verification
22 Dec 2026 · Asia/Jakarta · Documentation only · Owner review pending.

## Baseline and authorization

Remote main verified at 27e91bff76510ccc8d3eee75281ac742ed154406; local AGENTS, progress, changelog and backlog blob hashes matched remote. WP-06.02 and Phase 06 closure approved by owner. Prior Foundation #23: 247 unit/browser cases passed; Database #10 passed actual isolated PostgreSQL. Runtime remains unchanged. Owner authorized WP-07.01 documentation, commit and push, explicitly no paid service, billing activation or deployment.

## Deliverables / criteria

| Backlog criterion | Evidence | Finding |
|---|---|---|
| Provider/SDK/actual rights and retention | [ADR-011](../../decisions/ADR-011-google-provider-gate.md), [source/use matrix](provider-source-use-matrix.md); official terms and policies below | Reviewed public materials; applicable account contract, durable derived-use rights and actual field permissions not cleared; live blocked. |
| Budget and SKU; actor/job/global caps | [budget-quota-policy.json](budget-quota-policy.json) | Zero permitted spend and zero live units, empty SKU allowlist. Technical 64 cap is not spend authorization. Mock-only ledger implementation next WP after review. |
| Host/runtime worker and actual latency | ADR host section, prior fixture worker evidence | Local fixture baseline; actual hosting/egress, processor and live latency unverified; no host selected/provisioned. |
| Credential/privacy threat assessment | [threat-checklist.md](threat-checklist.md) | Policy proposal, not actual security test or credential setup. |
| Sign-off or blocked | Owner instructions; ADR live-gate rule | Review documentation; live explicitly BLOCKED. No phase exit claim. |

## Sources checked
Official documentation retrieved 22 Dec 2026. Prices, product availability, eligibility and terms can change. These links are evidence of public documentation, not an executed contract, rights clearance, legal advice or account-specific quote.

- S1: [Google Maps URLs](https://developers.google.com/maps/documentation/urls/get-started) — keyless; no Cloud billing/project; required api=1, encoding, length and waypoint constraints.
- S2: [Google Maps Platform Terms](https://cloud.google.com/maps-platform/terms), [Service Specific Terms, section 20](https://cloud.google.com/maps-platform/terms/maps-service-terms), [Routes policies](https://developers.google.com/maps/documentation/routes/policies) — storage/derived-use restrictions, limited Routes lat/lng exception, display/attribution, no non-Google map combination. Check applicable contract (including EEA where relevant).
- S3: [Routes usage and billing](https://developers.google.com/maps/documentation/routes/usage-and-billing) — per-request vs per-element and feature/SKU tiers.
- S4: [Global core pricing](https://developers.google.com/maps/billing-and-pricing/pricing?hl=id) — illustrative per-SKU free usage caps, first paid-tier USD price, not approved budget.
- S5: [Embed billing](https://developers.google.com/maps/documentation/embed/usage-and-billing) and [setup](https://developers.google.com/maps/documentation/embed/quickstart) — no charge for SKU, but normal setup requires key and billing account.
- S6: [Demo Key](https://developers.google.com/maps/demo-key), [Routes setup](https://developers.google.com/maps/documentation/routes/get-api-key?setupProd=enable) — prototype-only, supported APIs and daily caps; computeRouteMatrix unsupported. Separate demo agreement/eligibility; no sign-in or acceptance performed.
- S7: [API security guidance](https://developers.google.com/maps/api-security-best-practices) — separate restricted keys, keep server credentials secret.
- S8: [Cloud Billing budgets](https://docs.cloud.google.com/billing/docs/how-to/budgets) — alert-only budgets not hard caps.
- S9: [Vercel terms, Hobby](https://vercel.com/legal/terms) and [Hobby documentation](https://vercel.com/docs/plans/hobby) — personal/noncommercial restrictions; future eligibility review.
- S10: [Supabase free-project pausing](https://supabase.com/docs/guides/platform/free-project-pausing) — low activity in 7-day period may pause project.
- S11: [Places policies](https://developers.google.com/maps/documentation/places/web-service/policies), [Geocoding policies](https://developers.google.com/maps/documentation/geocoding/policies) — explicit exceptions and attribution rules do not imply broad durable data reuse.
- S12: [Maps JavaScript policies](https://developers.google.com/maps/documentation/javascript/policies), [usage/billing](https://developers.google.com/maps/documentation/javascript/usage-and-billing) — SDK attribution, usage/storage and metering.

## Verification scope
No actual live routes/ETA, Google project/key/demo sign-in, billing configuration, new hosted resources, provider requests, external telemetry, deployment, or live host latency tests. No provider-sourced data copied into runtime or tests. Only documentation; prior integration/E2E evidence applies to unchanged runtime, not actual provider. No new Actions dispatch needed. Review before WP-07.02 locally.

### Local checks
- JSON parsed; zero-spend invariants, disabled live flags, empty SKU allowlist, technical limits and private-origin/no-network constraints: passed.
- Relative links in new ADR/evidence Markdown: passed.
- `pnpm api:check`: passed (24 operations, 52 schemas, 6 examples, deterministic DTO).
- `pnpm lint`, `pnpm typecheck`: passed.
- `pnpm test:unit`: passed 175/175 across 24 files.
- No new browser/DB CI dispatch, build or live provider smoke for this documentation-only change; previous WP-06.02 evidence retained.
