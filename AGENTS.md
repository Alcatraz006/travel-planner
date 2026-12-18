# AGENTS.md — Travel Planner

Version 0.1 | 18 December 2026 | WP-01.07 | Proposed repository rules, for owner review.

Place this file at the repository root. Applies to the entire Travel Planner repository. More specific repository instructions may refine local implementation, but must not silently relax security, privacy, data rights, scope, or release gates. Follow higher-priority platform/user instructions. This document is not a grant of credentials, network access, spending, publishing or production authority.

## 1. Mission and product boundaries

Build an original, Indonesian-first responsive web app and PWA, free for MVP validation. Product name and brand are not finalized. Bali is a proposed pilot, not an assertion of nationwide catalog completeness.

- Build My Trip: user chooses destinations; system schedules them, without silently adding or dropping any explicit choice.
- Plan for Me: rule-based catalog recommendations with reasons; user can review/edit; both modes share one itinerary scheduler.
- Guest-first draft in IndexedDB; minimal account for cloud save and share. Explicit import, no silent sync. Both modes usable independently.
- Google Maps first for map/route/navigation after approval; template-based Journal and Minimal PNG, not AI-generated artwork or navigation maps.
- P0 = FR-01–14, FR-19–21. FR-15–17 (Apple Maps/PDF/budget) P1 and FR-18 (replanning/social import/collaboration) P2 are deferred. No native app, booking/payment, premium paywall, marketplace, LLM-based itinerary or realtime tracking without new approved scope.

Draft parameters: 1–7 days, up to 20 final candidates including every explicit selection, car, optional date, destination IANA timezone, daily start/end points. Defaults, priority semantics, TTLs, budget and provider rights remain subject to owner review. Do not confuse proposal with approved policy.

## 2. Source of truth and preflight

Read this file, then the relevant approved docs and WP. Root README links the baseline. At repo bootstrap, install files unchanged using this map (verified file names; no implicit downloads):

| Location | Baseline files |
|---|---|
| docs/product/ | PRD-Travel-Planner-v0.2.md; Travel-Planner-IA-User-Flow-v0.1.md; Travel-Planner-Wireframe-v0.1.html; Travel-Planner-Design-System-v0.1.pdf; Travel-Planner-Design-Tokens-v0.1.json; Travel-Planner-High-Fidelity-v0.1.html |
| docs/technical/ | Travel-Planner-TDD-v0.1.md; Travel-Planner-System-Architecture-v0.1.md; Travel-Planner-Database-Design-v0.1.md; Travel-Planner-ERD-v0.1.png; Travel-Planner-API-Specification-v0.1.md; Travel-Planner-OpenAPI-v0.1.yaml; Travel-Planner-Itinerary-Engine-Specification-v0.1.md; Travel-Planner-Itinerary-Engine-Fixtures-v0.1.json |
| docs/development/ | Travel-Planner-Development-Backlog-v0.1.md; Travel-Planner-Development-Backlog-v0.1.json; Travel-Planner-Development-Workflow-v0.1.md; progress.md; changelog.md; decisions/; evidence/ |

PRD governs product and priority. IA/design govern experience; prototypes are reference only. TDD/SAD govern architecture; DB Design/ERD govern storage; API Spec/OpenAPI govern REST contracts and field names (later API supersedes older TDD sketches); Engine Spec governs scheduling; Backlog governs scope/dependencies/acceptance. Machine backlog and Markdown are paired baselines, not independent authorities. Use progress.md for actual WP status and evidence, git for file state. Never infer current code status from old chat.

If files are unavailable, request the exact missing documents or workspace. If requirements conflict, surface the conflict with references; propose ADR, migration/compatibility/test impact and obtain review before implementing the changed contract. Do not hide or arbitrarily resolve conflicts. Later explicit owner decisions should be documented and versioned.

At session start, verify repo path, branch and git status (including untracked files and unstaged/staged diffs), relevant AGENTS instructions, last progress entry, target WP, dependencies, prior test results, env type (no secret values), and outstanding approvals. Preserve all pre-existing edits and ensure a reversible checkpoint. If no repo yet, ask where to create it; WP-02.01 requires authorized setup. Do not select unrelated folders or initialize Git in a shared scratch directory without permission.

## 3. Workflow and change control

Work on one WP at a time (WP-02.01 through WP-10.03 per Backlog, not every WP in one request).

1. Check Definition of Ready: prerequisites done, scope/AC/outputs clear, required decisions/access available, local/mock default. If blocked, explain exact blocker, safe alternate and consequence.
2. State short plan, changed modules and acceptance checks. Proceed within authorized scope; ask only when essential decision or risky action requires approval. If scope exceeds one WP, propose child IDs (e.g. WP-05.02.a) and review.
3. Implement minimum coherent increments; keep unrelated code, user assets and decisions. No speculative abstractions, unrelated refactors or dependency upgrades.
4. Run relevant checks; fix failures caused by change. Never skip/delete tests merely to pass; explicitly flag pre-existing failures and missing infrastructure.
5. Update progress.md, changelog/ADR if applicable, and sanitized evidence. Report exact command/result, limitations, pending checks, and next eligible WP. Mark review, not done, until acceptance evidence and review complete.
6. Commit focused changes only after review and within repository/owner authorization. Do not stage unrelated user files. Never push, create remote resources, deploy or perform irreversible actions without explicit separate authorization.

Status: planned → ready → in_progress → review → done; blocked records a reason and resume condition. An approved WP may be split into several sessions; stop at safe checkpoint. Do not treat a roadmap percentage or mock as functional production completion.

## 4. Technology and module boundaries

Baseline proposals: Next.js App Router + React + strict TypeScript, Tailwind CSS/shadcn/ui, Zod boundary validation, PostgreSQL/Supabase + Auth/RLS, IndexedDB, pure TS engine, Google provider adapters, Canvas 2D, web manifest/service worker, pnpm, ESLint, Vitest, Playwright, Git/CI. Hosting candidate Vercel + Supabase with durable DB-backed worker; validate compatible runtime, cost and actual worker hosting before live. Pin runtime/dependency versions and lockfile in WP-02.01; do not assume current versions or generated scripts exist.

- src/app/: routing/public pages/trip wizard/auth/account/share/api/v1, server handlers, manifest/layout.
- src/features/ and src/components/: presentation, safe DTO/hooks, accessible reusable UI; no server imports or direct private DB access.
- src/domain/{catalog,recommendation,itinerary}/: pure deterministic business rules, no React, fetch, DB, env credentials or time-dependent implicit behavior. Inject clock/config/graph explicitly.
- src/shared/: DTO and shared safe validation; separate persistence models from API projections.
- src/server/{services,repositories,providers,security,ports,jobs,composition}/: authorization, transactions, adapter interfaces, durable job/queue, bindings; Google and mock replaceable. Cross-module write coordinates in service, not direct table hacks.
- src/worker/: runner, heartbeat, retry/fence/finalize; no dependency on browser request lifetime.
- supabase/migrations/, supabase/seed.sql (local fixtures separated); tests/{unit,integration,e2e}/; public/ original/licensed assets; .github/workflows/.

Use strict typed inputs/outputs; avoid any unless justified with narrowing. No unchecked casts or hidden type/lint suppression. Follow repo formatting and small named functions. Use semantic naming: camelCase TS/JSON, PascalCase components/types, snake_case SQL, plural kebab-case REST paths. Validate exceptions at boundaries; safe i18n-ready user messages in Indonesian, stable error/reason codes. Add import-boundary tests. Prefer existing tokens and components. Never import generated artifact data as trusted code.

## 5. Frontend & UX

Use Tropical Editorial, design tokens JSON, DM Sans UI, Playfair Display editorial, responsive min 360px/tablet 768/desktop 1024, 4/8/12-column grid. Use original/licensed images, honest source and data freshness, no filler. Preserve necessary labels/states; one clear primary CTA. IA-01–19 are screen contracts; shared result has overview, timeline, map, visual; hide global nav where wizard requires focus.

Cover loading, empty, error, offline, expired, pending, cancelled, ready/partial, unplaced, flexible day and retry. Do not fake progress percentages, confirmed hours, live maps, successful save, login or share. Preserve selection when switching mode, refresh or generate fails. Ensure WCAG 2.2 AA target: keyboard, visible focus, descriptive labels, alternative to drag, status text not color alone, min 44px target proposal, reduced motion, contrast. Test mobile and desktop. HTML wireframe/high-fi are nonproduction references, do not ship their placeholder data/assets without rights review.

## 6. Database, API and identity

Honor DB schema, constraints, migrations 001–007, OpenAPI v0.1 (24 operations). Additive versioned migrations; secure new tables from creation, RLS/default-deny/grants before exposure. No destructive reset except designated disposable local/test DB with explicit known scope; no cross-environment reads/writes, seed synthetic_test not production. Use parameterized access and scoped functions, narrow roles, transaction and CAS on mutable draft/accept, composite FK/unique/check. Accepted revisions immutable; update by new revision, not direct editing of accepted rows. Failed, cancelled or stale job never overwrites active revision. Test concurrent claims, accepted version and deletion races.

API relative /api/v1, HTTPS in production, strict Zod aligned to canonical OpenAPI and semantic checks (schema alone insufficient). Stable error envelope/codes, no-store by default, cursor validated, verified actor scope, no raw stack/payload. Account Bearer verified via supported Supabase auth, guest opaque HttpOnly Secure SameSite cookie + exact Origin & bound CSRF mutation; invalid bearer must not fall back to guest. Guest bootstrap Origin guard; explicit account import requires original guest cookie+CSRF and matching input. Never accept user_id or role from request as authority. Foreign IDs generic unavailable per API. Account delete requires re-verification and explicit confirmed action. Use same idempotency key/same fingerprint replay, conflicting reuse 409; job status returns HTTP 200 with terminal errorCode as contract; no provider calls during poll.

Public catalog only published and licensed. Private draft/account/jobs/revision/route scope protected. Share token capability read-only fixed accepted revision, hashed/digest storage, >=128-bit random, no raw token logging/replay; whitelist public projection, no private start/end, lodging, owner info or dates/private fields by default; revoke/expiry and delete fence, no caching. No automatic import or default-public itinerary.

## 7. Engine, route and data governance

Separate candidate strategy and shared scheduler; rule-based, deterministic with fixed input/config/snapshot, bounded geographic affinity, constrained insertion and local improvement. No fabricated places/hours/fixed slot/ETA. Every valid explicit candidate exactly once placed or unplaced with reason, unknown remains unknown/null never 0. Distinguish same authorized venue transfer from travel; directed costs, verified windows, no overlap, meal/check-in/transfer buffers, return inside window, region timezone/local minutes and optional date. Lock must not silently move, invalid edit blocked; objective hard validity before convenience. Time estimate distinct from visit duration. Bounded search cannot prove impossible; report not found.

Use v0.1 engine numerical proposals as configurable test defaults, never hard-code budget (max 8,000 insert/2,000 local eval, 3 passes, 2 repairs, 64 matrix elements draft technical ceiling incl retry; actual authorized lower cap wins). Fixture Bali is synthetic 3 days, Tanah Lot, Pura Uluwatu + Tari Kecak Uluwatu; test reference only. Ready/partial/failed/cancelled, acknowledgement for permissible partial only, blocking conflicts cannot be accepted; no false real-route claim. Respect API field shape/dataMode/routeValidation; reject fixture in production.

Local/CI route provider mock. Google integration requires WP-07.01 sign-off on rights, durable output, license/attribution, allowed fields, spend caps/credentials/hosts; no real calls otherwise. Atomic reserve before every billable attempt and retry, conservative settlement on unknown charge, fail closed if quota DB fails. At most one transient retry within budget/deadline; never retry permission/quota blindly. Worker leases, fencing, scoped cancellation and idempotency; no double-admit, stale finalize or job resurrection. Do not persist/export raw provider responses or other restricted data; use only approved lawful independent catalog/derived fields. No arbitrary user URLs to providers. Maps pins/route order consistent with timeline; external Google Maps URLs and per-stop fallback; no internal turn-by-turn. PNG revision-consistent, non-nav, long text wraps and private location omitted. PWA cache only allowed shell/static, never private/API/share/token routes; explicit unavailable offline network operations, preserve draft.

## 8. Security, environment and approvals

Use local/test isolation and mock by default. Use environment secret mechanism, .env.example key names only, .gitignore local secrets; distinguish public publishable browser keys/restricted map keys from server credentials. Never read/print/copy credential values into chat, logs, client bundle, test fixtures, commit, screenshots or docs. Use sanitized opaque correlation ID, aggregate latency/units/reason; no private coordinates/email/token or full trip payload. Enforce CSRF, XSS prevention, parameterized queries, allowlisted provider targets, scoped auth, RLS, rate limits, guard resource size. Review deps/bundle for security; do not weaken safeguards for tests.

Explicit owner authorization before real provider spend/test calls, create paid/external resources, external repository init/remote actions, push, deploy, prod migration, production data access/deletion, irreversible changes, exposure of sharing or change to agreed scope. Tool/environment approval still required; owner approval is not a bypass. If no budget/permission, use mock and document blocked gate. No auto-deploy at end of coding task. Never reset --hard, clean -fd, force-push, delete user files or migrate production as troubleshooting.

## 9. Verification and completion

Use actual repo scripts (define and document in WP-02.01); expected checks: pnpm install --frozen-lockfile on clean clone/CI, pnpm lint, pnpm typecheck, pnpm test:unit, pnpm test:integration, pnpm build, pnpm test:e2e (names proposed). Include relevant OpenAPI schema/lint and negative cases, DB RLS/integration, import boundary, security/log review. No scripts presumed present; report if not run, do not substitute mock for passing integration. Run suites on isolated local/test DB, no live provider in CI. 23 DB + 26 API + 30 ENG = 79 canonical cases assigned in backlog; add UI E2E/a11y. Test changes against both planning modes where relevant.

Done only when AC and associated tests pass, review approved, lint/type/build/CI relevant green, security/data/licensing/contract checked; progress/evidence updated with exact commands/outcomes, changed files, residual risks and next WP. Document not-run with reason and do not declare complete if required. Full release requires all P0/19 IA/24 API/79 cases, data rights/budget and stage gates, a11y, security, restore, measured pilot performance, review. Targets p95 search <=3s/generation <=30s incl queue are pilot hypotheses, not promises. Never fabricate passing CI/commit/deploy.

See docs/development/Travel-Planner-Development-Workflow-v0.1.md for templates, review gates, handoff, and bootstrap. Current baseline Phase 01 documentation complete in draft; implementation 0/36. Next eligible WP-02.01 only after owner review and authorized repository location.
