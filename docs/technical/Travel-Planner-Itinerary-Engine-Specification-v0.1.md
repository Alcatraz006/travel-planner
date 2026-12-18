# Itinerary Engine Specification
## Travel Planner — WP-01.05

| Metadata | Keterangan |
|---|---|
| Versi | 0.1 |
| Tanggal | 18 Desember 2026 |
| Status | Draft algorithm contract untuk review |
| Baseline | PRD v0.2; TDD v0.1; System Architecture v0.1; Database Design v0.1; API Specification v0.1; OpenAPI v0.1 |
| Engine version (usulan) | rule-engine-v0.1 |
| Pendamping | Travel-Planner-Itinerary-Engine-Fixtures-v0.1.json |
| Scope | Build My Trip dan Plan for Me; Indonesia, pilot Bali usulan |

## 0. Executive summary

Itinerary Engine adalah domain TypeScript murni yang mengubah input perjalanan menjadi proposal itinerary deterministik berdasarkan katalog yang sah, time windows, pilihan eksplisit, locks, dan travel costs yang boleh digunakan. Dua mode berbeda pada pemilihan kandidat; keduanya memakai engine penjadwalan yang sama. Dipilih **rule-based recommendation + geographic affinity/clustering + constrained insertion + bounded local improvement**. Tidak menggunakan LLM, solver eksak, atau klaim optimum global. Travel data acquisition dilakukan worker di luar pure engine melalui RouteProvider port. Integrasi Google live hanya setelah review izin, kuota dan keamanan.

Engine menghasilkan draft yang dapat ditinjau dan diterima secara terpisah. Setiap pilihan eksplisit yang valid dicatat tepat sekali: dijadwalkan atau belum terjadwal dengan alasan. Tidak diam-diam mengganti destinasi, waktu acara, durasi atau lock. Data unknown tetap unknown. Blueprint ini adalah spesifikasi teknis dan fixture test oracle, **bukan engine yang sudah diimplementasikan**. Angka konfigurasi merupakan usulan untuk benchmark pilot, bukan jaminan jadwal, anggaran atau kontrak biaya.

## 1. Tujuan, scope dan boundaries

| Driver | Requirement |
|---|---|
| FR-04–05 | Simpan pilihan/preferensi; 1–7 hari; mobil; tanggal opsional |
| FR-06–07 | Shared algorithm; constraints; urutan perjalanan; semua pilihan eksplisit tercatat |
| FR-08 | Timeline dan peta konsisten; durasi kunjungan ≠ waktu tempuh |
| FR-09,14 | Edit/lock, regenerasi, analisis, konflik, unknown dan hari kosong |
| FR-10–13 | Proposal dikonsumsi modul navigasi, visual, save dan share; data berizin |
| FR-19–20 | Kedua mode independen; katalog nyata dan alasan rekomendasi |
| FR-21 | Gratis, bounded provider calls, draf lokal; tidak menjanjikan live generation offline |

Non-goals: exact optimum TSP, realtime GPS/traffic replanning, reservasi/booking, biaya komprehensif, selain car, multi-region, multi-hotel/per-day start end, generic AI recommendations, AI artwork. MVP menggunakan titik mulai/akhir harian sama sebagaimana input.

## 2. Architecture

~~~mermaid
flowchart TD
  A["POST generations - validate scope/input"] --> B["Private job snapshot and quota admission"]
  B --> C["Worker / application orchestration"]
  C --> D["Authorized catalog and windows"]
  D --> E{"Mode / intent"}
  E -->|Manual| M["All explicit choices"]
  E -->|Auto| N["Rank real candidates + explicit choices"]
  E -->|Edit| X["Verified base and approved changes"]
  M --> K["Normalize venues, locks, affinity"]
  N --> K
  X --> K
  K --> R["Route pair acquisition plan"]
  R --> P["Quota-controlled RouteProvider"]
  P --> G["Permitted directed cost graph"]
  G --> H["Constrained insertion"]
  H --> I["Bounded local improvement"]
  I --> V["Independent validation + rights projection"]
  V --> S{"Outcome"}
  S -->|Feasible| READY["READY"]
  S -->|Incomplete| PART["PARTIAL + reasons"]
  S -->|No safe proposal| FAIL["FAILED / CANCELLED"]
  READY --> REV["User review - explicit acceptance"]
  PART --> REV
~~~

| Component proposal | Responsibilities | Side effects |
|---|---|---|
| domain/itinerary/input.ts | Semantic input and lock validation | none |
| domain/recommendation/rank.ts | selection, ranking factors | none |
| domain/itinerary/normalize.ts | venues, windows, durations | none |
| domain/itinerary/affinity.ts | authorized geographic affinity | none |
| domain/itinerary/schedule.ts | simulate day, travel, meal, check-in, return | none |
| domain/itinerary/insert.ts | constrained insertion | none |
| domain/itinerary/improve.ts | move, swap, reverse, repair | none |
| domain/itinerary/validate.ts | independent final invariants | none |
| domain/itinerary/reasons.ts | warning/reason codes | none |
| server/services/generation | orchestration, auth, quota, result projection | IO through ports |
| server/providers/route | cost graph acquisition and validity | restricted provider IO |
| server/jobs/worker | claim/lease/fence, cancel, finalize | private DB |

Domain tidak mengimpor React, HTTP, DB, secrets, Math.random atau current wall clock. Orchestrator injects asOf, versioned config, permitted catalog dan directed graph. Pure computation menggunakan bounded operations; worker memeriksa deadline/cancel antara batch, bukan domain membaca clock. Untuk input, snapshot, config dan graph sama, output normalized sama; interrupted job harus menunjukkan ketidaklengkapan.

## 3. Domain contracts

API authority: OpenAPI v0.1 PlanInput, GenerationRequest, Proposal, Generation. Internal model di bawah tidak menambah DTO public secara diam-diam.

| Model | Fields / semantics |
|---|---|
| PlanInput | regionId, mode, days 1–7, startDate/null, dailyStart/EndMinute, transport car, pace, start/end Point/null, selections, requiredIds, interests, locks, excludedIds, schemaVersion=1 |
| GenerationRequest | intent generate/edit, input, cloudContext null/trip+base+version, edit null/base+desiredItems+removeIds+allowReschedule |
| AuthorizedCatalogSnapshot | supported region and IANA TZ, published candidates, approved categories, venue/area, sources/provenance, windows, default visit duration/status |
| Candidate | destinationId, origin, required, priority, original index, categories, venue, allowed name, visit estimate, windows, locks, reasons |
| TravelGraph | directed pair + mode + context → cost (durationSeconds or unknown, quality, validity, permission) |
| DaySimulation | internal dayIndex/date, start/end window, ordered visits, depart/return, travel, waits, breaks, check-in, transfer buffers |
| Proposal | API schema: status ready/partial, input, timezone, candidates, days, unplaced, warnings, engineVersion/schemaVersion/dataMode/routeValidation |
| Worker result | queued/running/ready/partial/failed/cancelled; allowed projection only |

Directed graph keys physical resolved venue/point, not destination ID. Several activities can share venue but remain distinct candidate IDs. No raw graph, provider payload, polyline, distance/ETA or unauthorized derivative persisted. Internal timeline is computational evidence, public API v0.1 only contains planned visit times; route DTO live separately.

### 3.1 Semantic validation

- Region supported/published, server authoritative timezone (Bali Asia/Makassar). Daily window half-open [start,end), 0 ≤ start < end ≤ 1440. Date local; dayIndex date=startDate+(d−1) calendar days, no browser TZ conversion. Date-null no weekday assignment. DST ambiguous wall time require verified interpretation or unknown; no silent shift.
- ≤20 retained explicit IDs unique. RequiredIds subset selections, excludedIds disjoint selection/required/locks. Unique lock per destination with at least one day/start/sequence dimension in range; lock target selected or verified base when edit.
- Manual ≥1 explicit; auto empty allowed; all retained selections explicit whether required=false or true. Invalid/unrecognized ID 422; legitimate archived prior selection accounted as unavailable. Category IDs verified. No fabricated destination.
- Edit verifies authorized unexpired baseGenerationId, or cloud accepted base and expected rowVersion. Explicit removeIds must correspond to approved user intent: cannot silently drop locked/required; clear lock/required with confirmation. A stale base returns conflict, not overwrite.
- Start/end nullable in draf but unresolved ⇒ no verified route. Unknown cost never zero.
- Input semantically invalid → 422 (scope/version 404/409 as API). Valid but infeasible → partial/failure with reasons.

### 3.2 Time

Integer minute local and half-open intervals. 1440 is end exclusive only. Visit interval [start,start+visitMinutes). Positive duration retained exactly, no heuristic shortening to fit. Convert positive travel seconds ceil to minutes. Check-in, lunch and transfer buffers occupy time separately. No actual activity crossing midnight. Dates/jam opening/slot estimates explicitly labeled.

## 4. Config v0.1 (usulan numerik)

Defaults visible to user and editable; selected daily window overrides default. Pace is soft max-visit target, not hidden cap that deletes explicit choices.

| Parameter | Relaxed | Balanced | Packed |
|---|---:|---:|---:|
| Default daily window | 09:00–20:00 | 08:00–20:00 | 08:00–21:00 |
| Soft visits/day target | 3 | 4 | 5 |
| Transfer buffer distinct venue | 10 min | 8 min | 5 min |
| Same authorized venue transfer | 5 min | 5 min | 5 min |
| Lunch reserve | 45 min | 45 min | 30 min |
| Fixed event check-in fallback, if no verified lead time | 15 min | 15 min | 15 min |

Lunch reserve in 11:30–14:30 for a nonempty day whose window covers 12:00–13:30; choose contiguous stationary break in intersection. Shorter window advisory only. Can reserve at origin before departure or permitted stationary gap; no assumption actual restaurant exists. Cannot overlap road, transfer, event check-in or visit. Empty day no routing/mandatory meal. User-specific break customization not in DTO v0.1; future approved contract extension if needed.

| Limit | Draft default |
|---|---|
| Days / final candidate pool | 7 / 20 incl all explicit |
| Auto pre-rank | up to 200 optional candidates through stable supported-region/rights/interest query; explicit separately |
| Affinity neighbors | 3 nearest per venue where own coords permitted |
| Insertion evaluation budget | 8,000 altered-day simulations total |
| Local search evaluation budget | 2,000 simulations total |
| Local search passes | 3 |
| Repair after verification | 2 within total budgets |
| Matrix elements per generation incl retries | max 64 technical upper cap proposal, not spending authorization |
| Final verification reserve | up to 27 logical legs within cap (visited n + nonempty days D) |
| Provider retry | at most 1 transient retry per attempted batch within budget/deadline; no automatic retry for quota/permission/validation |
| Worker total | p95 ≤30s target includes queue+execution, not SLA; actual deadline measured/tuned |
| Guest/job TTL, global/user/SKU limits | configurable; pending owner approval |

A full 22×22 star+all-pairs (including diagonal) for max 20 destinations plus distinct start/end can charge 484 elements. Matrix billed origin×destination, Compute Routes per request [R1]. Actual lower authorized cap wins. Final verification no mandatory double call if permitted estimate still usable. Live route preview separate explicit on-demand, no generation polling billable work.

## 5. Candidate selection and recommendation

### 5.1 Manual / Build My Trip

Keep every explicit selection. Rank locked targets first, required first, explicit first; explicit priority 1 highest, 2…20 next, 0 unspecified last; scarcity then stable input index and UUID. All explicit are owed an outcome regardless of required flag. Unavailable previous destination safe generic label and reason, never fake name or delete it. No automatically adding optional destinations; empty days flexible. User can request suggestion/add then generate reviewed new candidate set. 

### 5.2 Auto / Plan for Me

Retain explicit and locked choices; optional candidates only published approved within supported region coverage, not excluded/duplicate/withdrawn, known closed-for-all-days excluded. Known event with no verifiable occurrence cannot schedule; normal unknown hours tentative later. Missing venue/duration can be pruned optional before proposed list, but explicit assigned unavailable reason. Filter/shortlist before paid route queries. No scraping ratings/trends.

Deterministic optional score out of 100, not probability or empirical quality metric:

| Factor | Points | Rule |
|---|---:|---|
| Interest | 30 | if interests nonempty floor(30 × distinct matched / max(1,min(number interests, number candidate categories))); clamp 0..30. Empty default neutral 15 |
| Window | 25 | known suitable window 25, uncertain recurring 10, impossible 0 and optional exclude |
| Geographic affinity | 20 | same confirmed venue 20, same approved area 15, permitted own coords ≤10 km 10, ≤30 km 5, else 0; compare nearest retained or start |
| Diversity | 15 | any not-yet-represented category 15, otherwise 0 |
| Data confidence | 10 | authorized known location/duration and current source 10; approved estimate/unknown 5; no permission exclude |

Max applicable geographic factor only, don't stack. Use unique category set. Recompute diversity/affinity after each selection. Stable score DESC, scarcity feasible days ASC, UUID ASC. Show actual positive factors as reason codes (do not claim interest match when empty). No condition uses raw Google data unless specifically licensed for such purpose.

Pool size target = max(explicit count, min(20, days×paceTarget)); all explicit retained. Nonempty interests: default do not auto-fill unrelated nonmatching optional candidates; shortage warning and optional user-directed alternatives. General default when no interests. Time/capacity filter conservative. Optional pruned prior to final pool aren't candidates proposed; aggregate shortage reason. Each **final** pool candidate must scheduled/unplaced exactly once, no hidden drop after scheduling. Auto edit retains verified base set + approved changes, not rerank/new additions unless user explicitly regenerate.

### 5.3 Initial reason vocabulary

| Category | Codes |
|---|---|
| Explicit | USER_SELECTED, USER_REQUIRED, USER_LOCKED |
| Recommendation | INTEREST_MATCH, GENERAL_DEFAULT, WINDOW_MATCH, SAME_VENUE, SAME_AREA, NEARBY_AFFINITY, CATEGORY_DIVERSITY, VERIFIED_CATALOG |
| Allocation | GROUPED_NEARBY, RETURN_TO_START, EARLY_DAY_TIE, FLEXIBLE_DAY |
| Unplaced | DESTINATION_UNAVAILABLE, DATA_RIGHTS_BLOCKED, VENUE_UNRESOLVED, DURATION_UNKNOWN, EVENT_SLOT_UNKNOWN, CLOSED_WINDOW, WINDOW_TOO_SHORT, TIME_CONFLICT, LOCK_CONFLICT, ROUTE_UNKNOWN, ROUTE_UNREACHABLE, ROUTE_BUDGET_EXHAUSTED, DAY_CAPACITY, SEARCH_LIMIT |
| Warnings | DATE_UNSPECIFIED, AVAILABILITY_UNVERIFIED, INSUFFICIENT_CANDIDATES, NO_FEASIBLE_ACTIVITIES, ORIGIN_UNRESOLVED, FALLBACK_COST_ESTIMATE, PROVIDER_UNAVAILABLE, FIXTURE_ONLY, ESTIMATE_STALE, CONFLICT_REQUIRES_REVIEW |

Stable initial codes compatible with API bounded string schemas; Indonesian messages from safe code/context. SuggestedActions ADD_DAY, CHANGE_WINDOW, CHANGE_PACE, REVIEW_LOCK, CONFIRM_DATE, RESOLVE_POINT, RETRY_ROUTE, CHOOSE_ALTERNATIVE, REMOVE_SELECTION_WITH_CONSENT, REVIEW_DATA. No auto removal. Aggregate duplicate global warnings max API 100, preserve per-candidate reasons.

## 6. Clustering and route acquisition

### 6.1 Affinity graph

Same confirmed venue first; then nearest 3 neighbors based on authorized independent own coordinates or approved area. Haversine only for affinity not travel ETA. Proposed deterministic complete-link greedy merge where all known pair distances in combined cluster ≤10 km, or same approved area for all members and no known conflicting distance. Strongest affinity first, stable venue/destination UUID. Unknown geo/area singleton. Prevent unbounded chaining across distant locations. Clustering is soft hint; availability, locks, route viability may split. Never assume proximity = road access or actual time.

### 6.2 Travel costs

Directed graph nodes are resolved venue/point, not activity IDs. Mode and time context matter. Cost classes fixture / authorized_verified_estimate / authorized_independent_estimate / unknown / unreachable. Known same physical venue allows 0 motor travel + 5 min transfer; same start=end with no visit no leg. Different node cost requires permitted road estimate. Wrong direction not mirrored unless independent source provides; no Haversine/speed-as-ETA. Stale/out-of-context cost => unknown unless permitted context-independent estimate still applicable, labeled. Round ceil seconds/60; occupied leg = rounded drive + pace buffer. Transfer and wait not elapsed drive ETA. Domain graph transient and rights-gated.

### 6.3 Route pair planning

1. Resolve start/end, candidate authorized venue and graph. Dedup same venue (events still separate). Seed approved independent road data. Prioritize origin→candidate, candidate→end, same-cluster neighbors and fixed-day dependencies; required first, stable ordering.
2. Pure engine emits bounded ranked missing pair requests; orchestrator requests limited 1×k/k×1/small rectangles within cap. Reserve **all actual matrix elements** (including unneeded cross or self pairs) and any SKU attempts prior to provider dispatch. Avoid full matrix. Partial pair errors unknown. 
3. Initial acquisition consumes only nonreserved budget. Simulate using known graph; if promising insertion blocked by missing pair, bounded subsequent acquisitions within remaining budget and deadline. Don't query all missing pairs. Limit 64 elements illustrative ceiling; reserve up to n+D≤27 for selected legs where applicable. Independent data may require zero calls; use lower approved cap.
4. Verify chosen route legs including start/return in relevant time context; same-job in-memory reuse only if permitted/valid. Verify missing/stale estimates via reserved budget, no mandatory double bill. Time-dependent cost changes trigger limited repair, remove/reallocate conflicted candidate with reason, don't publish known invalid plan.
5. Return allowed projected proposal only. No graph or geometry persisted by default; actual runtime route preview is separate API action, never triggered by polling.

Use Google for scheduling only if legal permission for usage and derived output/persistence/sharing assessed. Restrictions on cached and derived content apply [R2]. If not permitted use independently licensed road dataset for engine and Google only approved live display/navigation. If neither cost source available, no verified route claim. Atomic ledger per SKU/global/actor/job, per retry; uncertain dispatched costs conservatively accounted. No live calls in test. Worker accepts policy+quota denial; no fabricated fallback.

## 7. Feasibility and constraint model

| ID | Hard constraint |
|---|---|
| H01 | unique candidate, one placed XOR unplaced; no fabricated/unselected manual activity |
| H02 | local day boundaries, daily window, positive fixed visit duration |
| H03 | no overlap between visit, driving/transfer, meal, check-in when required |
| H04 | start and return leg feasible, all distinct required costs known and allowed |
| H05 | known open windows include complete visit; known closure disallows |
| H06 | fixed event begins exactly verified slot start, ends ≤slot end and check-in fits |
| H07 | all specified locks day/start/sequence preserved, no unauthorized clearing |
| H08 | required meals and transfer buffers fit day, time/order valid |
| H09 | every required/explicit ID reported even infeasible, no silent replacement |
| H10 | catalog/policy/auth projection allowed; no forbidden data |
| H11 | day indices exactly 1..input.days; date local or null; ordinal chronological |
| H12 | accepted revision only when safe and no blocking contradictions, partial ack explicit |

### 7.1 Time windows & availability
- Date-specific schedule rows override generic weekday open/slot rows when explicit; closures subtract (full-day closure dominates). If dated closure only, subtract from known recurring windows. Conflicts/ambiguous rows unknown; don't assume rest open. Event slots actual date must be verified before confirmed; no booking guarantee. 
- No date: only verified common intersection of recurring windows across applicable weekdays supports date-independent timing. If event requires date and no sufficient recurring evidence, explicit unplaced EVENT_SLOT_UNKNOWN. Recurring all-day/week evidence can allow conditional estimate; if date matters for occurrence, partial DATE_UNSPECIFIED. Never use today's weekday. Synthetic fixture treats windows valid inside test context only.
- Normal attraction with unknown opening may be tentative within active day if **all other hard route/time constraints** checked; scheduleStatus unknown_availability, PARTIAL and warning. Unknown event slot unplaced, do not generate plausible time. Known closed or too short unplaced.
- Missing duration explicit candidate DURATION_UNKNOWN; do not invent defaults not in catalog or user-authorized validated estimate. Authorized estimated duration marked estimated. 
- Locks can constrain day, start or absolute sequence. A sequence lock alone fixes ordinal on whichever permitted day. During search temporary placeholders allowed, but final ordinal exact; if impossible report LOCK_CONFLICT. Time lock alone exact minute allowed day. Exact edit all requested layout dimensions hard; conflicts nonacceptable. Contradictory locks can't both be scheduled; safe subset allowed for review only with blocking warning and unplaced reason, no auto unlock.
- Compute travel arrive including transfer buffer by check-in start for fixed event; check-in ends at event start unless verified policy stricter; visit full window. Return must fit. No moving 18:00 slot to 18:10 for convenience.

## 8. Objective function and scheduler

Use lexicographic comparison on hard-feasible states (tentative hours uncertain). Never trade a hard violation for route savings.

1. Max placed locked/required explicit candidates (honor lock; if infeasible report).
2. Max placed all explicit retained candidates, tie by priority vector (1 highest; 0 last).
3. Auto max optional placed count, then sum deterministic scores; manual no optional.
4. Fewer uncertain availability items when above equal.
5. On edit/regenerate with base, minimize unrequested change: moved day count, total start-minute displacement, ordinal displacement; approved exact edit constraints dominate.
6. Min road+transfer occupied minutes, then idle wait excluding mandatory reserves, then pace overflow sum, then affinity cluster split count, then earlier occupied days.
7. Stable tie by day, ordered destination UUID, start minute.

Proposed objective prioritizes explicit completeness over travel minimization; final scope may tune soft order from pilot. Showing a short route isn't proof optimum global.

### 8.1 Constrained insertion

Create D empty days. Sort candidate priority: fixed day/time locks first, required and explicit, explicit priority then scarcity; optional rank from score. Never force infeasible anchor. For each candidate enumerate allowed day and all insertion positions including empty; simulate affected day fully. Compare best feasible alternatives lex objective. If none, collect observed reasons and missing edges; bounded acquisition/repair may help. A tentative sequence lock placeholder can be placed during search then checked by final validator; cannot commit wrong ordinal. Candidate only once. All explicit candidates known-but-unavailable placed in unplaced, not skipped.

### 8.2 Simulate one ordered day

1. Resolve each candidate's allowed windows/slot and directed drive from origin to first, every interstop and last to end. Unknown route/unreachable fails insertion; do not assume zero even if two places near. Use time context validity check at actual departures.
2. Enumerate eligible meal position (origin, stationary gap between visits, end within day) ≤ n+2 positions; within lunch window pick earliest possible feasible start. Model check-in as stationary pre-event interval (fallback 15 mins or verified source lead time). Meals, waiting, driving, transfers and visits cannot overlap. No invented restaurant stop.
3. For each meal placement forward earliest feasible chain through windows: arrive including transfer, choose earliest feasible start (fixed/locked exactly), wait if needed, visit, next stop, return. Try next allowed interval if first invalid. If no fit, reject. Date-dependent slots constrain day. Cost estimate time band can invalidate edge; report missing/refetch request rather than invent.
4. Compact idle wait using backward slack: delay departure/earlier unlocked visit where it reduces wait without changing approved window/anchor/meal/route context. Revalidate full chain; revert compaction if invalid. Day startMinute is active window not actual departure. Return end ≤ day active end. 
5. Pick feasible meal placement with best objective, stable earliest tie. Internal DaySimulation includes travel/meal/check-in/wait. API days/items projection omits raw route legs/meal fields v0.1; don't add unsupported DTO fields. Gaps are not drive ETA. UI can show generic break explanation; actual route travel from permitted live DTO.

For static travel estimate, earliest forward schedule monotone for given order; not claim exact window-solving optimum. Multiple windows and locks explored bounded; if search exhausted, report SEARCH_LIMIT not proof impossible. Normalize relevant intervals with configurable upper bound (e.g. 16) per day; never truncate closures silently, mark data/limit issue.

### 8.3 Local improvement and verification repair

Explore stable neighborhood: insert unplaced high priority by reordering/moving unlocked visits; move one unlocked visit across days or positions; swap unlocked candidates; reverse contiguous nonlocked subsequence (2-opt style, directed costs verified). Re-simulate affected days. Accept strictly lex-better feasible state only; no evict higher-priority explicit to fit optional. Displaced candidate reinserted or reported. Stop no improvement/pass/evaluation/deadline cap. Candidate selection fixed during ordinary improvement. When final travel verification changes costs, revalidate and bounded repair max 2; if still infeasible unplace affected items explicitly or fail safe. Never expose old feasible status if new graph invalidates it.

Complexity: initial insertion positions roughly O(n*(D+n)), each simulation includes window and meal gap search; local move/swap/reversal O(n²) per pass, hard cap evaluations+primitive steps. n≤20, D≤7. Bounded deterministic operation count, deadline orchestrator. Heuristic not globally optimal.

### 8.4 Edit and regeneration

Exact edit allowReschedule=false treats desired layout fields as temporary hard constraints after verified base; conflicts return partial/failed and blocking warnings; never silently move. Re-schedule true may change nonlocked layout within reason, minimize unrequested differences. Existing candidates retained except confirmed removals/additions; no optional auto addition in edit. New generation auto explicitly requested may choose new optional list; retained explicit/locks accounted. Difference shown by UI comparing authorized base and proposal (added/removed/day/start/order, warnings); current API no diff field, avoid schema drift. Prior accepted revision stays until explicit API accept with expectedRowVersion. No accepted job if blocking conflict even partialAck true. Expired job regenerate from retained draft. After accept, no silent recompute change; refresh map may reveal different estimate, warn and offer new proposal.

## 9. Algorithm pseudocode

~~~text
worker(job):
  check_scope_lease_deadline_cancel(job)
  input = validate_semantics(job.snapshot, authorized_catalog, base)
  candidates = select_strategy(input, base, authorized_catalog)
  context = normalize_venues_windows_locks(input, candidates)
  graph = approved_independent_costs(context)
  graph = acquire_with_policy_and_quota(initial_pairs(context), graph, job)
  for round in bounded(1 + repairPassLimit):
    check_scope_lease_deadline_cancel(job)
    plan, diagnostics = solve_pure(context, graph, remainingEvalBudget)
    if missing_promising_pairs(diagnostics) and budget_available:
      graph = acquire_with_policy_and_quota(ranked_pairs, graph, job)
    graph = verify_selected_legs_with_budget(plan, graph, job)
    result = validate_independently(plan, context, graph)
    if result.safe and no_new_feasible_search_needed: break
    # next pass re-solves with updated graph within cap
  result = repair_or_unplace_until_safe_within_budget(result, context, graph)
  if cancelled_or_stale: no commit
  if no_safe_projection: finalize_failed(safeCode)
  else:
    proposal = account_every_candidate(result) + outcome_status
    projection = enforce_output_rights(proposal)
    if projection_disallowed: finalize_failed(DATA_RIGHTS_BLOCKED)
    else: finalize_if_fence_valid(projection)
~~~

~~~text
solve_pure(context, directedGraph, evalBudget):
  plan = empty_days(D)
  unplaced = []
  for candidate in stable_priority(context.candidates):
    alternatives = []
    for day, position in stable_insert_positions(plan, candidate):
      if eval_budget_exhausted: break
      test = insert_copy(plan, candidate, day, position)
      simulated = simulate_changed_day(test, graph, context)
      if simulated.hard_feasible_or_tentative_hours:
        alternatives.append(simulated)
      else:
        record_failed_constraints_and_missing_pairs(candidate, simulated)
    if alternatives: plan = argmax_lex(alternatives)
    else: unplaced.append(candidate, observed_reason_or_search_limit)
  repeat up to improvementPassLimit:
    move = first_strictly_better_safe_move(plan, unplaced, graph, budget)
    if no_move or budget_exhausted: break
    plan, unplaced = apply_copy(move)
  return plan, account_all_candidates, diagnostics
~~~

Pure solver emits requests, not direct network calls. Independent final validator MUST recompute schedule and account every final candidate, not merely trust solver flags. If iteration limit with no safe proposal, fail or partial all-unplaced, not invalid schedule. Acceptance checks CURRENT revision and rights; if approved verification stale requires re-generation/review, not hidden paid refresh. Actual engine implementation in Phase 05.

## 10. Result and failure contract

| Outcome | Criteria | Action |
|---|---|---|
| READY | final candidates all placed, approved graph/availability constraints verified; date-independent uncertainty nonblocking; fixture ready only in test | review, accept |
| PARTIAL | safe placed subset, all others reported; uncertain normal hours/date-dependent occurrence, budget/search cap or unresolved travel explicitly reported | acknowledge if allowed, adjust or retry |
| FAILED | no safe permitted projection / irrecoverable internal/provider or base error | preserve draft, explain retry |
| CANCELLED | cancellation wins lease/fence | no revision overwrite |

If all choices unplaced, prefer partial with flexible days and NO_FEASIBLE_ACTIVITIES, useful explicit reasons; save draft, accept only if allowed by product and no blocking contradiction. Unknown route normally unplaced, not invented provisional drive. Hard contradiction blocking (invalid requested layout, lock collision, unlicensed durable output) prevents commit despite partialAck. Known unplaced without invalid scheduled item can be accepted only after clear ack. 
- API routeValidation verified_estimate only when actual required legs verified approved estimate; partial incomplete attempted validation; unknown no valid route verification or missing origins; fixture_only local. Empty day not "ETA 0". dataMode fixture/independent/authorized_provider_assisted actual provenance. Fixture forbidden production.
- Reasons choose primary precedence: rights/unavailable → venue/duration/event unknown → lock/closed/window/time → route unreachable/unknown/budget → day capacity/search limit. Preserve additional codes. When bounded search, claim "belum ditemukan jadwal layak", not proof impossible.
- Warning severity blocking for contradictory hard constraints/illegal acceptance; warning for acknowledged uncertainty/unplaced; info for flexible days/general/default/fixture. Output fields match Proposal and Warning API exactly. 
- Worker failed/status poll HTTP 200 (job errorCode), distinct HTTP error scope/validation. Do not overwrite previous active version on failure/cancel. User decisions explicit. 

## 11. Bali test fixture — illustrative reference

These are **synthetic** test route values and slot times, not actual travel estimates or opening/event schedules. Fixture API IDs match WP-01.04 fixture. Start/end same Kuta fixture, car relaxed, 3 days, date null. Daily window 09:00–20:00 Bali timezone. 
| Code | Name | Venue | Duration | Synthetic window |
|---|---|---|---:|---|
| T | Tanah Lot | TANAH | 120 min | 16:00–18:00 |
| U | Pura Uluwatu | ULU | 90 min | 15:00–16:30 |
| K | Tari Kecak Uluwatu | ULU | 60 min | fixed 18:00–19:00 |
| S | Kuta fixture start/end | START | — | — |

Synthetic directed road minutes, plus separate 10 minute distinct venue transfer:
| From / To | START | TANAH | ULU |
|---|---:|---:|---:|
| START | 0 | 45 | 35 |
| TANAH | 40 | 0 | 80 |
| ULU | 40 | 85 | 0 |

Example verified fixture reference arrangement (hard-valid example, not solver execution; equivalent valid day arrangement allowed subject deterministic behavior):
| Day | Activities | Internal feasibility evidence |
|---|---|---|
| 1 | Tanah Lot 16:00–18:00 | meal 12:00–12:45 at origin; depart 15:05, 45+10 drive/buffer; return 18:50 |
| 2 | Pura Uluwatu 15:00–16:30; Kecak 18:00–19:00 | meal 12:00–12:45; depart 14:15, 35+10; same venue transfer 16:30–16:35; wait; check-in 17:45–18:00; return 19:50 |
| 3 | Flexible/free | no driving/visit/required meal |

Totals visit 270 min; road 160 min (45+40+35+40), road buffer 40 min, venue transfer 5 min, meal reserve 90 min, event check-in 15 min. No claim actual tourist journey. Fixture ready means synthetic known constraints passed; routeValidation fixture_only, date null, all 3 accounted, unplaced empty. Normal production date-specific Kecak cannot be confirmed by this fixture. 
JSON companion contains API-shaped synthetic manual request and reference response, catalog matrix, internal reference schedule and parameterized case table. Test harness deep clone base and apply stated overrides; semantic DSL for future implementation, not JSON Patch or runnable solver. No provider credentials, no production seed.

## 12. Test scenarios

| ID | Test | Invariant |
|---|---|---|
| ENG-01 | Baseline manual 3 days | all three once; U/K grouping feasible; free day; no extras |
| ENG-02 | Auto culture, no explicit | only known catalog candidates, match reasons |
| ENG-03 | required/excluded overlap | 422, preserve draft |
| ENG-04 | duplicate selection | 422 |
| ENG-05 | 1 day conflicting T/U windows | explicit unplaced, no overlap |
| ENG-06 | T locked day1 16:00 | exact if scheduled, never move |
| ENG-07 | T/U conflicting same-day locks | blocking warning, no forced overlap/accept |
| ENG-08 | K event slot unknown | K unplaced, no guessed slot |
| ENG-09 | T closed all days | T unplaced CLOSED_WINDOW |
| ENG-10 | T hours unknown | at most tentative PARTIAL; no confirmed hours |
| ENG-11 | ULU→START cost missing | no zero return; safe other schedule or unplaced |
| ENG-12 | unresolved origin | no verified route, partial/failed |
| ENG-13 | asymmetric route costs | direction respected |
| ENG-14 | same venue U/K | no second vehicle leg; transfer 5 min |
| ENG-15 | check-in/lunch conflict | don't violate reserve/slot, safe subset or unplaced |
| ENG-16 | provider quota exhausted | no extra provider call, partial/failure |
| ENG-17 | travel increases on final verify | revalidate/repair/unplace |
| ENG-18 | exact edit conflicts | no silent move, reject invalid commit |
| ENG-19 | cancel/reject regen | active revision unchanged |
| ENG-20 | date null, browser zone differs | dayIndex/null dates, Asia/Makassar minutes |
| ENG-21 | dated closure overrides recurring | correct closure |
| ENG-22 | source rights withdrawn | disallowed output blocked; safe unplaced/failure |
| ENG-23 | identical snapshots/graph/config | deterministic output excluding job metadata |
| ENG-24 | 20 candidates/7 days | bounded eval/billable elements; all explicit accounted |
| ENG-25 | archived prior explicit | unplaced DESTINATION_UNAVAILABLE |
| ENG-26 | auto shortage/no match | no hallucination or unrelated auto-fill |
| ENG-27 | return cost worsens | no late return, repaired/unplaced |
| ENG-28 | stale worker / concurrent edit | fence and CAS; no overwrite |
| ENG-29 | all infeasible | partial all unplaced if safe reasons, no ready |
| ENG-30 | fixture production | reject, fail closed |

Test harness property tests with fixed generator seeds: no overlaps, day/window/date, lock, candidate accounting, monotonic sequence, no unknown zero, no noncatalog IDs, provenance, deterministic, bounded budget. Test provider mocks for partial elements, 429, timeout and failed invalid edges; not real calls. Final algorithm test near-bound 20 candidates. Negative cases may 422 before domain; expected terminal states where alternative feasible arrangements permitted. Reference fixture expected proposal structurally verified against prior JSON schemas and hand-computed internal timeline verified independent checker. **These are not solver execution results; implementation, benchmark, integration and security tests pending**.

## 13. Metrics and acceptance gates

| Metric | Pilot target / measurement |
|---|---|
| Integrity | 100% accepted no invalid schedule or silent explicit drop; invariant tests |
| Generation p95 | ≤30s queue+provider+compute, measured staging, not SLA |
| Technical success | ≥95% valid requests; ready/partial/failed segmented, not all partial counted as success |
| Recommendation acceptance | user-kept recommended candidate ratio, aggregate by mode |
| Travel effort | allowed computed estimates, not unauthorized raw route logs |
| Cost per generation | SKU units per attempt, actual billing reconcile, no double count across bucket allocations |
| Bound reached | eval count, reason code, missing pairs, quota denials |
| User value | PRD activation/time-to-value/save-share/feedback |

Log opaque job/request ID, mode, stage, duration, counters and safe reasons, not private coordinates, labels, provider responses, tokens or itinerary payload. Store engineVersion/config revision via metadata and approved snapshots; if refreshed provider graph changes, result need not identical; deterministic conditional on same data/context. 
CI local fixture only; live smoke after rights, budget, restricted Google credential and worker security gate. Phase 05 accepts mock scheduling with hard constraints and tests, Phase 06 actual recommendation module with shared engine, Phase 07 live authorized routes. Do not label fixture-based MVP "real route validated".

## 14. Development handoff

| Sub-package proposal | Output |
|---|---|
| 05A | Domain types, semantic input/lock validation, fixtures |
| 05B | Venue/window normalization, directed mock graph + transfer |
| 05C | Day simulation with meal/check-in/return and final validator |
| 05D | Greedy constrained insertion, unplaced reasons, partial status |
| 05E | Bounded local search, edit/regen constraints |
| 05F | Worker integration, deterministic tests, metrics |
| 06A | Auto candidate rank/explanations and shared scheduling |
| 07A | Authorized cost adapter, acquisition/verification budgets, live route |

WP-01.06 will detail implementation dependencies, acceptance tests, estimates, Definition of Done. API and DB remain baseline; document versioned changes instead of silent schema changes. No production provider access prior to Phase 07.

## 15. Review/ADR open decisions

| Topic | Proposed decision |
|---|---|
| Pace/default hours/lunch/check-in/buffers | §4, disclose, validate user preference and revise after pilot |
| Date-free policy | no invented fixed event slots; verified recurring only conditional as necessary |
| Score weights | 30/25/20/15/10 heuristic, evaluate acceptance |
| Priority meaning | lower positive number higher, 0 unspecified; align API/DB docs before implementation |
| Search elements | 64 technical ceiling example incl retries, no spend until actual approved cap |
| Rights | no Google derived durable outcome without verified permission; independent data fallback |
| Worker deadline / TTLs / quota | measure and approve, budget before Phase 07 |
| API meal/intermediate travel fields | internal only, explicit DTO extension if UI needs richer occupancy |
| Empty partial acceptance | save draft/review; product owner decides acceptance; no route-ready claim |
| Lock confirmation | explicit reviewed changes verified by API use case; contract must capture confirmation without silent unlock |

Definition of Done WP-01.05 (design): modes, scores, grouping, graph, hard/soft constraints, scheduling/improvement pseudocode, budgets, edit/regen/status/reason semantics, fixture and test matrix specified; not implemented or benchmarked. **Next WP-01.06 — Development Backlog.**

## 16. References

Project: PRD v0.2 §§7–14, TDD v0.1 §§7–11, System Architecture v0.1 §§5–10, Database Design v0.1 §§4–13, API Specification v0.1 §§5–13 and OpenAPI v0.1. Official documentation checked 18 Dec 2026:
- R1 Google Routes usage/billing https://developers.google.com/maps/documentation/routes/usage-and-billing ; route matrix https://developers.google.com/maps/documentation/routes/compute_route_matrix
- R2 Google Routes policies https://developers.google.com/maps/documentation/routes/policies

Verify applicable terms, limits and billing before integrations. No approval of spending, provider license, live queries or production deployment from this specification.
