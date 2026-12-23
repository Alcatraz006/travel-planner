# Development retrospective — mock baseline
Date 23 December 2026 WIB. Document review, not a retrospective meeting or measured team feedback.

## What worked
- Phase 01 contracts/AGENTS and explicit work-package checkpoints protected scope across incremental implementation. Private GitHub history and evidence linked to exact commits made continuation reproducible.
- Independent manual/auto flow, shared constraints/engine, reasoned candidate accounting, guest-first and account opt-in were exercised in mock.
- Fail-closed provider/production boundaries, isolated PostgreSQL workers, CAS/RLS, fixed sharing and erase/revoke tests kept dangerous operations out of live systems.
- Free-quota CI gates, no new external services, explicit local build and no deployment supported zero-cost validation. Last observed Actions billable USD0; not a current billing audit.

## What needs improvement
- Historical CI retry friction: locator/timing and test-fixture errors in discovery, dual-flow and PWA; PostgreSQL restore comparison (WP-10.01 #1–5) needed careful normalization and behavior checks, not bypassing assertions. Final #6 succeeded.
- Workspace local git had no committed history and local files were untracked despite remote commits. Remote main is authoritative; each push explicitly compares base, file list and blob hashes. Future authorized fresh clone/checkpoint would remove this mismatch; do not delete/reset current workspace or force-push.
- Progress header became stale (Phase 07) even as chronological entries continued. Correct header and derive acceptance totals from baseline IDs, retain history.
- UI automation did not establish manual accessibility/non-Chromium/physical OS installation, security evidence is scoped not a current dependency advisory review.
- Runtime denial and marker inspection did not prove physical shipping fixture exclusion. Real identity/rights/routing, host compatibility, observability and recovery need separately approved verification; no real beta metrics.

## Action items
Use proposed vNext IDs, not assigned implementation: VN-01 build artifact inventory and separation, VN-02 manual accessibility, VN-03 advisory review, VN-04 catalog rights, VN-05 inspect UX hypotheses. Keep actual services/participants segregated in VN-06–10, never auto-authorize. VN-11 deferred. Require reproducible runs, explicit owner criteria, fixed evidence links, no raw secrets/private data, and a clean summary header after each approved checkpoint. No estimated actual productivity/velocity: original person-day estimates were planning only, not comparable to chat time. No blame or fictional human feedback.

## Historical findings vs hypotheses
No unresolved high/critical defect recorded in previously exercised mock assertions; that is not absence of vulnerabilities or proof of production security. Fixes recorded in WP evidence (mixed credential guard/stream cancellation in WP-09.03; harness and restore comparator adjustments). Failed or absent live requirements are release gaps rather than classified real bugs. Fictional retries/abandonment/satisfaction are deliberate controls for hypothesis testing, not product defects. Prioritize actual safety/rights/release gaps before feature work.
