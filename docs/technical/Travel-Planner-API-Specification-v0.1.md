# API Specification
## Travel Planner — WP-01.04

| Metadata | Keterangan |
|---|---|
| Versi dokumen | 0.1 |
| Tanggal | 18 Desember 2026 |
| Status | Draft kontrak teknis, untuk review |
| API version | v1 (base /api/v1) |
| OpenAPI | 3.1.0, info.version 0.1.0 |
| Baseline | PRD v0.2; TDD v0.1; System Architecture v0.1; Database Design v0.1 |
| Deliverable | Travel-Planner-OpenAPI-v0.1.yaml — 24 operasi, 19 path, 52 schema |
| Produk | Travel Planner (working title); web responsif + PWA; pilot Bali usulan |

## 0. Executive summary

REST API merupakan Backend-for-Frontend (BFF) dalam modular monolith Next.js. Frontend dan backend berbagi kontrak versioned, bukan akses langsung bebas ke tabel. Catalog, generation, trip revision, share, route preview, guest session, dan account lifecycle dipisahkan sesuai domain. Frontend bisa dikembangkan dengan mock contract; backend kemudian memenuhi kontrak melalui service/repository dan worker.

OpenAPI YAML pendamping adalah **machine-readable API contract** untuk mock server/code generation, Swagger UI compatible tooling, contract test dan review. Dokumen Markdown melengkapi aturan lintas-field, hak akses, state machine, idempotency, provider governance, error semantics dan lifecycle yang tidak cukup dinyatakan dalam JSON Schema. OpenAPI bukan live endpoint, API key atau server deployment. Tidak ada API yang diimplementasikan pada WP-01.04.

## 1. Design standards

| Aspek | Standard |
|---|---|
| Protocol | REST over HTTPS (same-origin app); local development HTTP only |
| Base URL | Relative /api/v1; production domain TBD. No invented server URL |
| Payload | UTF-8 JSON, application/json; method GET/DELETE umumnya tanpa body, exception DELETE account JSON confirmation explicitly specified |
| Naming | kebab-case plural URL resource, camelCase JSON, UUID entity IDs |
| Pagination | opaque cursor, default 20, max 50; stable sort and filter scoped |
| Dates/time | ISO date/date-time; itinerary local minute 0–1440; IANA timezone derived from region server-side |
| Status | HTTP status + stable error code; id-ID message; no stack trace |
| Versioning | Breaking contract -> next major path; additive compatible fields with frontend tolerance; docs version independently |
| Validation | Zod at runtime aligned to OpenAPI; JSON schema + semantic checks; reject unknown request fields, bounds and overlarge payload |
| Caching | Default no-store for v0.1, especially identity/trips/jobs/share/routes; future first-party public caching needs rights and invalidation gate |
| Request tracing | X-Request-ID response, sanitized opaque correlation; no raw request body or token |

Resource IDs are UUID, except external place IDs (opaque provider strings) and share tokens (random capability). Catalog slug for display URL only; use regional UUID for API requests. DTOs do not expose SQL names or user_id input. List response {items,nextCursor}, terminal cursor null. Invalid cursor/filter mismatch 400. Sort regions/destinations deterministic name + ID; trips/revisions/shares newest first plus ID; cursor not authorization, recheck owner and publication on every page.

V1 MVP no payments/AI runtime/Apple Maps/PDF/marketplace; PNG generation client-side with allowed proposal/revision data, no upload API. Body size cap proposed 64 KiB for input (measure and tune); oversized 413. Production requests never accept fixture-only records; fixture server local/CI only.

## 2. Authentication, scope and authorization

### 2.1 Identity mechanisms

| Access | Mechanism | Rule |
|---|---|---|
| Public | no credential | Only published catalog; rate limited |
| Guest | opaque tp_guest HttpOnly Secure SameSite=Lax cookie | Bootstrap POST /guest-sessions; server looks up digest, validates expiry/revoke. Only applicable to guest jobs and authorized route/point requests |
| Account | Authorization: Bearer {Supabase access JWT} | Verify signature, expiry, issuer/audience, and signed subject on server using supported Supabase Auth; no service role key as user credential |
| Guest mutation | Guest cookie + X-CSRF-Token bound to session + exact configured Origin | POST bootstrap needs first-party Origin and abuse guard before issuing cookie; repeat valid session returns 200 |
| Explicit guest import after login | Account Bearer + original live guest cookie + X-CSRF-Token and exact Origin if importing guest proposal | Only selected draft/proposal is imported, not all guest jobs |
| Share recipient | random token in GET /shares/{shareToken} | Capability read-only; no owner or direct database access |

Account Bearer selected as API contract to distinguish account authorization from guest opaque cookie. Next.js/Supabase auth UI/SSR session can use supported SDK; API receives access token, no new password/login endpoint or custom password storage. SDK session handling and refresh contract finalized Phase 02; never persist access token in IndexedDB, logging or generated artifacts. Verify signed token with SDK supported mechanisms and enforce account deletion/revocation; account erase additionally requires recent authenticated re-verification. If Authorization header present but invalid, return 401, do not silently fall back to guest. Guest chip/session may coexist with account; explicit guest proposal import is only exception to account precedence. Scope owner from verified subject, never from body.

Bootstrap no existing CSRF secret required because first-party Origin check is mandatory; returns session expiry and bound CSRF token, never raw opaque cookie token in JSON. CSRF secret derive or store server-side securely; rotation must account for concurrent tabs. Exact origin verified when present on account mutations as defense in depth; disallow permissive CORS, require Origin on guest/import. Invalid Origin/CSRF -> 403. Use same-site cookies; do not rely on SameSite alone. HTTPS only production. SDK verification details [R3].

### 2.2 Role matrix

| Resource | Public | Guest | Account | Share recipient |
|---|---|---|---|---|
| Catalog | read published | same | same | same |
| Point resolve / route live | deny without scope | own approved context | own context | deny |
| Generate/status/cancel | deny | guest scoped | owner scoped | deny |
| Cloud draft/trips/revisions | deny | local device only | owner only | deny |
| Share create/list/revoke | deny | deny | owner only | deny |
| Share read | valid token | valid token | valid token | valid token |
| Delete account | deny | deny | own recently verified identity | deny |

Access denied to another owner's IDs returns generic 404 without confirming existence. Missing/invalid session returns 401. 403 for valid actor but prohibited action/CSRF/origin or policy; no sensitive access details. Supabase RLS remains defense in depth for exposed owner/catalog read; restricted RPC/server service for transactions/private schema. Owner-only checks extend to jobs, nested revisions, live route targets and share links. Admin/operator catalog publication is authorized internal workflow, not public endpoints in v0.1.

## 3. Endpoint inventory (24 operations)

All paths relative to /api/v1. Guest mutation access requires CSRF; account bearer does not need guest CSRF except importing guest job. JSON success body is direct DTO, not extra envelope; error unified envelope §9. All GET/POST responses no-store by default (API-level). API endpoints do not render HTML.

| Method | Path | Access | Success | Purpose |
|---|---|---|---|---|
| GET | /regions | Public | 200 | Search supported/published areas, disambiguation |
| GET | /regions/{regionId} | Public | 200 | Region detail |
| GET | /categories | Public | 200 | Curated active category list |
| GET | /regions/{regionId}/destinations | Public | 200 | Search/filter catalog |
| GET | /destinations/{destinationId} | Public | 200 | Detail, authorized assets, source and schedules |
| POST | /guest-sessions | First-party origin | 201/200 | Bootstrap/recover guest session, cookie + csrf |
| POST | /points/resolve | Account/guest | 200 | Private start/end point resolution, opt-in live lookup |
| POST | /generations | Account/guest | 202/200 | Enqueue/replay generation or edit-validation job |
| GET | /generations/{generationId} | Scoped owner | 200 | Poll status and allowed proposal |
| POST | /generations/{generationId}/cancel | Scoped owner | 200 | Cancel signal / current terminal state |
| GET | /trips | Account | 200 | List own trips |
| POST | /trips | Account | 201/200 | Save selected draf, optional accepted proposal |
| GET | /trips/{tripId} | Owner | 200 | Mutable draft + active accepted revision |
| PATCH | /trips/{tripId} | Owner | 200 | Update title/full draft input with expected version |
| DELETE | /trips/{tripId} | Owner | 204 | Delete and revoke/fence dependent access |
| GET | /trips/{tripId}/revisions | Owner | 200 | Accepted historical versions |
| POST | /trips/{tripId}/revisions | Owner | 201/200 | Accept authorized proposal with CAS |
| GET | /trips/{tripId}/revisions/{revisionId} | Owner | 200 | Read selected accepted version |
| POST | /routes/preview | Account/guest | 200 | Explicit current-day route refresh, runtime display only |
| GET | /trips/{tripId}/shares | Owner | 200 | List share metadata, no token |
| POST | /trips/{tripId}/shares | Owner | 201/200 | Create fixed revision capability |
| DELETE | /trips/{tripId}/shares/{shareId} | Owner | 204 | Revoke capability |
| GET | /shares/{shareToken} | Valid token | 200 | Public read-only projection |
| DELETE | /account | Account, reverified | 204 | Explicit account erase operation |

Earlier TDD endpoint POST /trips/{id}/revisions combined preview and accept. This contract refines it: preview/regen/edit validation uses POST /generations (intent and cloudContext), acceptance uses POST /trips/{id}/revisions. This avoids uncontrolled writes. Share revoke nested under trip to prevent ambiguous OpenAPI routes and enforce ownership. Guest bootstrap/point resolution/route preview/account delete explicitly added to operationalize existing requirements; no scope expansion to payment/admin UI.

## 4. Catalog and input resolve

GET /regions accepts q, limit, cursor; both supported and non-supported published results can be labeled. q optional, normalized and length-bounded. Published Region DTO id/name/slug/parentId/timeZone/countryCode/supported/disambiguation. Unsupported region cannot generate. Catalog publication requires approved sources and data rights. GET /regions/{regionId}/destinations accepts q, categoryId, limit, cursor. Categories response {items} (bounded active taxonomy). Card includes destination ID, categories, name, permitted asset, estimated default visit duration/status. Detail adds venue ID (nullable), curated location label, schedule windows and provenance notice (no private source notes). Data fields not verified display unknown/null, not open all day.

POST /points/resolve request {query,regionId,allowLiveLookup?}; default false when omitted. Search authorized independent venues/region labels first; if live lookup explicitly true and authorized, use limited provider call with cost reservation. Return matches {point,status,displayLabel,source} + warnings; no results [] is valid 200. No raw geocoder payload. Point variants:
- area: user label, unresolved until safe matching.
- venue: internal venueId + label.
- provider_place: authorized external placeId + user-supplied/permitted label, not raw address/coords.
- user_coordinates: user-provided lat/lng valid range and label; optional, no device location automatically sampled.

Start/end resolution required for verified route; unresolved points may produce partial or failed job with actionable warning. Private point excluded from share/visual projection. Provider permission and cost gates mandatory. No generic proxy for arbitrary place lookup/URL.

## 5. Trip input and generation contract

### 5.1 Canonical PlanInput

| Field | Type / range | Rule |
|---|---|---|
| schemaVersion | 1 | schema compatibility |
| regionId | UUID | must supported; server timezone from catalog |
| mode | manual/auto | labels Build My Trip / Plan for Me |
| days | int 1–7 | hard MVP limit |
| startDate | date or null | optional; date-only in region timezone |
| dailyStartMinute / dailyEndMinute | 0..1439 / 1..1440 | end > start; defaults visible UI; numbers in examples synthetic |
| transport | car | initial only |
| pace | relaxed/balanced/packed | defaults UI-disclosed, engine WP-01.05 |
| startPoint/endPoint | Point/null | required resolved for verified routing; draft can incomplete |
| selections | {destinationId,required,priority}[] ≤20 | explicit list, unique ID; preserved on switching |
| requiredIds | UUID[] ≤20 unique | subset of selections; explicit required or lock means priority |
| interests | category UUID[] ≤20 unique | auto; published category IDs |
| locks | {destinationId,dayIndex?,startMinute?,sequenceNo?}[] ≤20 | at least one lock dimension, unique destination; candidate must exist in selection or verified base edit; confirm any unlock |
| excludedIds | UUID[] ≤20 unique | optional auto rejected/explicit removals; disjoint selections/required/locks |

All fields in PlanInput schema required; null/empty arrays express optional input. Client does not submit timezone (replaces illustrative TDD input timezone with server-owned region authority). Persist approved normalized input snapshot. Semantic constraints include explicit union≤20, one selection per destination, required/lock membership, region support, time bounds, date consistency and valid published destinations. Archived explicit ID must be accounted with unavailable reason if it is a valid previous selection; malicious/nonexistent ID 422, no invented destination. Auto selects candidates from real catalog only with max bounded pool; all selections that user retains included or reported, required priority, do not auto-drop or silently add to manual. An empty manual effective selection fails 422 (unless user's explicit edit removes every activity and product allows flexible-only via later ADR; MVP requires ≥1). Auto may be empty selection and use interests or shown general default; shortage -> legitimate partial warning, not hallucination.

### 5.2 Request intent

POST /generations requires Idempotency-Key.
- intent generate: edit=null. cloudContext optional null (unsaved draft) or {tripId,expectedRowVersion,baseRevisionId} (owner, current version and accepted base or null). Cloud context account only. For guest or account without cloud trip, generation creates no cloud trip.
- intent edit: edit={baseGenerationId, desiredItems, removeIds, allowReschedule}. Base must be authorized unexpired ready/partial proposal, or accepted cloud baseRevisionId with context. If local job expired, regenerate from retained snapshot; do not trust arbitrary claimed accepted layout. desiredItems contains destination/dayIndex/sequenceNo/startMinute/visitMinutes. Explicit remove adjusts selections/requiredIds/locks and excluded IDs consistently (confirmation required for locked/required, clear lock and requirement explicitly). Existing candidates are retained/reported, no unrequested auto additions for edit. If allowReschedule=false, requested layout is validated without moving it silently; conflicts yield partial/failure and warnings, not invalid accepted itinerary. allowReschedule=true permits bounded proposals for review within hard locks. A new generation intent may recommend different auto candidates after user requests regeneration; result requires review.
- proposal from edit/regen never overwrites active version. API accepts snapshot to validate and plan, not a client-submitted result as authority. Engine internals and exact priority rules in WP-01.05.

### 5.3 Example manual request (synthetic fixture)

```http
POST /api/v1/generations
Content-Type: application/json
Idempotency-Key: 2eadc221-47e9-4e73-9f23-b6a82a2a9415
Authorization: Bearer <account access token>
```

```json
{
  "intent": "generate",
  "input": {
    "schemaVersion": 1,
    "regionId": "10000000-0000-4000-8000-000000000001",
    "mode": "manual",
    "days": 3,
    "startDate": null,
    "transport": "car",
    "pace": "relaxed",
    "dailyStartMinute": 540,
    "dailyEndMinute": 1200,
    "startPoint": {
      "kind": "venue",
      "venueId": "30000000-0000-4000-8000-000000000001",
      "label": "Kuta — fixture"
    },
    "endPoint": {
      "kind": "venue",
      "venueId": "30000000-0000-4000-8000-000000000001",
      "label": "Kuta — fixture"
    },
    "selections": [
      {"destinationId":"20000000-0000-4000-8000-000000000001","required":true,"priority":1},
      {"destinationId":"20000000-0000-4000-8000-000000000002","required":true,"priority":2},
      {"destinationId":"20000000-0000-4000-8000-000000000003","required":true,"priority":3}
    ],
    "requiredIds": [],
    "interests": [],
    "locks": [],
    "excludedIds": []
  },
  "cloudContext": null,
  "edit": null
}
```

IDs mapping synthetic: region Bali, 3 selected IDs Tanah Lot, Pura Uluwatu, Tari Kecak Uluwatu; venue label Kuta fixture. For auto example use mode auto, selections/requiredIds empty, interests [culture category UUID]. Complete both examples in YAML. Values are test fixture only, no actual coordinates, times, routes or booking confirmation.

### 5.4 Response and state machine

```http
HTTP/1.1 202 Accepted
Location: /api/v1/generations/50000000-0000-4000-8000-000000000001
Cache-Control: no-store
```

```json
{
  "id": "50000000-0000-4000-8000-000000000001",
  "status": "queued",
  "stage": null,
  "createdAt": "2026-12-18T09:00:00Z",
  "expiresAt": "2026-12-18T10:00:00Z",
  "pollAfterMs": 1500,
  "cancelRequested": false,
  "result": null,
  "errorCode": null,
  "cloudContext": null
}
```

Timestamp is UTC. Expiry/poll example is illustrative; server configuration, SLA and TTL not committed. Poll GET /generations/{id}, user may navigate away; polling resumes with scope. 202 means accepted into queue, not completed [R2]. Replayed identical POST returns 200 with same job ID/current status (never second job). Same key different normalized request -> 409. Polling never calls Maps or worker. Client backoff on pollAfterMs and errors; stop terminal/unmount. Timeout/expiry preserve local input and show retry new job after review.

```mermaid
stateDiagram-v2
  [*] --> queued
  queued --> running: claim
  queued --> cancelled: cancel
  running --> queued: lease recovery / bounded retry
  running --> running: stage + heartbeat
  running --> ready: valid permitted proposal
  running --> partial: incomplete validation or unplaced
  running --> failed: no usable permitted proposal
  running --> cancelled: cooperative cancel wins
  ready --> [*]
  partial --> [*]
  failed --> [*]
  cancelled --> [*]
```

Cancel queued immediate; running request sets cancelRequested and returns status until worker/reaper terminal; terminal cancel returns current state. Stale worker fenced; active trip unaffected. Already dispatched call may still be billed. GET expired owned tombstone 410, otherwise generic 404. No indefinite retention of expired job.

### 5.5 Proposal result contract

| Field | Meaning |
|---|---|
| schemaVersion, engineVersion | version for validation |
| status | ready/partial, must match job terminal |
| input | normalized authorized PlanInput |
| timeZone | server destination timezone |
| candidates | ≤20 candidate IDs, name, origin explicit/recommended, required, reasons, visit estimate |
| days | exactly input.days contiguous day rows, date null if unconfirmed, items ordered |
| unplaced | each unplaced candidate exactly once with reason and suggestion |
| warnings | severity info/warning/blocking, code, affected IDs, message/action |
| dataMode | fixture/independent/authorized_provider_assisted |
| routeValidation | verified_estimate/unknown/partial/fixture_only |

Every candidate exactly one scheduled item or unplaced; selected explicit all accounted, no duplicate. Day flexible only when no scheduled activities. item startMinute and visitMinutes imply end = start+duration; sequence monotonic; no overlap; validate window/travel buffers and hard locks. Unknown travel is not zero. "Ready" requires hard feasibility and available approved verification; unknown blocking route/availability, conflict or any explicit unplaced -> partial or failed. Fixture ready means fixture constraints only, never real verified; fixture rejected production. Partial can be accepted only with explicit acknowledgement if no blocking/infeasible scheduled activities (e.g. unplaced reported, route uncertainty warning); a proposed schedule with contradictory time overlap/locked violation cannot be committed even with ack. Revalidation on accept checks current catalog/license and context; if stale require regeneration. This is not a booking or accuracy guarantee.

Example fixture ready output in YAML includes day 1 Tanah Lot; day 2 Pura Uluwatu and Kecak; day 3 flexible. Partial example moves Kecak to unplaced reason ROUTE_UNKNOWN, not silent drop. Actual jam/ETA not verified. JSON does not persist raw route legs, distances or polyline. Live display route separate (§7). No real provider data in fixture.

## 6. Trip persistence, revisions and sharing ownership

### 6.1 Trip create/import

POST /trips account only. Request {clientDraftId,draft:{title,input},generationId,partialAcknowledged}; stable local UUID, Idempotency-Key. generationId=null creates draft-only cloud trip (no active revision). generationId non-null: verify server-owned proposal or live guest cookie and CSRF after login (explicit import). Match normalized PlanInput fingerprint, no trust of arbitrary client result, no fixture in production. Accept partial only as allowed §5.5. If expired/unavailable, user can save draft-only after choosing that option, or regenerate; no automatic import of lost job. Guest draf never auto-uploaded.

If clientDraftId already imported under account, same intent returns existing trip 200, no overwrite; different input with same draft ID returns 409 and UI reviews existing trip. Intentional clone new draft ID. Idempotency recorded operation per owner and fingerprint; durable unique clientDraftId prevents duplicate even after ordinary key TTL. Delete cannot be undone accidentally by stale retry during tombstone window. GET /trips returns summary title, status, activeRevisionId, rowVersion, updatedAt; GET individual returns draft input and active Revision or null. Historical revision includes titleSnapshot and immutable proposal. Datastore private.

### 6.2 Patch draft and accept revision

PATCH /trips/{tripId}: {expectedRowVersion,title?,input?}, require at least one changed field. input full replacement normalized; mode switch keeps selections unless explicit changes; region immutable, create new trip for different region. Increment rowVersion transactionally; no active revision modification. Draft preferences may differ from accepted revision; UI labels unsaved draft vs active revision.

POST /trips/{tripId}/revisions: {generationId,expectedRowVersion,baseRevisionId,partialAcknowledged}. Generation must be actor/account owned and bound to matching cloudContext. A job for unsaved local draft is imported through POST /trips, not accepted into arbitrary existing trip. Matching row version and base checked against active pointer (null allowed on first revision). Atomic insert revision+children, update active pointer and rowVersion. No revision creation on preview, failed retry or cancel. Replay same accepted operation returns original revision metadata, no duplicate; version conflict 409, UI fetches current trip and prompts rebase/regenerate; don't retry against new version silently. GET revision list returns accepted immutable versions; individual read checks same trip + owner and current field rights, withheld fields must not be leaked. If rights no longer allow projection, return 403 DATA_RIGHTS_BLOCKED and safe recovery without raw data.

DELETE /trips/{id} owner, idempotent. Cancel/fence jobs, revoke shares, remove dependent records and private inputs, no resurrection. Replay returns 204 within authenticated operation record TTL; inaccessible IDs generic 404. 204 no body.

### 6.3 Edit sequence

```mermaid
sequenceDiagram
  actor U as User
  participant W as Web/PWA
  participant A as API
  participant J as Job worker
  participant D as Database
  U->>W: Edit day/sequence or lock
  W->>A: POST generations (intent edit + base)
  A->>D: Enqueue scoped snapshot
  A-->>W: 202 + job id
  J->>D: Claim and finalize permitted proposal
  W->>A: GET generation
  A-->>W: Proposal + warnings
  alt user rejects or conflict
    W-->>U: Active plan unchanged
  else user accepts cloud revision
    W->>A: POST trip revisions (expected version)
    A->>D: Atomic validate and commit
    D-->>A: New revision or conflict
    A-->>W: 201 or 409
  end
```

Guest local acceptance stores permitted proposal in IndexedDB, not cloud mutation. Proposal expires but retained local input can regenerate. Do not silently sync or merge stale local guest state into account.

## 7. Route preview, navigation and provider policy

POST /routes/preview request {target:{kind:"proposal",generationId} OR {kind:"revision",tripId,revisionId},dayIndex:1..7}. Scope check: owned/unexpired proposal or account-owned accepted revision. Server derives stops, sequence and start/end from authorized canonical proposal or revision, not arbitrary client waypoint URL or provider credential. No public generic Routes proxy. For flexible day with no stops return not_needed, legs=[] and appropriate route link null. Day index outside plan 422. 
Response status estimated/partial/unavailable/not_needed/fixture_only; stops include private labels and permitted Google navigation URLs to owned client only; legs include optional durationSeconds/distanceMeters/encodedPolyline/estimatedAt status. Unknown has null durations, not fake zero. Stop sequence start index 0, activities 1..n, end n+1; if unresolved still represent logical stop with navigationUrl null. Day link generated only if allowable supported stop count, fallback per destination/segment. Links are HTTPS to www.google.com/maps/..., not user-controlled redirects. UI loads route only on explicit map/refresh action (initial map open permitted one request) and does not re-fetch on poll/rerender. Google Maps JS browser key separately restricted. 
Provider content/ETA/polyline only in authorized runtime DTO, no-store/in-memory for display, never IndexedDB, share, poster, raw DB/logs by default. If not enough authorization for derived durable scheduling output, engine uses independent authorized route data and Google for display/navigation only; if neither, no verified status. Field masks, appropriate attribution, approved source rights and quota gate before live provider requests [R4]. Fixture-only estimates visibly synthetic and production forbidden.

**Live request idempotency distinction:** point resolution and route preview may resolve paid provider calls. Each explicit action includes key. Atomic unique request-admission marker in private quota ledger derived from scope + operation + key; reservation attempt keys for each authorized SKU/retry. Same key after admission returns 409 LIVE_REPLAY_NOT_AVAILABLE (including simultaneous request); no raw output cached or replayed. User may explicitly refresh with new key if desired and budget available. If no admission occurred because validation or quota denial, safe retry can be evaluated; no automatic paid retry from UI. Worker internal bounded retry separate. Database WP-01.03 ledger already has unique attempt_key, use admission metric to enforce marker and retention covering retry window; no new provider payload table. If needed physical migration adds explicit marker columns after DB review, not silently. Browser map load quotas handled separately via Google restricted project/keys and monitoring.

## 8. Sharing and account deletion

POST /trips/{tripId}/shares owner, idempotent, request {revisionId,expiresAt,includeTimes}. Revision must belong to trip and already accepted. Expiry null only if policy allows. Generate random high entropy token, store hash; response {share:{id,revisionId,status,createdAt,expiresAt},url,replayed}. Raw URL only first 201; 200 replay url null and replayed true, no plaintext token stored or regenerated. Owner UI may revoke/create new link deliberately if response lost. List metadata never includes URL/token. 
Public GET /shares/{shareToken} checks digest, active/nonexpired and rights every read, returns sanitized fixed revision: title snapshot, regionName, day indices, authorized destination names, sequence and optional relative planned times/duration when allowed, isPartial and generic notice. No actual trip dates, private start/end, user email, owner ID, region coordinates, internal destination/revision IDs, private warnings or raw Google output. IncludeTimes false -> null time fields. Never automatically changes previously issued share when active trip changes. Revoke via DELETE /trips/{tripId}/shares/{shareId}; invalid/expired/revoked generic 404 on public read. Frontend /share/{token} renders projection; browser/cache/analytics strip tokens; cache-control no-store, X-Robots-Tag noindex,nofollow, Referrer-Policy no-referrer delivered also on error and share HTML. No third-party script exposing token. Revocation cannot retract recipient screenshots/PNG or forwarded copy already read.

DELETE /account explicit confirm=true, recently reauthenticated account (verification method SDK integration Phase 02), no automatic destructive side effects on logout. Revoke shares, cancel/fence jobs, delete private payload and trips according to approved retention, unlink quota ledger as permitted, delete Supabase identity. 204 only completed; temporary failure 503 with safe state and retry path (multi-step erase resumable; access blocked once deletion starts). Do not promise instant backup purge. Implement secure internal deletion workflow/checkpoints separately in Phase 02; if DB design needs additional deletion marker, review WP-01.03 migration first. Subsequent expired account credential returns 401; no account recreation. Account auth/login/reset/logout handled by Supabase SDK, not duplicate API routes.

## 9. HTTP status, application error codes and idempotency

| HTTP | Stable example code | Client action |
|---|---|---|
| 200 | — | Read/update/status/replay allowed |
| 201 | — | Created, Location for trip/revision where appropriate |
| 202 | — | Job queued; poll Location/job ID |
| 204 | — | No body, operation completed |
| 400 | MALFORMED_REQUEST / INVALID_CURSOR | Fix serialization/filter |
| 401 | AUTH_REQUIRED / SESSION_EXPIRED | Account login/guest bootstrap, retain draft |
| 403 | CSRF_INVALID / ORIGIN_DENIED / REAUTH_REQUIRED / DATA_RIGHTS_BLOCKED | Safe re-auth or show unavailable; don't blindly retry |
| 404 | RESOURCE_NOT_FOUND | Generic; foreign ID, share revoked/expired, missing |
| 409 | IDEMPOTENCY_MISMATCH / REVISION_CONFLICT / DRAFT_ALREADY_IMPORTED / LIVE_REPLAY_NOT_AVAILABLE | Review conflict; do not auto-overwrite/rebill |
| 410 | GENERATION_EXPIRED | Only previously owned job tombstone; regenerate |
| 413 | PAYLOAD_TOO_LARGE | Reduce data, preserve selections |
| 422 | VALIDATION_FAILED / UNSUPPORTED_REGION / INVALID_SELECTION / PARTIAL_ACK_REQUIRED / PROPOSAL_NOT_ACCEPTABLE | Show field/reason, return to setup/review |
| 429 | RATE_LIMITED / QUOTA_EXHAUSTED | Use Retry-After if provided; preserve draft; no paywall |
| 503 | SERVICE_UNAVAILABLE / PROVIDER_UNAVAILABLE / QUOTA_STORE_UNAVAILABLE / DELETION_IN_PROGRESS | Bounded retry after backoff; no unbounded paid call |
| 500 | INTERNAL_ERROR | Show generic request ID; don't leak internal payload |

Example error:
```json
{
  "error": {
    "code": "REVISION_CONFLICT",
    "message": "Perjalanan telah diperbarui. Muat ulang sebelum menerima perubahan.",
    "requestId": "req-fixture-001",
    "details": [
      {"field":"expectedRowVersion","code":"STALE_VERSION","message":"Versi perjalanan sudah berubah."}
    ]
  }
}
```
No stack/credential/raw provider data/PII. Known 429/503 may return Retry-After seconds; unknown budget reset omit. 204 has no body. Error codes in table are initial stable semantic set, schema accepts bounded additional codes for compatible expansion; frontend has generic fallback. Worker terminal failed uses job DTO status failed with errorCode (HTTP 200 for successful status read), not polling 500. Partial errors recorded in proposal warnings rather than HTTP error.

### 9.1 Idempotency rules

| Mutation | Rule |
|---|---|
| POST generations | scoped unique key+canonical normalized request fingerprint; same request -> same job, different -> 409 |
| POST trips | owner+operation+key; stable clientDraftId UQ prevents duplicates beyond key TTL; differing draft -> review conflict |
| PATCH trips | same key/result replay prior authorized operation metadata; no re-application; new edit uses new key and current version |
| POST revisions | owner+operation key; proposal + CAS accepted once per operation; same key replay old committed revision if still authorized |
| POST shares | one token issuance; replay metadata only (no plaintext) |
| DELETE trips/share | replay safe no-op 204 for known owned completed operation; never reveal foreign objects |
| POST point/route preview | per-scope request admission marker; duplicates 409 with no repeat provider charge by app; no raw provider response persistence |
| POST guest-sessions | recover existing valid cookie; rate limit bootstrap |
| POST cancel | state transition idempotent, terminal state unchanged |
| DELETE account | resumable explicit cleanup; after identity invalid no authenticated replay; 401 normal |

X-Idempotent-Replay response header true denotes a replay (omitted/false for new operations). Idempotency-Key length 16–128 safe ASCII, use client-generated UUID v4. Canonical fingerprint includes normalized body, path/resource ID, operation and scope; do not compare arbitrary JSON key ordering. Key uniqueness per owner/guest/op. Same normalized fingerprint keys across operations must not collide. Retention covers intended retry window, configurable before beta. On uncertain database write client queries status using same key/ID, not new automatic mutation. For replay of prior trip patch after subsequent mutations, return current authorized representation and replay indication in behavior (no old state rollback; if resource deleted 404/204 as relevant). Never return private result after actor/access changed.

## 10. Rate limiting and execution lifecycle

| Area | Control |
|---|---|
| Public discovery | bounded query/page size, per actor/network abuse signals, no paid API implicitly on catalog search |
| Guest bootstrap | bounded per origin/session/network signal, challenge only if policy, TTL configurable |
| Request admission | atomic global/per actor/job caps; hard limits for input, pair batches, retries |
| Live provider attempts | reserve worst-case units per SKU + global/actor/job bucket before dispatch; separate retry reserve |
| Poll/cancel | cheap DB read/state transition, backoff; no provider work |
| Worker | lease/fence, deadline, bounded continuous retries, no lock across network |
| Cost visibility | metrics stage, usage units, latency, provider code; no source payload or location logs |

Final numbers depend approved monthly budget, provider tiers and runner. Use quota DB scheme WP-01.03. 429 not paywall; UI keeps draft and shows retry when possible. Service unavailable prevents uncertain billable calls (fail closed if ledger unavailable). Provider uncertain/dispatched calls may be billed; conservative accounting and idempotent settlement. Worker does not guarantee exactly-once Google charge. Target p95 search≤3s, generation≤30s, success≥95% (TDD pilot goals not measured). Queue latency included. Browser Maps JS quota/credentials separate from BFF. No cost incurred by this API design.

## 11. Frontend integration map

| UI screen / action | API | Local/offline behavior |
|---|---|---|
| Home/search region | GET regions | App shell; no live lookup offline |
| Explore/filter/detail | GET region, categories, destinations, detail | Only authorized cache policy; baseline online |
| Select & setup | local PlanInput in IndexedDB | local edit, no cloud by default |
| Point picker | POST points/resolve | private label can remain unresolved offline; no paid call |
| Generate/edit/regen | POST generations | online, local snapshot survives |
| Generating | GET/cancel generation | reconnect resumes scope/ID; stop polls |
| Result/analysis | generation result / GET trip/revision | allowed local proposal if available; unknown labels |
| Map | POST routes/preview | online only; map URL direct when known |
| Visual | Canvas via allowed projection | local template, safe fields and assets; no provider cache |
| Save/List | POST/GET trips, PATCH draft | login required for cloud, no auto-sync offline |
| Revisions | GET/POST revisions | online CAS; old version retained |
| Share | POST/GET shares, revoke | explicit authenticated action; read-only public HTML from token GET |
| Account deletion | DELETE account | verified session and explicit confirmation |

PNG template Journal/Minimal uses allowed projection like public share with intentionally selected safe fields; private start/end/hotel not exported by default. Rights withdrawal affects subsequent online output: offline export only from approved own assets/data whose license policy explicitly permits offline use; otherwise prompt reconnect. PWA doesn't promise offline API. Error/empty/loading states based actual API state, not fake progress percentage.

## 12. Safety, privacy and data governance

- Authentication and ownership on **every** trip/job/revision/route/share access, including nested resource IDs. API validation + RLS/grants. No arbitrary service role proxy or public internal tables.
- Whitelist JSON fields, bound numeric/array/text size, reject unexpected fields, escape server/client output. No generic user URL fetching; fixed provider host; external nav URL generation allowlist.
- CORS same origin, guest CSRF + secure cookie, verified account access token. Redact Auth headers, cookie, CSRF, share token path, input payloads, precise coordinates, provider raw responses. CSP tested with Maps. CDN no-store on private/share/live API; SW no cache.
- Rights per attribute/derived output, approved first-party sources and Google Place ID reference only as permitted. No provider caching/redistribution/reconstruction/export unless explicit agreement supports it [R4]. Policy review before any live deployment.
- Share projection strict whitelist plus current source eligibility; no public private address/location; links capability transferable; revoke future access only.
- Deletion/retention, account recovery, auth provider delivery, Worker role and hosting remain Phase 02/07 implementation gates. Test OWASP-style broken object authorization, CSRF, XSS, resource abuse and key leakage. Do not claim secure/compliant until tested.

## 13. Contract and integration test plan

| ID | Test | Expected |
|---|---|---|
| API-01 | Search region ambiguity, empty q/filter | supported/disambiguation and valid empty list |
| API-02 | Catalog draft/unlicensed data | suppressed, no raw provider fields |
| API-03 | Cursor wrong filter, invalid UUID, malformed JSON | 400/422 according to validation layer |
| API-04 | Guest bootstrap Origin invalid, expired token, CSRF absent | 403/401; no leaking session |
| API-05 | Manual 3-day fixture | 3 unique chosen candidates scheduled/accounted; flexible day |
| API-06 | Auto interest fixture, no desired IDs | plausible known catalog, reason codes, no fabricated places |
| API-07 | required/lock conflict, unknown route, invalid duration | proper 422/partial/failed; no zero unknown or silent drop |
| API-08 | POST generation same key and same/different body | same job/current state vs 409 |
| API-09 | Poll 100 times | no new generation/provider call |
| API-10 | Concurrent generation and quota reservation, worker restart | no double admitted same job; fences, bounded uncertain charges |
| API-11 | Cancel queued/running/terminal | appropriate status; active revision remains |
| API-12 | Guest G1 reads/cancels G2; A reads B | generic 404; missing token 401 |
| API-13 | Account imports own guest proposal after login | original live guest cookie+CSRF and input match required; no auto import |
| API-14 | clientDraftId duplicate, lost response, payload mismatch | no duplicate; review conflict and no overwrite |
| API-15 | Patch stale version / parallel accept | 409; one active pointer |
| API-16 | Edit reject/cancel and lock constraints | previous accepted stays; invalid proposal not committed |
| API-17 | Unauthorized job linked to wrong trip / expired | 404/409/410 as appropriate, reject |
| API-18 | Partial accept without ack or blocking invalid schedule | 422; allowed partial acknowledged only |
| API-19 | Explicit route preview for arbitrary invalid target / repeated key | deny/409 no raw cache or duplicate admission |
| API-20 | Unknown travel & flexible day | null ETA, no fabricated nav links, not_needed |
| API-21 | Share replay token not returned; expired/revoke | no duplicate link; generic 404, no-store |
| API-22 | Share/PNG field audit | no private start/end/address, dates, owner ID/raw payload; rights gate |
| API-23 | Delete trip during job / revoke links / future retry | no resurrection; fence; 204 or safe replay |
| API-24 | Delete account reauth fails | 403; explicit confirmed revoke/cleanup, no automatic erase |
| API-25 | Fixture mode on production | fail closed; no fixture marked real |
| API-26 | JSON schema and semantic branch validation | all examples pass structural; cross-field constraints tested separately |

Validation performed in WP-01.04: YAML parsed and round-tripped, all internal $ref resolved, unique operation IDs, path variables match required path params, all 52 Schema Objects checked with JSON Schema Draft 2020-12, six embedded examples validated with format checker, and six negative shape tests rejected as expected (invalid days, mode, transport, minute bound, unknown ownerId, missing selections). These checks do not constitute a full external OpenAPI validator run, mock server execution or real API/integration testing. Run full OpenAPI lint/validator, mock server/Swagger review, generated types contract, runtime semantic/negative tests and integration with PostgreSQL/Supabase in Phase 02+; provider smoke only after cost/license gate.

## 14. Requirement traceability

| P0 FR | API coverage |
|---|---|
| FR-01–03 | regions/categories/destinations reads |
| FR-04–05 | PlanInput, IndexedDB, point resolve, draft import/patch |
| FR-06–08 | generation, proposal, route preview, day/order |
| FR-09 | intent edit, preview, accept and CAS |
| FR-10 | route stop/day external Maps URL fallback |
| FR-11 | allowed revision/proposal projection, local PNG renderer |
| FR-12 | share create/read/list/revoke; local PNG export |
| FR-13 | guest bootstrap/local draft, account trips/revisions/delete |
| FR-14 | warnings, candidate reasons and unplaced |
| FR-19–20 | manual/auto input, same generation schema, mode preservation |
| FR-21 | explicit online status, PWA local draft, quota limits free core |

FR-15–18 remain P1/P2 per PRD. New port/API features that materially change product scope need ADR review, not automatic additions.

## 15. Open questions and handoff

| Topic | Recommendation / gate |
|---|---|
| Account SDK / login | Bearer BFF, supported Supabase session/token handling, minimal auth method + email delivery, reauth proof and revoke policy; Phase 02 |
| Guest expiry and job TTL | short time-limited scope; set exact policy/retry retention before beta |
| Input defaults & scheduling reason enum | bounded disclosed values; WP-01.05 engine spec |
| Provider rights & SKU budgets | approve durable derived output and map/route use, global/actor/job caps before live |
| Live request marker | use quota ledger admission key and retention; verify physical schema in Phase 02 |
| Erasure workflow | resumable gated internal implementation; approved retention/backup policy |
| Error/lint/contract tooling | select validator/codegen/mocker and pin versions; Phase 02 |
| Production host/URL | unresolved; relative /api/v1 and no deployment here |

**WP-01.04 Definition of Done (design):** endpoint inventory, identity/security, request/response DTO schemas, state/cancel/replay, draft/accept/share, live routing and cost controls, error codes, examples, validation test plan and machine-readable OpenAPI. Draft ready for review; not running API. Next WP-01.05 Itinerary Engine Specification formalizes candidate scoring, group/route cost budget, time windows, locks, unknowns, partial reason codes, hard/soft objective, constraints, fixtures and test cases.

## 16. References

Project: PRD v0.2 §§7–14; TDD v0.1 §§5–12; System Architecture v0.1 §§6–10; Database Design v0.1 §§4–13.

Official documentation checked 18 December 2026:
- R1 OpenAPI Specification: https://spec.openapis.org/oas/
- R2 HTTP Semantics (RFC 9110): https://datatracker.ietf.org/doc/html/rfc9110
- R3 Supabase SSR Auth: https://supabase.com/docs/guides/auth/server-side/creating-a-client
- R4 Google Routes API policies: https://developers.google.com/maps/documentation/routes/policies

Review versions and the terms relevant to the billing account before implementation. No license, budget, credentials or production infrastructure approved by WP-01.04.
