# System Architecture Document (SAD)
## Travel Planner — WP-01.02

| Metadata | Keterangan |
|---|---|
| Versi | 0.1 |
| Tanggal | 18 Desember 2026 |
| Status | Draft arsitektur untuk review |
| Fase | Phase 01 — Technical Planning |
| Work Package | WP-01.02 |
| Baseline | PRD v0.2; TDD v0.1; IA & User Flow v0.1 |
| Produk | Travel Planner (working title; nama final belum ditentukan) |
| Platform/pasar | Responsive Website + PWA; Indonesia, pilot Bali diusulkan |
| Strategi | Modular monolith; guest-first; mock-first; free MVP |

## 0. Executive summary

Sistem dibangun sebagai **modular monolith** TypeScript dengan satu repository, domain model dan database utama, bukan kumpulan microservices. Next.js menangani presentasi dan API, Supabase menyediakan PostgreSQL dan identitas akun, domain engine menyatukan penjadwalan kedua metode, dan adapter Google Maps menangani kapabilitas geospasial yang telah mendapat izin. PWA menyimpan draf lokal melalui IndexedDB; akun diperlukan untuk penyimpanan cloud dan share link yang dapat dicabut.

Dokumen ini memperinci TDD melalui C4 context/container/component, sequence dan deployment views, data flows, trust boundary, state machine, serta integration/recovery strategy. Tidak ada implementasi, pembuatan akun, deployment atau pembelian layanan pada WP ini. ERD fisik, endpoint final/OpenAPI, algorithm detail, backlog dan instruksi agen tetap dikerjakan pada WP-01.03–01.07.

**Penting:** setiap diagram merupakan desain target, bukan bukti fitur sudah terpasang. Panah menunjukkan relasi/arah request atau data seperti pada label; response implisit kecuali ditunjukkan eksplisit. Diagram menggunakan Mermaid agar dapat disimpan, diedit dan dibaca GPT dari repository.

## 1. Architecture drivers & constraints

| Driver | Reference | Konsekuensi desain |
|---|---|---|
| Discovery-first + dua cara memilih | FR-01–06, FR-19–20 | Katalog independen, two candidate strategies, shared scheduler |
| Jadwal yang dapat dipercaya dan diubah | FR-06–09, FR-14 | Immutable proposal, validation, active revision, conflict report |
| Navigasi Google Maps terlebih dahulu | FR-07–10 | Adapter provider, live map, external URL, no turn-by-turn internal |
| Share dan visual | FR-11–12 | Read-only sanitized projection, Canvas PNG first-party |
| Guest-first, save lintas perangkat | FR-13 | IndexedDB, guest job session, authenticated trip storage |
| Responsive, PWA, gratis | FR-21 | App shell offline, usage quotas, tidak ada payment service |
| Reliability & privacy | TDD §10–11, PRD §11 | Defense in depth, limit, retry aman, private by default |
| Pengembangan dengan GPT | TDD §12, ADR-009 | Batas modul eksplisit, contract tests, work package checkpoints |

Target teknis awal: pencarian p95 ≤3 detik, generation p95 ≤30 detik pada pilot 1–20 lokasi, technical success ≥95%, integrity 100% (tidak ada benturan yang dinyatakan layak atau pilihan eksplisit hilang tanpa laporan). Target belum diuji; tidak dianggap SLA. Jam, ETA dan biaya yang belum diketahui ditampilkan sebagai unknown/estimasi, bukan angka pasti.

Di luar MVP: native app, booking, payment, Apple Maps, real-time location replanning, collaborative editing, AI artwork, PDF dan budget planner. Tidak ada LLM pada runtime recommendation/scheduling; GPT digunakan sebagai bantuan pengembangan.

## 2. Architecture decisions & status

| ADR | Rancangan WP-01.02 | Status |
|---|---|---|
| 001 Modular monolith | Satu codebase, domain pure, BFF/API dan worker sebagai entry point proses yang berbeda bila diperlukan | Usulan TDD dipertahankan |
| 002 PostgreSQL/Supabase | Satu database per environment; schema public hanya yang perlu diakses, private untuk jobs/quota/share internals | Usulan |
| 003 Rule-based engine | Domain mengeluarkan hasil deterministik dari data/constraints yang sama | Usulan |
| 004 Katalog independen | Catat provenance per atribut; tidak membangun katalog dari konten Google yang dibatasi | Gate izin belum selesai |
| 005 Guest-first | Lokal sampai pengguna memilih save cloud/share; guest session sementara untuk generation | Usulan |
| 006 Maps adapters | mock di local/CI; Google live setelah security/data/budget gate | Usulan |
| 007 Illustration | Canvas Journal/Minimal dari data share-safe berizin; tidak ada screenshot peta | Usulan |
| 008 Job orchestration | Durable PostgreSQL job queue + dedicated worker dari repository sama, diaktifkan sebelum live routing; polling status API | Rekomendasi baru, runtime/biaya perlu disetujui |
| 009 Git workflow | Contract-driven modules, CI, docs dan work package checkpoint | Usulan |

ADR-008 memperjelas TDD: worker terpisah sebagai proses eksekusi, bukan layanan bisnis dengan database/domain terpisah. Development lokal menjalankan web + worker dari repo yang sama menggunakan fixture. Deployment production dapat memakai hosted background runner atau container worker, dengan gate latency, retry, credential restriction, cost, dan operasional. Tidak menganggap background execution setelah HTTP response akan selalu lanjut; Vercel Functions memiliki batas durasi eksekusi [R1]. Bila runner yang layak belum ada, Phase 07 tetap mock atau no-live-route, bukan mengaktifkan job fire-and-forget.

## 3. C4 Level 1 — System Context

```mermaid
flowchart LR
  G["Wisatawan tamu"] -->|Cari dan buat draf| TP["Travel Planner<br/>Software system"]
  A["Wisatawan berakun"] -->|Simpan dan kelola trip| TP
  R["Penerima tautan"] -->|Baca revisi yang dibagikan| TP
  C["Pengelola katalog"] -->|Kurasi data terverifikasi| TP
  TP -->|Autentikasi akun| AUTH["Supabase Auth<br/>External identity"]
  TP -->|Detail dan rute sesuai izin| GP["Google Maps Platform<br/>External provider"]
  TP -->|Navigasi eksternal| GM["Google Maps<br/>External application"]
  TP -->|Metrik terbatas tanpa PII| OBS["Monitoring<br/>External or internal"]
```

| Actor/system | Tanggung jawab | Akses |
|---|---|---|
| Tamu | Discovery, kedua mode, edit proposal, PNG, draf lokal | Public catalog + job milik guest session; tidak ada trip cloud otomatis |
| Pemilik akun | Semua core flow, saved trip, cloud revisions, share/revoke, delete | Owner-only |
| Penerima share | Melihat proyeksi itinerary yang diizinkan | Token valid, read-only |
| Pengelola katalog | Publish/unpublish, sumber/lisensi, koreksi data | Peran admin terbatas; script/console terotorisasi cukup untuk MVP, bukan admin UI wajib |
| Supabase Auth | Identitas/session | Auth boundary |
| Google Maps Platform | Live data, rute, tampilan peta sesuai ketentuan | Provider terbatas |
| Observability | Error & metrik agregat yang telah disaring | Tidak memuat itinerary, lokasi privat, token |

Tidak ada marketplace, AI API atau payment provider. Pengelolaan katalog dan release review tetap diperlukan walaupun aplikasi gratis.

## 4. C4 Level 2 — Container View

```mermaid
flowchart TB
  U["User browser / PWA"] 
  subgraph DEVICE["Perangkat pengguna"]
    UI["React UI<br/>Wizard, explorer, editor, map"]
    IDB[("IndexedDB<br/>Draf lokal")]
    SW["Service worker<br/>App shell"]
    PNG["Canvas renderer<br/>PNG lokal"]
    UI <-->|Draft snapshot| IDB
    UI <-->|Aset statis| SW
    UI -->|Projection| PNG
  end
  U --> UI
  subgraph APP["Travel Planner - satu codebase"]
    WEB["Next.js web + BFF API<br/>Server/application layer"]
    WORK["Generation worker<br/>Lease, engine, provider adapters"]
    WEB -->|Enqueue / read status| DB
    WORK <-->|Claim job, write allowed result| DB
  end
  subgraph STORE["Supabase - per environment"]
    DB[("PostgreSQL<br/>Catalog, trips, revisions, jobs, quota, shares")]
    AUTH["Supabase Auth"]
  end
  UI <-->|HTTPS JSON / HTML| WEB
  WEB <-->|Verify session| AUTH
  WORK -->|Restricted server credential| GP["Google Places / Routes"]
  WEB -->|On-demand authorized details and routes| GP
  UI -->|Restricted browser key| JS["Google Maps JavaScript API"]
  UI -->|Maps URL| NAV["Google Maps external"]
  WEB -->|Sanitized events| OBS["Observability"]
  WORK -->|Sanitized events| OBS
```

### 4.1 Container responsibilities

| ID | Container | Tech | Storage / communication |
|---|---|---|---|
| C01 | Web UI/PWA | React, Next.js, Tailwind, shadcn/ui | HTTPS, local UI state, IndexedDB; no backend secret |
| C02 | Web/API BFF | Next.js App Router, TS, Node runtime | Auth/session check, validation, quotas, feature use cases; JSON /api/v1 |
| C03 | Generation worker | TS/Node, same domain & adapters | Durable job claim; calculate; conditional result commit; no public ingress needed |
| C04 | PostgreSQL | Supabase | Authoritative cloud data, queue/lease, constraints, transactions, RLS |
| C05 | Auth | Supabase Auth | Signed identity and session, no password tables in application |
| C06 | External mapping | Google APIs/Maps URLs | On-demand, scoped credentials, lawful output; live only |
| C07 | Observability | Structured logger + metrics | Sanitized, retention controlled; no secret or personal itinerary payload |
| C08 | Device store/renderer | IndexedDB, SW, Canvas | Local-only draft/assets/PNG; not authority to cross-user access |

Web UI yang dirender server disajikan oleh C02. Worker C03 adalah deployment entry point yang berbeda dari C02 tetapi menggunakan codebase, module contracts, migration dan domain engine yang sama. Tidak memakai broker tambahan untuk pilot bila DB queue memenuhi target; jika volume meningkat, ganti JobQueuePort tanpa mengubah API/engine.

## 5. C4 Level 3 — Backend components

```mermaid
flowchart TB
  UI["Browser / PWA"] --> CTRL["Route handlers / controllers"]
  CTRL --> GUARD["AccessContext + validate + rate limit"]
  GUARD --> CAT["Catalog service"]
  GUARD --> TRIP["Trip and revision service"]
  GUARD --> JOB["Generation service"]
  GUARD --> SHARE["Share service"]
  GUARD --> LIVE["Live map/detail service"]
  JOB --> PORT["JobQueuePort + QuotaPort"]
  CAT --> REPO["Repository ports"]
  TRIP --> REPO
  SHARE --> REPO
  PORT --> DB[("PostgreSQL adapters")]
  REPO --> DB
  DB -->|Claim| RUN["Worker runner"]
  RUN --> PREP["Input snapshot assembler"]
  PREP --> REPO
  RUN --> CAND["Candidate strategy"]
  CAND --> MAN["Manual strategy"]
  CAND --> AUTO["Auto recommendation"]
  MAN --> ENG["Pure scheduling engine"]
  AUTO --> ENG
  RUN --> ROUTE["RouteProvider port"]
  LIVE --> ROUTE
  ROUTE --> MOCK["Mock adapter"]
  ROUTE --> GOOGLE["Google adapter"]
  RUN -->|Allowed cost graph| ENG
  ENG --> VALID["Invariant validator"]
  VALID --> RUN
  RUN --> FIN["Result projector + finalize"]
  FIN --> DB
```

Scheduling engine pure: tidak mengimpor HTTP SDK, React, DB driver, process.env atau secret. Orchestration memanggil adapter dari luar engine, kemudian memberi normalized travel-cost graph sebagai input. Bila engine menemukan pasangan yang diperlukan, engine mengeluarkan route candidate requests untuk orchestration berikutnya; loop tetap bounded oleh budget.

### 5.1 Component responsibility and contracts

| Component | Input | Output | Boundary rule |
|---|---|---|---|
| AccessContext | Signed account / validated guest cookie | owner scope & role | Tidak mempercayai owner_id dari client |
| CatalogService | region, filters, IDs | Published DTO + provenance | Tidak mengembalikan draft admin/raw provider |
| TripService | draft snapshot, user operation, expectedVersion | Trip & active revision | Transaction + ownership |
| GenerationService | normalized snapshot + scoped idempotency key | Job ID/status | Quota + enqueue atomic; replay tidak membuat job baru |
| JobQueuePort | claim, heartbeat, cancel, finalize | job/lease state | Private DB interface only |
| QuotaPort | scope, SKU, units, reservation key | allow/deny and remaining | Atomic global + per actor; reserve before call |
| ManualStrategy | selectedIds, catalog | all explicit candidates + unavailable reasons | Tidak menambah destinasi tanpa dipilih |
| AutoStrategy | interests, days, pace, requiredIds, catalog | candidate pool + reason codes | Mandatory items tetap accounted |
| RouteProvider | route pairs + mode/time + restricted context | normalized live estimates/unknowns | Gateway quota + provider policy; no raw persistence by default |
| Scheduler | candidates, constraints, authorized graph | draft days/items/unplaced/warnings | Deterministic, bounded operations |
| InvariantValidator | draft, snapshot, graph status | valid/conflicts/incomplete | Unknown ≠ 0; verify lock + no overlap |
| ResultProjector | proposed revision + field policy | allowed result / warnings | Check provenance, no raw provider output leakage |
| ShareService | owner, revision, public field policy/token | read-only sanitized snapshot | Revocation checked on every public read |
| VisualRenderer (client) | active/proposed revision allowed fields + template | preview and PNG | No Google map tiles/raw geometry; no PII by default |

### 5.2 Code boundaries and dependency rules

```mermaid
flowchart TD
  APP["src/app + src/features"] --> DTO["src/shared contracts"]
  APP -->|Server-only handlers| SVC["src/server/services"]
  SVC --> DOM["src/domain - entities, policies, engine"]
  SVC --> PORTS["Application ports - repository, queue, provider"]
  SVC --> DTO
  WORK["src/worker - runner"] --> SVC
  INFRA["src/server/repositories & providers"] --> PORTS
  ROOT["Server composition root"] --> INFRA
  ROOT --> SVC
  ROOT --> WORK
```

Client features boleh mengimpor shared safe DTO dan validation schema, tidak boleh mengimpor server/service/provider/worker. Domain tidak mengimpor client, DB atau adapters. Infrastruktur mengimplementasikan ports; composition root mengikat mock/real adapter. Dependency lint atau static import checks harus menguji boundary. Tidak ada cross-module direct table writes; modul memiliki repository masing-masing, dan transaksi lintas modul dikoordinasi use case.

Penambahan usulan struktur dari TDD: src/server/ports/, src/server/jobs/, src/worker/, src/server/composition/. WP-01.07 akan menjadikannya aturan AGENTS.md. Nama folder masih dapat disesuaikan tanpa mengubah boundary.

## 6. Data Flow View & ownership

```mermaid
flowchart LR
  USER["Pengguna"] -->|Pilihan / preferensi| P1["P1 - Capture draft"]
  CAT[("D1 - Published catalog")] -->|Authorized metadata| P1
  P1 <-->|Local snapshot| LOC[("D2 - IndexedDB")]
  P1 -->|Snapshot submit| P2["P2 - Generation"]
  CAT -->|Candidates & schedules| P2
  P2 <-->|Allowed live route estimates| PRO["External Maps"]
  P2 <-->|Job state / allowed proposal| JOB[("D3 - Jobs + quota")]
  P2 -->|Proposal + warnings| P3["P3 - Review / edit / accept"]
  P3 -->|Accepted allowed snapshot| LOC
  P3 -->|Authenticated save / expected revision| TRIP[("D4 - Trips & revisions")]
  P3 -->|Share-safe fields| P4["P4 - Canvas export"]
  TRIP -->|Owner authorized fixed revision| P5["P5 - Create share projection"]
  P5 --> SHARE[("D5 - Token hash + projection reference")]
  SHARE -->|Validate active link every read| P6["P6 - Public read-only"]
  TRIP -->|Sanitized selected data| P6
  P6 --> REC["Penerima tautan"]
  P4 -->|PNG file| USER
```

### 6.1 Data classification and persistence

| Data | Source of truth | Persist / expose policy |
|---|---|---|
| Wilayah, kategori, destinasi dan jadwal kurasi | Published catalog | DB, public published projection; record source, license, verification time |
| Google Place ID | Provider reference | Store only as permitted; refetch live details if needed [R4] |
| Payload Places/Routes, geometry, ETA/distance | Provider response | Runtime only by default; no cache DB/CDN/IndexedDB/SW/logs unless specific permission established |
| Draft dan preferences | Device until save | IndexedDB versioned; explicit upload only |
| Guest session/job input | Server private job state | Short-lived, server generated scope, TTL, no public access |
| Accepted trip | PostgreSQL owner state | Versioned, user/authorized inputs and output fields only; private |
| Revisi turunan | Result policy | Verify license/terms for derived itinerary before durable persistence or sharing |
| Shared itinerary | Fixed accepted revision, sanitized projection | Valid token only; no exact lodging, email, owner ID, private start/end, raw provider data |
| PNG | Canvas client | Local file; same share-safe allowed fields, template version |
| Keys / tokens | Secure server configuration/auth | Never in payload/analytics/logs; browser Map JS key separate restricted |
| Metrics | Observability | Aggregated counters, durations, stage, error classification; no precise location, token, email or itinerary |

Raw route data is not the source of truth for saved travel plans. To support asynchronous polling without storing prohibited content: worker persists **only approved durable proposal fields** (including derived fields only if permitted); live map/detail requests are separately fetched online from a permitted adapter. If provider permits runtime use but not durable scheduling output, do not silently persist those outputs; use independent licensed route costs for durable proposals and Google for live map/navigation. No verified or production-ready route status without legally usable cost data. Policy review with provider/account terms is a release gate, not a claim of compliance [R3–R4].

### 6.2 Consistency, timezone, and revisions

- Draf local: unique draft_id + local_version, region timezone from catalog; expiry/cleanup selectable by user. No sync unless explicit action.
- Account: database authoritative. Trip active_revision references immutable accepted revision belonging to same trip; proposal/edit can be rejected without changing active version.
- Server handles date-only + local wall-time at destination (Bali Asia/Makassar), UTC audit timestamps; no browser-timezone shifting. Unconfirmed actual event slots marked unknown. DB constraints + application invariants specified WP-01.03/05.
- Revision accept uses transaction and expected active revision. If another session updated, return 409 conflict, keep both proposal and active plan accessible for review. Share link pins accepted revision; edit doesn't change already issued link.
- Deleting trip or account revokes shares before/within atomic operation; subsequent public reads deny. Retention and backup deletion timeline require product approval.

## 7. Runtime sequence views

### 7.1 Discovery and draft capture

```mermaid
sequenceDiagram
  actor U as User
  participant W as Web UI
  participant L as IndexedDB
  participant A as API
  participant C as Catalog
  U->>W: Search region
  W->>A: GET regions with query
  A->>C: Published catalog and filter
  C-->>A: Region data
  A-->>W: Authorized DTO
  U->>W: Choose region and mode
  W->>L: Save local draft snapshot
  W->>A: GET region destinations (if manual)
  A->>C: Published destinations
  C-->>A: Allowed catalog projection
  A-->>W: Published destination DTO
  U->>W: Select places or preferences
  W->>L: Persist changed draft
```

Catalog detail can request on-demand provider data only when enabled; missing detail doesn't block selecting a curated place, but missing routing/availability data must be warned.

### 7.2 Both planning modes — generation

```mermaid
sequenceDiagram
  actor U as User
  participant W as Web UI
  participant A as Generation API
  participant Q as Private jobs and quota DB
  participant R as Worker
  participant C as Catalog
  participant P as Provider gateway and adapter
  participant E as Shared engine
  U->>W: Generate itinerary
  W->>A: POST generation snapshot + idempotency key
  A->>A: Resolve guest/account scope, validate
  A->>Q: Atomically dedupe, admit, enqueue
  Q-->>A: Job ID
  A-->>W: 202 accepted
  R->>Q: Claim with lease and fencing token
  R->>C: Authorized catalog snapshot
  alt Build My Trip
    R->>R: Keep all explicit choices
  else Plan for Me
    R->>R: Filter/score candidates; keep required choices
  end
  R->>P: Estimate approved bounded route pairs
  P->>Q: Reserve cost units before each attempt
  P-->>R: Allowed estimates or unknown/error
  R->>E: Candidates + constraints + cost graph
  E-->>R: Proposed days, unplaced, warnings
  R->>R: Validate and project permitted fields
  R->>Q: Finalize conditional on lease and cancel state
  loop Until terminal, with backoff
    W->>A: GET generation status
    A->>Q: Authorized status and permitted result
    Q-->>A: State
    A-->>W: Stage or terminal proposal
  end
  W-->>U: Review result, reasons, uncertainty
```

Manual uses full explicit selections or records unavailable ones; Plan for Me chooses only real catalog candidates, not fictional content. If candidate pool is short, show limitation rather than fabricated destinations. Engine returns same result shape for both. UI polling doesn't trigger route calls or create a new job. Poll starts after 202; concurrency with worker is asynchronous, diagram simplified for readability.

### 7.3 Edit, re-generation, acceptance and save

```mermaid
sequenceDiagram
  actor U as User
  participant W as UI
  participant L as Local draft
  participant A as API
  participant I as Auth
  participant D as Trip repository
  U->>W: Move activity, lock item, change time
  W->>A: Preview / revalidate with base revision
  A-->>W: Proposed revision + diff/warnings
  alt Reject or error
    W-->>U: Original revision unchanged
  else Accept
    W->>L: Update accepted local snapshot
    opt Save cloud explicitly
      W->>I: Login if needed
      I-->>W: Account session
      W->>A: Save selected draft or accept cloud revision
      A->>D: Verify owner, allowed fields, idempotency and expected revision
      alt Concurrent edit
        D-->>A: Revision conflict
        A-->>W: 409, active remains unchanged
      else Success
        D->>D: Atomic transaction revision and active pointer
        D-->>A: Saved trip and active revision
        A-->>W: Success
      end
    end
  end
```

Proposal creation does not overwrite active revision. For cloud trips, accepted changes commit to server via owner-authorized transaction; local copy may reflect server success only (mark unsynced if offline/error). No silently overwriting cloud version with a stale device draft. Final endpoint/DTO split (preview vs commit) in WP-01.04.

### 7.4 Share, read and revoke

```mermaid
sequenceDiagram
  actor O as Owner
  participant A as Share API
  participant D as DB
  actor R as Recipient
  O->>A: Create share for accepted revision
  A->>A: Verify ownership and allowed fields
  A->>D: Store random token hash, revision, policy
  A-->>O: Return opaque URL once
  R->>A: GET shared URL
  A->>D: Check token hash, active, expiry, revision
  alt Link active
    D-->>A: Permitted revision
    A-->>R: Read-only sanitized projection, no-store
  else Invalid or revoked
    A-->>R: Generic not found / unavailable
  end
  O->>A: Revoke share
  A->>D: Owner-only revoke transaction
  A-->>O: Revoked
  R->>A: Subsequent read
  A-->>R: Link unavailable
```

Recipients tidak perlu akun. Links are bearer capabilities; penerima dapat meneruskan tautan atau menyimpan apa yang sudah dilihat. Revoke mencegah pembacaan berikutnya, bukan menghapus screenshot atau PNG yang sudah diunduh. UI menampilkan peringatan ini. Token tidak muncul di analytics, referrer vendor, cache atau log. Hindari third-party scripts pada share page; gunakan noindex, no-store, Referrer-Policy no-referrer. Public projection tidak menampilkan peta atau provider request yang dapat membocorkan data private; fitur map publik adalah opsional setelah penilaian izin.

### 7.5 Render poster dan buka rute

```mermaid
sequenceDiagram
  actor U as User
  participant W as UI
  participant V as Canvas renderer
  participant M as Live map API
  participant G as Google Maps
  U->>W: Select Visual / template
  W->>V: Revision ID + authorized sanitized data
  V-->>W: Preview / PNG
  W-->>U: Download locally
  U->>W: Select Map and day
  W->>M: Request current selected day route
  M->>M: Check scope, quota and policy
  M->>G: Authorized live route
  G-->>M: Live route or error
  M-->>W: Allowed display DTO / unknown
  U->>W: Open external navigation
  W->>G: Maps URL for segment/destination
```

Map uses itinerary order as source of truth; ETA/lokasi pin only when supported and permitted. No navigation link for unresolved stop; fallback per-destination if multiple stops unsupported. Visual export generated independently of map geometry; changing itinerary or template re-renders poster.

## 8. Generation workflow and job durability

```mermaid
stateDiagram-v2
  [*] --> QUEUED
  QUEUED --> RUNNING: claim
  QUEUED --> CANCELLED: cancel
  RUNNING --> RUNNING: heartbeat / stage
  RUNNING --> QUEUED: recover expired lease / retry allowed
  RUNNING --> READY: valid projection
  RUNNING --> PARTIAL: explicit incomplete result
  RUNNING --> FAILED: terminal error
  RUNNING --> CANCELLED: cancel wins
  READY --> [*]
  PARTIAL --> [*]
  FAILED --> [*]
  CANCELLED --> [*]
```

| Concern | Architectural contract |
|---|---|
| Enqueue | Validate size/constraints and scope; unique (scope, idempotency key); compare input fingerprint on replay; conflicting same key -> 409 |
| Admission | Reserve job/concurrency budget atomically; apply request admission cap to avoid infinite queue |
| Claim | One short DB transaction selecting available row with row lock and SKIP LOCKED then updating lease, attempt and fencing token; never hold row lock over provider call [R2] |
| Live execution | Worker heartbeat/lease and timeout; stage label real (validate, candidates, routing, schedule, validate) |
| Cost reservation | Before each billable provider attempt, reserve worst-case SKU units atomically; account for retry separately; no API call without reservation |
| Retry | Bounded exponential backoff with jitter; only retry transient failures within job deadline/token budget; never retry permanent validation, permission or quota errors blindly |
| Lease recovery | Reaper requeues expired lease only if attempts/deadline/budget allow; otherwise fail; stale worker cannot write result because finalize checks fencing token and status |
| Deadline | Timeout applies to overall job incl queue; poll safely; record reason; preserve local draft |
| Finalize | Short transaction compare status/lease/fencing token/cancel; store only permitted result. At-least-once execution, idempotent state effects; not exactly-once upstream call |
| Cancel | Queued cancels immediately; running signals cooperative cancellation; check before stages/provider calls and finalize. In-flight external call may finish/be billed. Once terminal, cancel returns current state |
| Cleanup | Expire temporary jobs/guest scope based on user-approved TTL; do not delete accepted saved revisions with job cleanup |
| Client polling | Backoff with jitter; stop when unmounted/terminal; reopen by ID under same valid scope; expired jobs regenerate from retained draft |

Algorithm numerical parameters (P95 queue time budget, poll intervals, lease heartbeat, timeouts, retry cap, max candidates/pairs, TTLs) are configurable; initial working target must be validated in WP-01.04/05 and staging. A short test job latency is not evidence that provider SLA or runtime budget is satisfied.

Prototype scheduling should not fake percent-progress or simulated real traffic. UI stage and uncertain legs are explicit. READY means permitted result passed required checks; PARTIAL means unresolved choices or incomplete validation and carries reason codes. An availability status can be unknown independent of job success. A valid proposal with empty free day is not automatically partial if all required inputs accounted and no blocked constraints.

### 8.1 Failure posture

| Failure | Result / behavior |
|---|---|
| Provider transient timeout / 5xx | Bounded retry; else partial or failed with recoverable reason |
| 429 or hard cost cap | Do not call repeatedly; explain availability, retain draft, allow later retry within policy |
| Provider returns individual missing pair | Mark cost unknown, re-evaluate scheduling; no zero substitution |
| Invalid/closed destination | Display reason, keep explicit selection accounted; no inventing places |
| Worker death / duplicate delivery | Lease reaper, fencing, per-attempt debit, conditional finalization |
| DB unavailable | Return retryable error; local draft stays; no fake saved or paid calls if quota store down |
| Network loss | PWA offline shell + local draft; do not start live generation or silently auto-sync |
| Stale edit / concurrent update | 409 + review; never overwrite current active revision |
| Expired guest token/job | Show expired; user can re-submit local draft as a new job after quota check |
| Revoked/expired share | Generic unavailable; not cached |

## 9. Integration architecture & cost control

```mermaid
flowchart LR
  APP["Worker / live detail-map service"] --> POLICY["Provider policy and field mask"]
  POLICY --> QUOTA["Atomic quota reservation"]
  QUOTA --> ADAPTER["Provider adapter"]
  ADAPTER -->|Dev/test| MOCK["Synthetic mock"]
  ADAPTER -->|Staging or production enabled| GOOGLE["Google Places / Routes"]
  MOCK --> PROJ["Schema + availability + allowed projection"]
  GOOGLE --> PROJ
  PROJ --> APP
```

| Adapter | Operations | Default handling |
|---|---|---|
| CatalogDetailProvider | getDetails(reference, requested fields) | First-party catalog is persistent; provider extension live only |
| RouteProvider | estimatePairs, getRoute | Normalize status/distance/duration; reject unauthorized persistence |
| NavigationLinkFactory | makeDestinationLink, makeSegmentLink | Google URLs for resolved locations; fallback direct stop |
| ProviderPolicy | supportsUse, allowedFields, projection | Deny unknown/unapproved persistence/derivations |
| QuotaPort | reserve, consume, releaseUnused, reconcile | Atomic before attempt, fail closed; ambiguous billed result counted conservatively |

Use separate credentials: restricted browser key for Maps JS, server credential for appropriate backend service. Validate restrictions with hosting egress; dynamic egress may require a compatible credential mechanism or runtime change. Do not weaken security or pass server key to NEXT_PUBLIC.

**Cost control:** matrix usage evaluated by origin × destination elements, Compute Routes by queries [R3]. Never issue 20×20 matrix indiscriminately; cluster/shortlist via authorized data, cap pair batches and retries; count reserved/billable units by SKU. Browser map loads may also carry usage cost, so lazy load and enforce applicable project quotas, restricted key and monitoring. Application quota controls server-backed calls; browser calls require provider-level restrictions/quota strategy. Do not rely on billing alerts as hard stop. Global cap and user/session quota both need budget approval. Cost model is in TDD §11, not re-quoted as fixed price.

**Gate before live mode:** authorized catalog sources and map/route usage, including derived schedules/PNG/share, verified. Provider terms restrict storage and derived content [R4]; review applicable license/agreement. If permission lacking, use independent authorized data in engine and map/navigate with Google only. Do not deploy mock as real, claim routing correctness without data, or accidentally enable live credentials in preview/CI. Implement mock contract tests for normal, partial, timeout, 429, invalid response and quota denial.

## 10. Security Architecture & trust boundaries

```mermaid
flowchart TB
  subgraph UNTRUSTED["TB1 - Untrusted device and internet"]
    APP["Browser UI, IndexedDB, guest / account session"]
    REC["Share recipient with token"]
  end
  subgraph SERVER["TB2 - Application trust boundary"]
    EDGE["HTTPS + validation + CSRF/origin + limits"]
    IDENT["Auth/guest scope resolver"]
    USE["Owner-authorized use cases"]
    WORK["Worker identity + lease/fencing"]
    SHARE["Token verification + sanitized projection"]
    SECRETS["Runtime secrets - restricted credentials"]
    EDGE --> IDENT --> USE
    EDGE --> SHARE
    SECRETS --> WORK
  end
  subgraph DATA["TB3 - Supabase data boundary"]
    DB[("RLS + private tables + transactions")]
    AUTH["Auth"]
  end
  subgraph EXT["TB4 - External provider boundary"]
    GOOGLE["Google APIs"]
    OBS["Monitoring"]
  end
  APP -->|HTTPS; no trusted owner ID| EDGE
  REC -->|Opaque capability| EDGE
  IDENT --> AUTH
  USE -->|User-scoped access| DB
  SHARE -->|Narrow server query| DB
  WORK -->|Minimal job privileges| DB
  WORK -->|Restricted request + necessary fields| GOOGLE
  USE -->|Authorized live data| GOOGLE
  APP -->|Restricted browser Maps JS| GOOGLE
  USE -->|Redacted metrics| OBS
  WORK -->|Redacted metrics| OBS
```

### 10.1 Access matrix

| Resource/action | Guest | Account owner | Other account | Share recipient | Catalog admin/worker |
|---|---|---|---|---|---|
| Published catalog read | Yes | Yes | Yes | Yes | Role-specific |
| Local draf | Device only | Device only | Own device | No | No |
| Own generation job | Session scope | Own scope | Deny other scope | No | Worker narrow runtime access |
| Cloud trip read/write/delete | No | Yes | Deny | No | No default customer access |
| Publish/edit catalog | No | No | No | No | Catalog admin only |
| Create/revoke share | No | Own revision | Deny | No | No default |
| Shared sanitized projection | With valid token | With valid token | With valid token | With valid token | Same token policy |
| Internal job queue/ledger/token hashes | No | No | No | No | Narrow internal role/RPC |

Owner must be verified for every trip operation, including child rows, revisions and route details; IDs alone are not authorization. RLS for exposed tables (published catalog and owner rows), no public access to private job/quota/share tables; PostgreSQL roles/grants and narrow server RPC for atomic commands. Privileged keys can bypass RLS; prefer user-scoped queries for ordinary operations and minimal isolated roles for worker/share lookup [R5]. Guest job scope is a server-generated opaque time-limited secret in secure cookie; not the draft_id or browser-provided user ID. Login doesn't automatically expose former guest jobs to account; explicit import validates selected draft. Account sessions use SDK-supported secure cookie/session strategy; no promised cross-device guest restoration.

### 10.2 Threats & acceptance tests

| Threat | Prevention / test |
|---|---|
| Broken access control / IDOR | Two distinct account and guest scopes; all endpoints deny cross-scope including revisions, job status, cancel, shares, route refresh |
| Token leak | Strong random share token (≥128 bits), digest storage, no raw URL in logs, redact tracing, no-store/noindex/referrer control; revoke read test |
| Injection / XSS / CSRF | Strict DTO validation, parameterized queries, output encoding, CSP tested with maps, origin/CSRF guard on cookie mutations |
| SSRF/provider abuse | Only fixed allowlisted provider endpoints, never arbitrary user URL fetch; field masks, input limits, quota/credential restriction |
| Worker privilege escalation | Private queue/roles, least privileges, secured job claim/finalize RPC; test queued input cannot grant access or inject role |
| Race / double billing | unique idempotency scope, atomic reservations, fencing; simulate duplicate POST/worker failure; uncertain external debit conservative |
| Secret leakage | CI scan, server-only modules, runtime key rotation; bundle inspection for server keys |
| Private location sharing | Explicit preview whitelist; no private start/end, lodging, owner info, hidden fields; test PNG/share output |
| Data retention | Configurable expiry/erase recreation tests; delete/revoke cascade; backup/restore documented |

Do not log raw request bodies, itinerary content, exact coordinates, auth/share tokens, provider responses or email. Observability may log request correlation ID, pseudonym/opaque job ID where appropriate, stage, duration, provider/error category, cost units and count. Security controls are design requirements, not assurance the system is secure before testing.

## 11. Deployment View

```mermaid
flowchart TB
  DEV["GPT / developer<br/>Local web + worker + mock"]
  GIT["Git repository<br/>Source, migration, docs"]
  CI["CI pipeline<br/>lint, typecheck, tests, build"]
  DEV --> GIT --> CI
  subgraph STAGE["Preview / staging - isolated"]
    S_WEB["Vercel preview web/API"]
    S_WORK["Staging runner / worker"]
    S_DB[("Separate Supabase Auth/DB")]
    S_WEB --> S_DB
    S_WORK --> S_DB
    S_WORK --> S_MAP["Mock or restricted test Google project"]
  end
  CI -->|Preview and E2E| S_WEB
  CI -->|Build same pinned commit| S_WORK
  GATE["Manual release gate<br/>Budget, data, security, tests, rollback"]
  STAGE --> GATE
  subgraph PROD["Production - closed beta"]
    CDN["HTTPS public domain / static assets"]
    P_WEB["Vercel web/API"]
    P_WORK["Durable worker host TBD"]
    P_DB[("Production Supabase Auth/DB")]
    CDN --> P_WEB
    P_WEB --> P_DB
    P_WORK --> P_DB
    P_WORK --> P_MAP["Restricted prod Google project"]
    P_WEB --> P_MAP
  end
  GATE -->|Promote approved artifact| P_WEB
  GATE -->|Promote compatible worker| P_WORK
```

| Environment | Catalog/credentials | Queue/release rule |
|---|---|---|
| Local | Synthetic or licensed seed; no real keys | Local worker + DB; deterministic fixtures |
| CI | Isolated test DB; mock only | Start worker test runner, fault injection, no paid network requests |
| Staging | Separate test catalog/DB/account and scoped budget | Same queue architecture; verified end-to-end and live smoke only with approved credentials/quota |
| Production | Isolated authorized catalog and account projects | Worker running and health checks; controlled rollout after provider/worker/security gates |

Vercel + Supabase remain candidate vendors. Worker platform TBD after comparison of cost, availability, region, background job reliability and restricted credential requirements. No region latency claims until measured. A single always-on runner is sufficient only if load/availability tests support it; more workers can compete via DB leases. If DB polling/load increases, migrate JobQueuePort to managed durable queue after ADR review rather than premature microservices.

Deployment sequence: validate backward-compatible migration → backup/restore rehearsal where applicable → apply approved migration → deploy compatible worker/web (both understand schema/engine version) → staging smoke → release flag → limited beta. Never allow queue rows made by incompatible versions; persist schema/engine_version, reject unsupported job without paid calls, drain old versions or support compatibility. Rollback web+worker to compatible build and keep data readable; destructive migration requires separate approval and backup. No destructive migration or production deployment through ordinary GPT coding session.

## 12. Operational monitoring, scalability & recovery

| Signal | Meaning / recommended response |
|---|---|
| queue age, queued depth, worker heartbeat, expired leases | Detect backlog/dead runner; pause admission if saturation; alert, recover expired leases |
| generation p50/p95 + stage times | Measure total latency incl queue, provider, engine; tune before scaling |
| completed / partial / failed / cancelled | Segmented by mode and reason; don't count all partial as success automatically |
| route units by SKU, reservations, uncertain charges, actual bill | Monitor against cap; reconcile with provider; throttle safely |
| 429/5xx/provider status | Detect rate limit or outage; bounded retries/partial |
| data quality unknowns / unplaced count / constraint failures | Improve authorized catalog/engine; don't mask errors |
| generation error and revision conflict rate | Diagnose correctness/concurrency |
| web performance, PWA/offline recovery | Test responsive UI and source-of-truth recovery |
| share revoke/access-denied anomalies | Ensure stale caching and access leakage don't occur |

Health checks: web readiness, database access, worker heartbeat and queue age; checks must not intentionally trigger paid Maps queries. Log request IDs and anonymized metrics. Alert thresholds, incident contacts, backup retention, RPO/RTO and budget unresolved; set before beta. Restore rehearsal in staging and verify revocation state. Progressive scaling: query indexes/pagination → candidate/request pruning → bounded worker concurrency → dedicated managed queue only when observed need.

## 13. Architecture quality checks and phase mapping

| Architecture acceptance | Evidence required | Phase |
|---|---|---|
| Both modes use same domain scheduler | Unit contracts + Bali fixtures; manual all selected accounted | 05–06 |
| Domain isolated from IO | Import rule test; mock/provider replacement | 02, 05 |
| Draf survives refresh/offline/logout choice | IndexedDB E2E; migration and explicit clear action | 04, 09 |
| Queue survives restart / duplicate submit | Kill worker, reclaim lease, verify one accepted result; bounded paid attempts | 05, 07 |
| Poll cannot bill repeatedly | Integration test: repeated polling only reads state | 05 |
| Atomic cost caps | Parallel reserve tests; deny on DB outage; 429 behavior | 07 |
| Google data policy | Provenance review + export/share/stored fields audit | 03, 07, 08 |
| Revision changes safe | Compare-and-swap concurrent edit, cancel, retry | 08 |
| Owner authorization and token revocation | Cross-user/guest RLS tests, revoked share noncached | 02, 08 |
| Map and timeline consistent | Route-order smoke test, unknown data/fallback | 07 |
| PNG template deterministic | Compare data revision, wrapping/7-day/long titles and hidden private fields | 08 |
| PWA limited offline | Installability where supported, offline draft; no private/API cache | 09 |
| Deployment safety | Separate credentials, compatible migration, release/rollback runbook | 10 |

P0 traceability: Catalog (FR-01–03), Draft + Mode (FR-04–05,19), Generation/Recommendation (FR-06,14,20), Route/Map/Nav (FR-07–08,10), Trip/Revision (FR-09,13), Visual/Share (FR-11–12), App/PWA (FR-21); all must pass before production MVP. FR-15–18 remain outside P0 per PRD. Use case fixture Bali: Tanah Lot, Pura Uluwatu dan Tari Kecak, three-day proposal, venue grouping only if test window permits, no automatic addition in manual. Fixture travel data/slots synthetic and labeled; production cannot claim real estimates from mock.

## 14. Handoff to subsequent work packages

### WP-01.03 — Database Design & ERD (next)

Specify table ownership and physical schema for regions, destinations, destination schedules, place references, trips/preferences/selections/revisions/days/items/unplaced, jobs, quota reservations/ledger and share links. Include child ownership RLS, private schema, unique idempotency, active revision same-trip FK/transaction, leasing/fencing, quota atomic operations, share digest/revoke, deletion/expiry and data provenance. Do **not** create a raw route cache by default. Review guest job lifetime and allowed proposal payload. Generate migration plan, not production migrations until Phase 02.

### WP-01.04 — API Specification

Finalize /api/v1 DTOs, idempotency scope, preview/accept revision endpoints, explicit candidate/unplaced/warning contracts, provider-refresh endpoint, polling/cancel/status, share projection, error/HTTP codes, CSRF/scope, quota-denied responses. Guest scope + login migration and concurrency contract must be explicit. Document API with OpenAPI and example fixtures.

### WP-01.05 — Engine Specification

Formalize candidate ranking, window constraints, route pair budgets, timezone, grouping, hard/soft scores, bounded scheduling loop, locks, unknown route policy, partial/ready criteria, fixtures and test invariants. No LLM requirement.

### WP-01.06 — Development Backlog

Convert components into testable work packages; include worker, quota, policy review, auth, cloud save/share (P0), UI/illustration/PWA and release gates. Revise capacity/time estimates after backlog.

### WP-01.07 — AGENTS.md

Enforce module boundaries, code conventions, repository and checkpoint protocol, mocking, security/data handling, CI and documentation. No implicit authorization to purchase, deploy or run destructive mutations.

## 15. Open decisions & review checklist

| Decision | Recommendation / owner action | Gate |
|---|---|---|
| DB-backed queue + worker host | Approve architecture, evaluate host/runtime restrictions & monthly cost | WP-01.03, Phase 07 before live |
| Acceptable API budget | Approve user/session/global SKU limits, abuse policy, test billing budget | WP-01.05 / 07 |
| Provider data rights | Confirm lawful source and right to use/output/persist derived itinerary | Before live production |
| Login model | Guest-first; choose minimal account method and delivery/verification | WP-01.04 / 02 |
| Catalog admin | Authorized operator workflow, source audit and publication checks; no mandatory admin UI | Phase 03 |
| Retention and sharing | Set temporary job TTL, account deletion, optional expiry; private defaults | WP-01.03/04 |
| Pilot geography/content | Bali proposed; actual verified destination catalog not yet established | Phase 03 |
| RPO/RTO and observability | Set from expected pilot size/cost; run restore tests | Phase 09/10 |
| Hosting/runtime region | Evaluate actual latency, privacy and provider key restrictions | Phase 02/07 |

**WP-01.02 Definition of Done (design):** C4 Level 1–3 and deployment view present; module contracts/directions, shared engine, runtime sequence, job durability, data classification, trust boundaries, error/retry/cancel and WP handoff specified. Review remains necessary; actual load, cost, data license, physical schema, runtime and security implementation are not yet validated.

## 16. References

Project documents: PRD v0.2 §7–14; TDD v0.1 §1–15; IA & User Flow v0.1. Official technical references checked 18 December 2026 (re-check during implementation):

- R1 Vercel function duration: https://vercel.com/docs/functions/configuring-functions/duration
- R2 PostgreSQL SELECT locking/queue pattern: https://www.postgresql.org/docs/current/sql-select.html
- R3 Google Routes API usage and billing: https://developers.google.com/maps/documentation/routes/usage-and-billing
- R4 Google Routes and Places policies: https://developers.google.com/maps/documentation/routes/policies ; https://developers.google.com/maps/documentation/places/web-service/policies
- R5 Supabase RLS: https://supabase.com/docs/guides/database/postgres/row-level-security
- R6 Google Maps security: https://developers.google.com/maps/api-security-best-practices
- R7 Next.js PWA: https://nextjs.org/docs/app/guides/progressive-web-apps

**Next WP:** WP-01.03 — Database Design & ERD. This document complements TDD v0.1; it does not alter PRD decisions or approve costs.
