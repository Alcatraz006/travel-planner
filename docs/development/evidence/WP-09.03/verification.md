# WP-09.03 — Security, privacy, failure and regression suite (mock)
Owner accepted WP-09.02 automated mock checkpoint with manual accessibility gate open; 31/36 accepted (86.1%). No paid service, activation of billing, live API or deployment.

- [Canonical regression matrix](canonical-regression.md): all 79 IDs, 78 mapped to assertions/composed evidence, DB-22 restore open for WP-09.04. No assumption that mapping equals passing.
- Threat review: valid cookie plus invalid Bearer was accepted by some mock-account routes other than share (which already refused mixed credentials). Fixed centrally: reject Authorization on fixture-only cookie actor, account login/logout, status, reauth and erase; integration cases include legitimate session survival after mixed logout denied. This is mock defense-in-depth/contract consistency, no live auth was exposed. Also catch cancellation rejection in trip request parser.
- New cross-cutting unit tests cover redacted generic exceptions, no-store and correlation ID, invalid credentials and Origin before storage, arbitrary preview target/oversized stream, literal point query with live flag (zero fetch), local socket restriction, and escaped recipient HTML fields. Existing tests cover scoped reads, CSRF, worker lease/CAS, quota fail-closed and share/PNG minimization.
- Bundle audit uses synthetic-only canaries, scans production static JS/CSS/maps/JSON for known secret markers and private server symbol strings; it is not a general malware/dependency or exhaustive secret scanner. No real secret values used or logged.
- Source review: local-only psql socket adapter uses fixed templates, hex-encoded values, narrow role and scrubbed PG environment; mock point/route adapters do not fetch user URLs; share HTML escapes fields and uses no-store/CSP; Next incoming-request logging disabled. Runtime response redaction tested with synthetic errors; no proof for all possible hosting/proxy logs. Live SSRF/auth/production RLS and external log configuration remain blocked.
- Threat inventory: broken object access, mixed auth/CSRF, stored XSS, arbitrary target/SSRF, SQL input, excessive payload, quota/worker failures, deletion/revocation, private share/cache, dependency vulnerabilities. Current package registry advisory scan not executed (network restrictions; no new service). Restore and real staging remain open; no claim of zero unknown vulnerabilities or formal penetration test.
- Local checks/CI results pending; review not yet requested. Before CI dispatch GitHub Free Actions billable $0, included $1.33/12 compute and 0/0.5 GB storage; account Actions budget $0/$0 Usage blocked.

## Local execution — 23 Dec 2026 WIB
OpenAPI check 24 operations/52 schemas/6 examples; ESLint zero warnings; Next typegen/TypeScript; 231/231 unit tests across 34 files (five new security cases); production build and 26 client assets / 982,479 bytes with zero synthetic secret/private marker matches; production loopback HTTP discovery 5/5, point resolve denial and generation 3/3 fail-closed passed. First overlapping baseline build observed temporary test typing issue (countryCode literal); corrected and entire local suite rerun as above. No local PostgreSQL executable or Chromium executable; disposable CI regression pending.

## Local redaction and workflow checkpoint
Verified matrix IDs programmatically: 79 rows, 79 unique, zero missing or duplicate IDs. A separate loopback Next development smoke captured stdout/stderr to a temporary file. A synthetic marker in invalid Bearer, capability-shaped share path and region query was not reflected in HTTP responses or captured application log; 401/404/200 respectively and share no-store verified. Temporary log removed after count-only assertion. This is a targeted local logging check, not a hosting/proxy audit.

Implementation pushed to main at 82fc1e52aabcb66dcab6236e8d42c94816247150 (11 changed paths verified against local blob hashes). Manually dispatched [Database #21](https://github.com/Alcatraz006/travel-planner/actions/runs/51177821389) and [Foundation #30](https://github.com/Alcatraz006/travel-planner/actions/runs/51177895723) on that commit after quota and zero budget checks. Both in progress; final conclusions pending. No extra automatic runs or deployment.

## Threat review disposition
Severity here is a qualitative mock-scope review, not CVSS or production certification.

| Threat | Evidence / mitigation | Disposition |
|---|---|---|
| Mixed credential fallback | Reject any Authorization on fixture cookie paths; valid session remains after rejected mixed logout | Defect fixed; targeted DB #21 passed with six new assertions |
| Cross-owner access / stale write | SQL roles, distinct guest/account scopes, ownership and immutable revision CAS | DB #21 passed |
| CSRF / cookie theft | Exact origin, guest-bound CSRF, fixture custom header, HttpOnly Secure SameSite, expiry | Existing unit + DB #21 passed; real auth integration blocked |
| XSS / share leaks | Escaped reader strings; strict projections, no-store, no-referrer and CSP | Unit, isolated DB and Foundation #30 browser regression passed |
| SSRF / SQL injection | No user-directed fetch; blocked live adapter; scoped IDs + local socket only and SQL fixed templates | Unit and DB #21 passed; production transport not tested |
| Quota exhaustion / lost worker | Atomic reservation, retry limit, conservative settlement, independent fence during races | DB #21 passed |
| Deletion / resurrection | Reauth, revoke, bounded tombstone, independent erase race, resume and expiry | DB #21 passed; actual staging backup/restore still open |
| Log/bundle secret disclosure | Synthetic response/log and client bundle checks; no credential values in output | Targeted checks passed, hosting/proxy logging and exhaustive scanning not verified |
| Dependency/advisory risk | Pinned lockfile, no new deps, frozen install; no external vulnerability registry scan | OPEN before release, no claim of known-vulnerability clearance |
| Device accessibility | WP-09.02 automated snapshot, keyboard and contrast | Automated regression passed; manual audit OPEN (owner-approved mock checkpoint only) |

No critical/high issue was identified as unresolved within the exercised mock assertions, but this cannot establish absence of undiscovered vulnerabilities. Full release is blocked by outstanding security review, dependency advisory check, manual accessibility, restore, live provider and production gates.

## Database verification complete
[Database #21 job](https://github.com/Alcatraz006/travel-planner/actions/runs/51177821389/job/158064187552) SUCCESS at implementation 82fc1e52aabcb66dcab6236e8d42c94816247150; all steps completed. Actual isolated PostgreSQL, socket adapter and separate processes: DB-01–05/default deny, independent lease/stale fence and atomic quota, catalog rights gate, durable admission replay/conflict and 100 read-only polls, manual/auto, route preview, edit lock/cancel, quota settlement, explicit import, share digest/replay/revoke/expiry, concurrent acceptance/CAS, partial acceptance protections, trip delete and account deletion/rollback/resume, recovery sweep and tombstone expiry all passed. The mixed-credential assertions in trip-runtime.ts executed before import and passed; zero mock account fallback on supplied invalid Bearer. No production database or remote SQL was used.

## Final automated mock verification — 23 December 2026 WIB
**Automated mock verification passed; owner checkpoint review pending.** Foundation #30 and Database #21 both succeeded on implementation 82fc1e52aabcb66dcab6236e8d42c94816247150. The intermediate pending statuses above are historical.

| Check | Result |
|---|---|
| [Foundation #30 job](https://github.com/Alcatraz006/travel-planner/actions/runs/51177895723/job/158064439253) | SUCCESS, all steps passed, duration 10m 58s |
| Frozen install / API check | Passed; 24 operations, 52 schemas, 6 embedded examples |
| Lint / TypeScript | Passed |
| Unit | 231/231 across 34 files |
| Production build / client asset review | Passed; 26 assets, 982,479 bytes; zero designated synthetic secret or private server marker matches |
| Review and production loopback HTTP | Passed, production fails closed |
| Production E2E | 36/36, 17.1s |
| Discovery E2E | 90/90, 9.0m; Chromium at mobile/tablet/desktop |
| [Database #21 job](https://github.com/Alcatraz006/travel-planner/actions/runs/51177821389/job/158064187552) | SUCCESS, isolated PostgreSQL and all steps passed |

Single successful Foundation run includes 357 distinct passing test instances (231 unit + 36 production E2E + 90 discovery E2E); additionally Database #21 integration suite passed. Counts are not added to canonical case count. All 79 canonical IDs accounted for: 78 mapped to direct assertions or composed equivalence in the executed suites, DB-22 remains open (disposable restore drill in WP-09.04). No new application changes after tested commit; subsequent commits documentation only. PWA-specific prior verification not rerun. Existing non-blocking deprecation warnings for punycode and Node 20 action versions noted; no dependency upgrade bundled.

Observed after both workflows: GitHub Actions billable USD 0.00; included USD 1.42 / 12.00 compute, 0 / 0.5 GB storage, full discounts. Account budget previously confirmed USD 0 / 0 Usage blocked. No billing settings changed, paid services, live APIs, or deployment.

Mock checkpoint owner approval required; 31/36 accepted until approval, 32/36 (88.9%) thereafter. No known unresolved critical/high finding in exercised mock assertions, not proof of production security or absence of vulnerability. Advisory scan, real hosting/proxy redaction/security, manual assistive technology/non-Chromium, DB-22 restore and production/live authorization remain separate open gates. WP-09.04 not started; load profile, cost thresholds, and RPO/RTO require approval as defined in backlog. Phase 09 not closed.
