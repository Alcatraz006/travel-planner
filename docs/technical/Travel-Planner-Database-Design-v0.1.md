# Database Design & ERD
## Travel Planner — WP-01.03

| Metadata | Keterangan |
|---|---|
| Versi | 0.1 |
| Tanggal | 18 Desember 2026 |
| Status | Draft desain database fisik untuk review |
| Baseline | PRD v0.2; TDD v0.1; System Architecture v0.1; IA & User Flow v0.1 |
| Platform | PostgreSQL di Supabase (usulan) |
| Fase | Phase 01 — Technical Planning |
| Produk | Travel Planner, working title |

## 0. Ringkasan

Database relational PostgreSQL menjadi source of truth untuk katalog yang telah diotorisasi, akun, perjalanan tersimpan, revision history, share link dan pemrosesan generation job. Draf guest tetap di IndexedDB; tidak dibuat trip cloud sampai pengguna memilih simpan atau bagikan dan login. Kedua metode itinerary berbagi schema revision dan candidate accounting. Tidak menyimpan raw Google Maps responses, route geometry, maupun ETA/jarak provider tanpa izin spesifik; RouteLeg tetap DTO runtime.

Dokumen ini menetapkan **24 tabel aplikasi inti** dan satu tabel identitas eksternal (auth.users), data dictionary, constraint, indeks, kebijakan akses, transaksi, seed/fixture dan migration plan. Ini bukan migration yang telah dijalankan. SQL di bagian akhir adalah pola parsial untuk handoff ke Phase 02. Nama/type/default, batas retensi, dan budget perlu review. File pendamping ERD PNG menggambarkan seluruh tabel inti; diagram Mermaid berikut memisahkan domain supaya lebih mudah dibaca.

## 1. Database architecture and design decisions

| Schema | Tabel | Akses |
|---|---:|---|
| auth (managed Supabase) | 1 (auth.users; bukan tabel aplikasi) | Identity platform; database aplikasi hanya referensi ID |
| public — Discovery | 7 | Baca katalog terbit melalui projection/grants terkontrol, bukan semua kolom |
| public — Trip/Revision | 8 | Baca sesuai owner/RLS; mutasi melalui use case transaksi |
| private — Provenance & reference | 2 | Internal authorized roles only |
| private — Jobs, quota, operation keys & sharing | 7 | Direct client access denied |
| Total aplikasi | 24 | Satu database per environment |

Keputusan usulan:
1. PostgreSQL relational dan normalized; JSONB hanya untuk snapshot terstruktur/versioned, metadata/provenance whitelist, locks dan job payload yang benar-benar perlu, bukan pengganti foreign keys.
2. UUID PK untuk internal entity, slug unik untuk URL public yang stabil. Tidak memakai nama tempat atau Place ID sebagai PK.
3. Revision immutable setelah accepted, active pointer pada trip, optimistic version untuk semua perubahan cloud. Proposal transient pada job; tidak perlu menyimpan semua percobaan.
4. Destinasi dan aktivitas berbeda dari venue fisik. Pura Uluwatu dan Tari Kecak dapat merujuk satu venue, namun tetap dua aktivitas yang dapat dipilih.
5. Catalog source dan asset license harus dapat diaudit. Google reference bukan source catalog. Koordinat durable hanya dari sumber independen yang mengizinkan.
6. Queue PostgreSQL ber-lease dan quota ledger (sesuai SAD); tidak membutuhkan microservice/database lain untuk pilot.
7. Minimum akun Supabase Auth, tidak ada tabel password lokal atau profil ekstra wajib. Share token digest disimpan server-side; link pin ke satu accepted revision.
8. Batas sementara PRD: 1–7 hari, maksimal 20 pilihan eksplisit / candidate pool scheduler bounded. Expiry, budget dan candidate cap final tetap configurable.

## 2. Entity Relationship Diagram (ERD)

Notasi: 1 = satu; 0..1 = opsional satu; 0..N = banyak. Mermaid crow's-foot. Detail FK gabungan, nullable dan lifecycle ada di data dictionary dan constraint matrix.

### 2.1 Katalog dan provenance

```mermaid
erDiagram
  REGIONS o|--o{ REGIONS : parent
  REGIONS ||--o{ VENUES : contains
  REGIONS ||--o{ DESTINATIONS : contains
  VENUES o|--o{ DESTINATIONS : hosts
  DESTINATIONS ||--o{ DESTINATION_CATEGORIES : classified
  CATEGORIES ||--o{ DESTINATION_CATEGORIES : assigned
  DESTINATIONS ||--o{ DESTINATION_SCHEDULES : has
  DESTINATIONS ||--o{ DESTINATION_ASSETS : illustrates
  DESTINATIONS ||--o{ PLACE_REFERENCES : references
  DATA_SOURCES ||--o{ REGIONS : documents
  DATA_SOURCES ||--o{ VENUES : documents
  DATA_SOURCES ||--o{ DESTINATIONS : documents
  DATA_SOURCES ||--o{ DESTINATION_SCHEDULES : documents
  DATA_SOURCES ||--o{ DESTINATION_ASSETS : documents
```

### 2.2 Perjalanan, selection dan itinerary revision

```mermaid
erDiagram
  AUTH_USERS ||--o{ TRIPS : owns
  REGIONS ||--o{ TRIPS : planned_in
  TRIPS ||--|| TRIP_PREFERENCES : has
  TRIPS ||--o{ TRIP_SELECTIONS : selects
  DESTINATIONS ||--o{ TRIP_SELECTIONS : selected
  TRIPS ||--o{ ITINERARY_REVISIONS : versions
  TRIPS o|--o| ITINERARY_REVISIONS : active
  ITINERARY_REVISIONS ||--o{ REVISION_CANDIDATES : accounts
  DESTINATIONS ||--o{ REVISION_CANDIDATES : identifies
  ITINERARY_REVISIONS ||--|{ ITINERARY_DAYS : contains
  ITINERARY_DAYS ||--o{ ITINERARY_ITEMS : schedules
  REVISION_CANDIDATES ||--o| ITINERARY_ITEMS : placed
  REVISION_CANDIDATES ||--o| UNSCHEDULED_ITEMS : omitted
```

Catatan: satu candidate accepted harus tepat salah satu antara scheduled atau unscheduled; cross-table XOR ditegakkan validator + commit transaction, bukan cukup dengan kardinalitas diagram. Revisi yang belum dibuat dapat berjumlah nol. Trip preferences 1:1 dibuat atomically. Active pointer opsional dan harus menunjuk revision dari trip yang sama.

### 2.3 Guest, generation dan quota control

```mermaid
erDiagram
  AUTH_USERS o|--o{ GENERATION_JOBS : account_scope
  GUEST_SESSIONS o|--o{ GENERATION_JOBS : guest_scope
  TRIPS o|--o{ GENERATION_JOBS : optional_context
  GENERATION_JOBS o|--o{ QUOTA_RESERVATIONS : provider_attempts
  QUOTA_RESERVATIONS ||--|{ QUOTA_RESERVATION_ALLOCATIONS : consumes
  QUOTA_BUCKETS ||--o{ QUOTA_RESERVATION_ALLOCATIONS : budget
  AUTH_USERS ||--o{ OPERATION_KEYS : idempotent_mutations
```

Job memiliki tepat satu scope account XOR guest; guest tidak mempunyai cloud trip. Quota reservation bisa untuk generation atau request detail/live map (tanpa job). Reservation allocations mengalokasikan unit yang sama ke bucket global, actor dan job jika ada, bukan menghitung jumlah biaya tiga kali.

### 2.4 Read-only sharing

```mermaid
erDiagram
  AUTH_USERS ||--o{ SHARE_LINKS : owns
  TRIPS ||--o{ SHARE_LINKS : belongs
  ITINERARY_REVISIONS ||--o{ SHARE_LINKS : pins
```

Share link hanya menunjuk revision accepted dari trip yang sama dan owner yang sama. Public recipient tidak menjadi user/member dan tidak memperoleh database permissions.

## 3. Table inventory

| Domain | Schema.table | Purpose |
|---|---|---|
| Catalog | public.regions | Wilayah, hierarki, status dukungan dan timezone |
| Catalog | public.categories | Tag/minat wisata |
| Catalog | public.venues | Lokasi fisik independen yang dapat dipakai banyak aktivitas |
| Catalog | public.destinations | Tempat/aktivitas yang bisa dipilih |
| Catalog | public.destination_categories | Relasi M:N kategori |
| Catalog | public.destination_schedules | Jam buka, slot event, closure |
| Catalog | public.destination_assets | Aset gambar berizin dan atribusi |
| Provenance | private.data_sources | Record sumber/lisensi/izin/verifikasi |
| Reference | private.place_references | Referensi eksternal yang boleh disimpan |
| Trip | public.trips | Owner, wilayah, versi aktif |
| Trip | public.trip_preferences | Preferensi mutable untuk draf cloud |
| Trip | public.trip_selections | Pilihan eksplisit pengguna |
| Trip | public.itinerary_revisions | Accepted immutable itinerary + snapshot context |
| Trip | public.revision_candidates | Candidate accounting, nama snapshot berizin, provenance |
| Trip | public.itinerary_days | Hari, tanggal lokal dan jendela aktif |
| Trip | public.itinerary_items | Aktivitas terjadwal |
| Trip | public.unscheduled_items | Candidate belum terjadwal dan alasan |
| Internal | private.guest_sessions | Identitas opaque sesi tamu sementara |
| Internal | private.generation_jobs | Fingerprint, lifecycle, lease, proposal yang diizinkan |
| Cost | private.quota_buckets | Unit budget per periode, scope dan SKU |
| Cost | private.quota_reservations | Reserve/dispatch/settle satu attempt |
| Cost | private.quota_reservation_allocations | Alokasi ke beberapa bucket transaksional |
| Internal | private.operation_keys | Idempotensi cloud save, accept, delete, share |
| Sharing | private.share_links | Hash token, fixed revision, status revoke/expiry |

Tidak ada tabel route cache, booking, payments, budgets perjalanan, review scraping, perangkat GPS, atau PNG blob pada MVP. VisualExport adalah metadata opsional fase berikutnya; template ID/version tersedia sebagai konfigurasi aplikasi, preview/PNG dibuat client dari revision aktif. Preference tipe JSONB hanya sesuai schema, tidak menyimpan raw provider data.

## 4. Data dictionary – convention

Notasi: PK primary key; FK foreign key; UQ unique; NN NOT NULL. Kolom tanpa tanda ? adalah NN kecuali dijelaskan; ? berarti NULL diizinkan. UUID default gen_random_uuid() untuk surrogate PK saja (kecuali FK-as-PK); created_at/updated_at memakai timestamptz default now(), UTC audit. updated_at diubah oleh controlled trigger/use case. Referensi enum awal berupa text + CHECK supaya perubahan migration relatif sederhana.

Domain common: publication = draft/published/archived; data_source status = pending/approved/withdrawn; mode = manual/auto; pace = relaxed/balanced/packed; initial transport = car; job status = queued/running/ready/partial/failed/cancelled. Nilai final mode/pace dikunci dalam API WP-01.04. Semua label user-facing id-ID dipetakan dari code, bukan string bahasa UI disimpan sebagai enum.

### 4.1 private.data_sources

| Field | PostgreSQL type | Constraint / purpose |
|---|---|---|
| id | uuid | PK |
| source_type | text | curated, official, licensed, user_authored, synthetic_test, external_reference |
| publisher | text | source owner |
| source_uri? | text | bukan credential/signed URL |
| license_code? | text | identifier/name |
| rights | jsonb | flags display, durable_storage, scheduling, derived_storage, share, export; default deny per use |
| permitted_fields | jsonb | whitelist field group dan rights; schema-validated |
| review_status | text | pending/approved/withdrawn |
| reviewed_at? | timestamptz | review time |
| verified_at? | timestamptz | information verification |
| valid_until? | timestamptz | future if set |
| notes? | text | internal only, restricted |
| created_at, updated_at | timestamptz | audit |

Provenance pada satu row mengacu source yang meliputi seluruh field yang terisi. Bila sources berbeda per atribut, gunakan provenance JSON whitelist berisi field→source UUID pada row catalog dan validasi existence/rights di publish transaction; jangan membiarkan source ID dekoratif menutupi data tak berizin. Source withdrawal memblokir display/share/export field terdampak, termasuk revision snapshot. Tidak menganggap approved legal certificate otomatis; operator review mandatory.

### 4.2 public.regions

| Field | Type | Constraint / purpose |
|---|---|---|
| id | uuid | PK |
| parent_id? | uuid | self FK regions.id, RESTRICT |
| slug | text | UQ stable URL |
| name | text | nonblank, tidak unique karena bisa sama |
| admin_type | text | province, regency, city, district, supported_area |
| country_code | char(2) | default ID |
| time_zone | text | IANA TZ validated |
| supported | boolean | default false |
| publication | text | default draft |
| source_id | uuid | FK private.data_sources.id RESTRICT |
| provenance | jsonb | allowed source refs; default {} |
| created_at, updated_at | timestamptz | audit |

No parent cycles; parent/descendant coverage rule di catalog use case. Pilot filter uses exact supported region unless approved mapping to descendants, no automatic global search. Region timezone server-controlled.

### 4.3 public.categories

| Field | Type | Constraint / purpose |
|---|---|---|
| id | uuid | PK |
| slug | text | UQ |
| name | text | budaya, pantai, alam etc. tags curated |
| active | boolean | default true |
| sort_order | integer | >=0 default 0 |
| created_at, updated_at | timestamptz | audit |

Tags curated by application (own taxonomy). Active false hides from new discovery, not necessarily historic selected records.

### 4.4 public.venues

| Field | Type | Constraint / purpose |
|---|---|---|
| id | uuid | PK; UQ(id,region_id) |
| region_id | uuid | FK regions RESTRICT |
| name | text | nonblank |
| latitude?, longitude? | numeric(9,6) | both null or valid pair, independent authorized coordinates only; ±90 / ±180 |
| location_label? | text | own/authorized coarse label |
| source_id | uuid | FK data_sources RESTRICT |
| provenance | jsonb | default {} |
| publication | text | default draft |
| created_at, updated_at | timestamptz | audit |

Venue supports distance/travel port input; no copying Place coordinates into this permanent table. Venue may host multiple visit activities with different windows.

### 4.5 public.destinations

| Field | Type | Constraint / purpose |
|---|---|---|
| id | uuid | PK; UQ(id,region_id) |
| region_id | uuid | FK regions RESTRICT |
| venue_id? | uuid | FK(venue_id,region_id)→venues(id,region_id) RESTRICT |
| slug | text | UQ(region_id,slug) |
| name | text | nonblank |
| kind | text | attraction/event/experience |
| description? | text | authorized own text |
| default_visit_minutes? | smallint | >0 <=1440 if known |
| availability_status | text | known/unknown/needs_review |
| publication | text | default draft |
| source_id | uuid | FK data_sources RESTRICT |
| provenance | jsonb | field source map; default {} |
| created_at, updated_at | timestamptz | audit |

If venue unavailable, no invented location. Display information warning; route may remain unknown. Archive referenced records instead of hard delete to keep relational history; rights withdrawal hides text/assets.

### 4.6 public.destination_categories

| Field | Type | Constraint / purpose |
|---|---|---|
| destination_id | uuid | PK component; FK destinations CASCADE |
| category_id | uuid | PK component; FK categories RESTRICT |
| created_at | timestamptz | audit |

Composite PK(destination_id,category_id); reverse category index for discovery.

### 4.7 public.destination_schedules

| Field | Type | Constraint / purpose |
|---|---|---|
| id | uuid | PK |
| destination_id | uuid | FK destinations CASCADE |
| schedule_kind | text | open_window / event_slot / closed |
| weekday? | smallint | ISO 1–7 |
| local_date? | date | one concrete day |
| start_minute?, end_minute? | smallint | local minute 0..1440, half-open interval |
| confirmation_status | text | verified/estimated/unknown |
| source_id | uuid | FK data_sources RESTRICT |
| verified_at? | timestamptz | when checked |
| created_at, updated_at | timestamptz | audit |

Exactly one weekday/local_date. For open_window/event_slot require both start/end and 0<=start<end<=1440. Closed with both null represents full-day closure; both present represents window closure. Date override wins over weekly; conflicting slots/unknown data flagged, not guessed. Overnight hours split by local calendar day; actual event slot requires date verification before marked confirmed. No known row ≠ closed or always open. Availability resolution and timezone/date rules tested in WP-01.05.

### 4.8 public.destination_assets

| Field | Type | Constraint / purpose |
|---|---|---|
| id | uuid | PK |
| destination_id | uuid | FK destinations CASCADE |
| storage_key | text | UQ; controlled app asset reference, not provider URI |
| alt_text | text | accessibility label |
| attribution? | text | if license demands |
| sort_order | integer | >=0 |
| source_id | uuid | FK data_sources RESTRICT |
| publication | text | default draft |
| created_at, updated_at | timestamptz | audit |

Publication/export require rights display/share/export respectively. If revoked, deny future asset delivery via controlled delivery, purge permitted CDN caches; cannot recall previously downloaded image. Do not use Google photo storage as catalog asset.

### 4.9 private.place_references

| Field | Type | Constraint / purpose |
|---|---|---|
| id | uuid | PK |
| destination_id | uuid | FK destinations CASCADE |
| provider | text | google initially |
| external_place_id | text | nonblank |
| verified_at? | timestamptz | last reference check |
| status | text | active/stale/disabled |
| created_at, updated_at | timestamptz | audit |

UQ(destination_id,provider,external_place_id); partial unique active per destination/provider if chosen canonical reference. Do not globally unique external_place_id: multiple activities may share one provider location. Only exempt reference ID stored, no raw Places object. Place ID can be stored under Google exception [R3], re-check license and status for billing account at Phase 07.

## 5. Data dictionary — trips and itinerary

### 5.1 public.trips

| Field | Type | Constraint / purpose |
|---|---|---|
| id | uuid | PK; UQ(id,owner_id) |
| owner_id | uuid | FK auth.users.id CASCADE |
| region_id | uuid | FK regions RESTRICT |
| title | text | nonblank, <=120 chars proposed |
| client_draft_id? | uuid | UQ(owner_id,client_draft_id) partial when present; stable import key |
| status | text | draft/saved/archived, default draft |
| active_revision_id? | uuid | composite FK(id,active_revision_id)→revisions(trip_id,id) |
| row_version | bigint | >=1 default 1 |
| created_at, updated_at | timestamptz | audit |

Create after authenticated explicit save/import. No trips shared by default. Region change with existing accepted revision creates a new trip or reviewed invalidation; MVP recommend immutable region. Active pointer set only under trusted accept transaction. Deletion clear pointer then cascade trip; deferrable FK NO ACTION allows atomic cycle cleanup. Account deletion use same explicit cleanup orchestration then delete auth identity.

### 5.2 public.trip_preferences

| Field | Type | Constraint / purpose |
|---|---|---|
| trip_id | uuid | PK/FK trips CASCADE |
| mode | text | manual/auto |
| days | smallint | 1..7 |
| start_date? | date | null if unconfirmed |
| time_zone | text | IANA, from region |
| transport | text | car initially |
| pace | text | relaxed/balanced/packed |
| daily_start_minute | smallint | 0..1439 |
| daily_end_minute | smallint | 1..1440 > start |
| start_point?, end_point? | jsonb | typed user/authorized point DTO |
| interests | jsonb | dedup array category UUIDs, validated against catalog |
| updated_at | timestamptz | audit |

Point DTO: label (private), kind (area/destination/user_location), authorized reference ID or independent coordinate if permitted, resolution status. No raw geocoder result. App validates shape + bounded JSON size; no mixed browser timezone. Start/end required or unresolved for route-ready, may be null draft. Interests JSON intentionally bounded metadata, no FK per list element; validate at mutation and generation. Later normalize if query needs change.

### 5.3 public.trip_selections

| Field | Type | Constraint / purpose |
|---|---|---|
| trip_id | uuid | PK component FK trips CASCADE |
| destination_id | uuid | PK component FK destinations RESTRICT |
| required | boolean | default false; explicit selection accounting regardless |
| priority | smallint | >=0 default 0 |
| lock_spec? | jsonb | user day/slot/order lock, schema-validated |
| created_at, updated_at | timestamptz | audit |

Composite PK prevents duplicate. Mode switch retains list; auto uses only explicit choices intended for new mode (required IDs and chosen inclusion according to reviewed WP-01.04 rule). Do not drop selections on mode switch. Region/support match validated service-side; explicit unavailable ID produces report and never fabricated schedule. Derived recommendations live in revision candidates, not in mutable trip selections unless user explicitly adds.

### 5.4 public.itinerary_revisions

| Field | Type | Constraint / purpose |
|---|---|---|
| id | uuid | PK; UQ(trip_id,id) |
| trip_id | uuid | FK trips CASCADE |
| version | integer | >=1; UQ(trip_id,version) |
| base_revision_id? | uuid | FK(trip_id,base_revision_id)→revisions(trip_id,id), DEFERRABLE NO ACTION |
| accepted_at | timestamptz | set on commit; immutable revision |
| engine_version | text | scheduler version |
| schema_version | smallint | >=1 |
| mode | text | manual/auto |
| days | smallint | 1..7 |
| start_date? | date | date-only |
| time_zone | text | IANA snapshot |
| validation_status | text | ready/partial; partial visibly flagged |
| partial_acknowledged | boolean | true required if partial |
| input_snapshot | jsonb | accepted allowed preferences, explicit set, locks and constraints |
| warnings | jsonb | array of typed warning codes, affected IDs and context, no provider payload |
| result_provenance | jsonb | source refs, permission/version policy for durable output |

New revision on accept only; pending proposal job results remain temporary. Record accepted revision of identical input does not require idempotency replay to create new row. Accepted revision header immutable; child rows immutable as a group; deletion only via owner trip/account cleanup with audited path. The version counter chosen under trip row lock. Snapshot stores title/prefs where required for fixed share projection; do not load mutable trip title into previous share if pinned revision semantics.

### 5.5 public.revision_candidates

| Field | Type | Constraint / purpose |
|---|---|---|
| revision_id | uuid | PK component FK revisions CASCADE |
| destination_id | uuid | PK component FK destinations RESTRICT |
| origin | text | explicit / recommended |
| required | boolean | explicit mandatory or lock |
| name_snapshot | text | durable authorized display name |
| source_id | uuid | FK data_sources RESTRICT |
| reason_codes | jsonb | bounded array of recommendation/grouping codes |
| lock_spec? | jsonb | immutable day/time/order intent |
| visit_minutes_snapshot? | smallint | >0 <=1440 when known |

Candidate set comprises all explicit attempted IDs including unplaced and the recommended candidates proposed to user. Not all catalog scoring candidates need persistence. Snapshot preserve prior authorized name if catalog edits; rights withdrawal re-evaluate before display/export/share. UQ via composite PK allows item FK and unscheduled FK. No raw model scores needed; reasons explain recommendations.

### 5.6 public.itinerary_days

| Field | Type | Constraint / purpose |
|---|---|---|
| id | uuid | PK; UQ(revision_id,id) |
| revision_id | uuid | FK revisions CASCADE |
| day_index | smallint | 1..7; UQ(revision_id,day_index) |
| local_date? | date | null when start date null; else start+day_index−1 |
| start_minute | smallint | 0..1439 |
| end_minute | smallint | 1..1440 > start |
| day_status | text | planned/flexible |

All 1..revision.days contiguous exactly once; flexible allowed no activities (or explicit free time if UI renders from gaps). Cross-row date consistency and count enforced in accept transaction.

### 5.7 public.itinerary_items

| Field | Type | Constraint / purpose |
|---|---|---|
| id | uuid | PK |
| revision_id | uuid | composite FK with day and candidate |
| day_id | uuid | FK(revision_id,day_id)→days(revision_id,id) CASCADE |
| destination_id | uuid | FK(revision_id,destination_id)→revision_candidates CASCADE |
| sequence_no | smallint | >=1; UQ(day_id,sequence_no) |
| start_minute | smallint | >=0 |
| visit_minutes | smallint | >0 |
| locked | boolean | default false |
| schedule_status | text | estimated/confirmed_window/unknown_availability |

CHECK start_minute<1440 and start_minute+visit_minutes<=1440; UQ(revision_id,destination_id) ensures once per revision. End minute derived from start+duration, not independently editable. Use minute-based wall time to avoid timezone conversion, date/timeZone at day/revision. No durable raw travel leg or polyline; render travel segments from live permitted route DTO or independent authorized estimate; time between visits is scheduled gap, not implied ETA. If travel costs unknown, mark warning, never zero. Within-day chronological order, work window, non-overlap, route feasibility and locks checked by engine + accept before committing.

### 5.8 public.unscheduled_items

| Field | Type | Constraint / purpose |
|---|---|---|
| revision_id | uuid | PK component |
| destination_id | uuid | PK component |
| reason_codes | jsonb | nonempty typed array |
| detail? | text | sanitized app-generated message |
| suggested_actions | jsonb | typed actions (add day/drop with consent/adjust constraints) |

Composite FK(revision_id,destination_id)→revision_candidates CASCADE. Exactly one item or unscheduled row per revision candidate enforced in accept transaction. Missing catalog ID from malicious/stale request returns validation error/typed job outcome before durable commit, preserving local selection; archived legitimate destination may still be represented as unscheduled with allowed name or generic unavailable label. No silent removal.

## 6. Data dictionary — internal jobs, quota and shares

### 6.1 private.guest_sessions

| Field | Type | Constraint / purpose |
|---|---|---|
| id | uuid | PK; opaque internal scope |
| session_token_hash | bytea | UQ, 32-byte digest of random high entropy secret |
| created_at | timestamptz | audit |
| expires_at | timestamptz | >created_at |
| revoked_at? | timestamptz | explicit invalidation |

Secure time-limited cookie; only server resolves token to ID. No raw guest token, IP history or browser fingerprint by default. Expiry policy is configurable TBD. Cleanup expires jobs and revokes access, then removes payloads after settlement. Guest draf actual data remains on device, not in session table.

### 6.2 private.generation_jobs

| Field | Type | Constraint / purpose |
|---|---|---|
| id | uuid | PK |
| owner_id? | uuid | FK auth.users CASCADE; account scope |
| guest_session_id? | uuid | FK guest_sessions CASCADE; guest scope |
| trip_id? | uuid | FK(trip_id,owner_id)→trips(id,owner_id) CASCADE (app fences jobs first) |
| base_revision_id? | uuid | FK(trip_id,base_revision_id)→revisions(trip_id,id) CASCADE when cloud context |
| base_row_version? | bigint | expected cloud version |
| idempotency_key | text | bounded length, request-scoped |
| input_fingerprint | bytea | 32-byte hash over canonical normalized snapshot + context |
| schema_version | smallint | >=1 |
| engine_version | text | compatible worker version |
| input_snapshot | jsonb | schema-validated bounded allowed/user inputs only |
| status | text | queued/running/ready/partial/failed/cancelled |
| stage? | text | validate/candidates/routing/schedule/validate_result |
| attempt_count | integer | >=0 default 0 |
| available_at | timestamptz | next available execution |
| deadline_at | timestamptz | total job deadline |
| lease_until? | timestamptz | running claim expiration |
| fencing_token | bigint | >=0 default 0, monotonic |
| cancel_requested_at? | timestamptz | cooperative cancellation |
| result_proposal? | jsonb | allowed durable projection; no raw results |
| error_code? | text | safe public classification |
| created_at, updated_at | timestamptz | audit |
| finished_at? | timestamptz | terminal time |
| expires_at | timestamptz | retention window |

CHECK exactly one owner_id or guest_session_id present. If trip_id nonnull require owner_id and base_row_version (>=1); base_revision needs trip_id. Job may be account generation without saved trip. Immutable input after enqueue. Positive bounded deadlines; expires_at after deadline + approved retention. Unique partial index account and guest scopes separately for idempotency key. Stage semantics from SAD. Terminal state write requires current token/lease, not cancelled; terminal job never reopened, retry is new job/key after UI review unless internal retry of nonterminal job. Job cleanup can't delete accepted trip. Job SKU ledger survives loss of payload via nullable job reference and separate lifecycle. Account/guest/trip delete sets cancellation, guards finalize, removes payload or deletes job following FK strategy, while financial reservations are settled conservatively. Expired session/job tokens deny read immediately.

### 6.3 private.quota_buckets

| Field | Type | Constraint / purpose |
|---|---|---|
| id | uuid | PK |
| scope_type | text | global/actor/job |
| scope_key | text | opaque server-derived key; GLOBAL constant or HMAC actor key or job UUID string |
| metric | text | approved SKU code or request/admission unit |
| period_start, period_end | timestamptz | start < end |
| limit_units | bigint | >=0 |
| reserved_units | bigint | >=0 default 0 |
| consumed_units | bigint | >=0 default 0 |
| created_at, updated_at | timestamptz | audit |

UQ(scope_type,scope_key,metric,period_start,period_end). Canonical period determined server-side, cannot client manipulate; job-level window is job lifetime. Reserved + consumed <= limit enforced for admissions; if external actual unexpectedly exceeds reserved, record variance/alert and block new admission rather than falsify cost or silently truncate. Reserve worst-case units first, including extra request elements and retries. Limit changes only authorized; lowering below existing usage blocks subsequent calls (avoid constraint preventing accurate reconciliation). No arbitrary quota values hard-coded before cost approval.

### 6.4 private.quota_reservations

| Field | Type | Constraint / purpose |
|---|---|---|
| id | uuid | PK |
| job_id? | uuid | FK jobs ON DELETE SET NULL |
| actor_key | text | opaque quota subject; not raw token/email |
| attempt_key | text | globally unique server-generated attempt identifier |
| metric | text | target SKU/request metric |
| reserved_units | bigint | >0 |
| accounted_units | bigint | >=0 default 0 |
| state | text | reserved/dispatched/settled/released/uncertain |
| expires_at | timestamptz | reserve timeout; not automatic release if dispatched |
| dispatched_at? | timestamptz | before provider attempt |
| settled_at? | timestamptz | settlement/correction |
| created_at, updated_at | timestamptz | audit |

Reservation is single logical provider attempt. If several SKUs potentially billed, reserve each independently under common attempt grouping in service transaction before dispatch. Reserve usage across global+actor+job buckets; for live details no job bucket. UNKNOWN billed request counted conservatively; never release dispatched uncertain units simply due TTL, reconcile against provider billing as appropriate. Separate reservation for each retry. Request admission / job concurrency controlled independently by scoped bucket and queue lease counts; provider quota not confused with free plan entitlements.

### 6.5 private.quota_reservation_allocations

| Field | Type | Constraint / purpose |
|---|---|---|
| reservation_id | uuid | PK component FK reservations RESTRICT |
| bucket_id | uuid | PK component FK buckets RESTRICT |
| reserved_units | bigint | >0; matches reservation per applicable bucket |
| accounted_units | bigint | >=0; reflects settled amount |
| created_at, updated_at | timestamptz | audit |

Composite PK prevents double allocation. Allocate exactly once per required scope; check metric/period/subject match in transaction. Lock affected buckets in deterministic UUID order to avoid deadlock. Reserve/check/update/insert reservation + allocations atomic. Reconcile bucket counters vs allocations; do not sum duplicated allocations as external bill. Retention of cost ledger minimized/pseudonymized and approved; remove identity linkage after data deletion/retention where possible, preserve aggregate usage controls and anonymized billing totals.

### 6.6 private.operation_keys

| Field | Type | Constraint / purpose |
|---|---|---|
| id | uuid | PK |
| owner_id | uuid | FK auth.users CASCADE |
| operation | text | import_draft/accept_revision/delete_trip/create_share/revoke_share |
| idempotency_key | text | bounded |
| request_fingerprint | bytea | 32-byte hash |
| target_id? | uuid | opaque logical result ID; not general FK across entities |
| result_code | text | safe terminal outcome; no private raw payload |
| created_at, expires_at | timestamptz | lifecycle |

UQ(owner_id,operation,idempotency_key). On replay same fingerprint return same authorized result metadata; different -> conflict. Deleted target returns terminal safe result or unavailable, never recreated. For create_share, plaintext token only returned at creation; repeat returns link ID (no raw URL recovery) and UI can revoke/create new link explicitly if one-time response lost. Do not store token in operation result. Expiry must cover retry window and avoid accidentally double import; import durable draft_id uniqueness or stable import key beyond TTL (see §7). For deletion replay no resurrection; account-level deletion lifecycle handled separately by authorized use case.

### 6.7 private.share_links

| Field | Type | Constraint / purpose |
|---|---|---|
| id | uuid | PK |
| owner_id | uuid | FK auth.users CASCADE |
| trip_id | uuid | FK(trip_id,owner_id)→trips(id,owner_id) CASCADE |
| revision_id | uuid | FK(trip_id,revision_id)→revisions(trip_id,id) CASCADE |
| token_hash | bytea | UQ, 32-byte digest |
| projection_version | integer | >=1 |
| projection_policy | jsonb | strict whitelist shareable fields; no owner-private data |
| created_at | timestamptz | audit |
| expires_at? | timestamptz | if set >created_at |
| revoked_at? | timestamptz | owner revoke timestamp |

Token random ≥128 bits (recommended 256 bits), base64url URL; store digest and constant-time verification in server logic where applicable. No raw token in analytics/DB/operation_keys. Link always pins accepted revision; projection computed from that revision only plus current license eligibility. Never read mutable start/end/hotel/owner profile. Public view no-store, noindex, no-referrer; validated token every fetch. Expired/revoked links unavailable. Revocation can't retract copied PNG/screenshot. Cloud trip deletion removes access; link not reissued with same token.

## 7. Constraint, indexing and lifecycle plan

### 7.1 Database enforcement vs transaction invariants

| Constraint | DB enforcement | Application/database transaction check |
|---|---|---|
| Unique region slug, destination slug per region | UNIQUE | Normalize slugs; no collision |
| Same-region venue | composite FK | Verify supported region mapping and publish |
| Region parent no cycles | FK only | validate ancestry in publish mutation |
| Sources/rights | source FK | authorized field/group, review current rights; no unapproved publish |
| Dedup selections/categories | composite PK | toggle idempotent; mode switching retains choices |
| One prefs row per trip | prefs PK/FK | create trip+prefs transaction |
| Active revision from same trip | composite FK deferrable | revision accepted, version increment atomically |
| Unique activities per revision | UQ(revision_id,destination_id) | all explicit choices accounted |
| Same-revision candidate/day | composite FKs | exactly 1 outcome placed/unplaced; contiguous days |
| Local times | CHECK bounds | order/no overlap/window/travel+buffers/locks |
| Immutable revision | revoke direct writes/controlled transaction | accept snapshot only, no edit in place |
| One actor scope job | CHECK XOR | verify scope from session and trip owner |
| One idempotent request | partial UNIQUE; operation UQ | canonical fingerprint replay/mismatch |
| Atomic quota | PK/UQ, nonnegative | locks and all-or-none scoped reserve/settle |
| Same-trip share revision + owner | composite FKs | accepted, source eligibility, token policy |
| Import draft no duplicate across TTL | UQ(owner_id,client_draft_id) when present | persist immutable origin draft UUID on trip; same draft import returns existing authorized trip, intentional clone gets new ID |

Implementation note: **trips.client_draft_id** is nullable for account-created trip; partial UQ owner+client_draft_id for explicit imports. If imported trip is deleted, retain a minimized operation tombstone for approved retry window, so retry does not immediately recreate. Re-import after explicit new action can require new draft UUID. No global uniqueness because same local draft reference may be imported by a different account only via explicit authorized action.

### 7.2 Proposed indexes

PK/UQ create uniqueness indexes; PostgreSQL does not automatically index referencing FK columns in all cases, create targeted indexes [R1]. Avoid redundant indexes; validate EXPLAIN ANALYZE on staging with synthetic size profiles.

| Table | Key index / condition |
|---|---|
| regions | (parent_id), (publication,supported), normalized name search index after benchmark |
| venues | (region_id,publication) |
| destinations | (region_id,publication,id), (venue_id), optional text/trigram search if extension approved |
| destination_categories | (category_id,destination_id) |
| destination_schedules | (destination_id,local_date), (destination_id,weekday) |
| destination_assets | (destination_id,publication,sort_order) |
| place_references | (destination_id,provider,status), allowed reference unique keys |
| trips | (owner_id,updated_at DESC), (region_id), UQ(owner_id,client_draft_id) partial |
| trip_selections | (destination_id) for reverse FK |
| itinerary_revisions | UQ(trip_id,version), UQ(trip_id,id), (trip_id,base_revision_id) |
| revision_candidates | (destination_id) |
| itinerary_days | UQ(revision_id,day_index), UQ(revision_id,id) |
| itinerary_items | UQ(day_id,sequence_no), UQ(revision_id,destination_id), FK index if not covered |
| unscheduled_items | PK(revision_id,destination_id) |
| guest_sessions | UQ(session_token_hash), (expires_at) |
| generation_jobs | partial (available_at,created_at,id) WHERE status=queued; partial (lease_until) WHERE running; (expires_at); (trip_id); scoped UQ keys; account/guest scope indexes as needed |
| quota_buckets | UQ(scope_type,scope_key,metric,period_start,period_end); (period_end) |
| quota_reservations | UQ(attempt_key), (job_id), (state,expires_at), (actor_key,created_at) |
| quota_reservation_allocations | (bucket_id,reservation_id) |
| operation_keys | UQ(owner_id,operation,idempotency_key); (expires_at) |
| share_links | UQ(token_hash), (owner_id,created_at), (trip_id,revision_id), (expires_at) |
| data_sources / catalog | (review_status,valid_until), indexes source_id where needed; withdrawal propagation query |

### 7.3 Deletion and retention

| Data group | Policy |
|---|---|
| Catalog | Archive referenced destinations/regions; no source deletion while referenced; rights withdrawal prevents further display/export and public access even if historical |
| Account | Explicit authenticated erase; revoke all shares, cancel jobs/fence, clear private payloads and trips, settle accounting, delete identity. Account deletion orchestration tested rather than treating Auth cascade as entire workflow |
| Trip | Owner-only transaction clear active pointer; cascade preferences/selections/revisions/children/share links; cancel/delete related jobs; preserve only minimal retry record/approved accounting |
| Guest | Expire/revoke access; cleanup job payload after TTL; no cloud trip generated by default |
| Job | Terminal state + expiry cleanup; preserve accepted revision independent; quota reservation job_id set null as needed |
| Quota | Retain as required for approved budget/billing/audit, unlink personal identity when possible; delete allocations before reservations/buckets when eligible |
| Share | Revoke immediately; no-store; retention TBD, references cascade trip deletion |
| Backups | Configurable retention, recovery test and reapply deletion policy after restore; no promise immediate backup purge |

Deadline/lease/TTL/backup retention, share expiry, consent and data retention legal review TBD before beta. Store only minimum data necessary. Private job state cannot preserve raw Google data (including derived unapproved output), even temporarily in durable JSONB. No raw Maps content in database, logs, IndexedDB, SW or CDN as default [R3–R4].

## 8. Row Level Security (RLS) and authorization

| Group | anon | authenticated owner | authenticated nonowner | Server/admin/worker |
|---|---|---|---|---|
| Public catalog | SELECT only published eligible projection | Same | Same | Curator writes via authorized path |
| Trip/revisions + children | deny | SELECT own per RLS; mutations via API/RPC | deny | narrowly authorized transaction |
| private.data_sources/place_references | deny | deny direct | deny | curator/provider projection |
| guest_sessions, jobs | deny direct | deny direct | deny | server scope check; worker restricted claim/finalize |
| quota buckets/reservations/allocations | deny | deny | deny | quota service dedicated functions |
| operation_keys | deny | deny | deny | owner-scoped service |
| share_links | deny direct | deny direct | deny | owner create/revoke or digest token lookup projection |

Supabase public schema exposure depends configuration/grants; do not expose private. Explicit grants and RLS enablement on every exposed table; allow select only safe catalog fields (column grants or safe projection, using invoker behavior and tests; privileged views/functions require review). RLS checks row access, not column redaction. For sources, publish status, asset and region eligibility must be enforced across parent lookups; no draft/unlicensed child leakage. Prefer BFF read queries for controlled metadata and asset URLs. Exposed readers should not get source internal notes; if field provenance contains internal ids, restrict column grant/projection. For ordinary cloud access use client context auth.uid() scoped query; no service_role credential on browser. Privileged service role bypasses RLS and must not be generic CRUD for user requests [R2]. Direct write grants revoked to avoid bypassing transaction invariants, even for owner. Controlled mutation RPC/application role verifies ownership and expected version. Default deny private schema, revoke public execute on internal functions, explicit grants to dedicated roles, schema-qualified names and fixed search_path; test SECURITY DEFINER ownership/search path if used. no anonymous branch that matches all rows.

### 8.1 Illustrative SQL patterns (not complete migration)

```sql
-- Example only: apply after both tables exist and in Phase 02 test DB.
alter table public.trips
  add constraint trips_active_revision_same_trip
  foreign key (id, active_revision_id)
  references public.itinerary_revisions (trip_id, id)
  deferrable initially deferred;

create unique index generation_account_idem_uq
  on private.generation_jobs (owner_id, idempotency_key)
  where owner_id is not null;
create unique index generation_guest_idem_uq
  on private.generation_jobs (guest_session_id, idempotency_key)
  where guest_session_id is not null;
-- Generation job table CHECK must require exactly one:
-- check ((owner_id is null) <> (guest_session_id is null))

alter table public.trips enable row level security;
revoke insert, update, delete on public.trips from anon, authenticated;
grant select on public.trips to authenticated;
create policy trips_owner_select on public.trips
  for select to authenticated
  using (owner_id = (select auth.uid()));

alter table public.itinerary_revisions enable row level security;
grant select on public.itinerary_revisions to authenticated;
revoke insert, update, delete on public.itinerary_revisions
  from anon, authenticated;
create policy revision_owner_select on public.itinerary_revisions
  for select to authenticated
  using (exists (
    select 1 from public.trips t
    where t.id = itinerary_revisions.trip_id
      and t.owner_id = (select auth.uid())
  ));
-- Extend equivalent child-chain policies; no direct share/job reads.
-- Do not grant all to anon/authenticated on private schema.
```

Example assumes referenced UQs and all tables already exist. Complete migration must revoke default/public grants as appropriate, ensure no alternative inherited privilege, define all catalog/child policies, service operations, function privileges and role creation. Do not run SQL snippets against production.

## 9. Core database transactions and recovery

### 9.1 Import or accept revision

1. Validate signed account, client_draft_id/operation key, input schema, region, allowed sources.
2. Lock matching trip row when present. For import use UQ(owner,client_draft_id) and idempotency fingerprint; cloud edit uses expected row_version and active revision.
3. Validate proposal belongs owner/session and no stale fingerprint; guest selected draft can be explicitly imported under signed account after verifying selected local snapshot and revalidating; no implicit access to other guest jobs.
4. Validate candidate set accounting, day/date/time/lock/non-overlap/travel known-or-warning and rights of every durable field. Partial requires explicit ack.
5. Insert revision, days, candidates, items, unscheduled in one transaction. Update active_revision_id, row_version, and preferences/selection if approved; write operation key. Retry return same committed result.
6. Any failure rolls back; previous active remains. If expected version mismatch return 409, show review, not last-write wins.

### 9.2 Claim, recover, finalize job

```sql
-- Illustrative one-statement transaction; worker role only.
with next_job as (
  select id
  from private.generation_jobs
  where status = 'queued'
    and available_at <= now()
    and deadline_at > now()
    and cancel_requested_at is null
  order by available_at, created_at, id
  limit 1
  for update skip locked
)
update private.generation_jobs j
set status = 'running',
    fencing_token = fencing_token + 1,
    attempt_count = attempt_count + 1,
    lease_until = least(deadline_at, now() + interval '20 seconds'),
    updated_at = now()
from next_job
where j.id = next_job.id
returning j.id, j.fencing_token, j.lease_until;
```

20 seconds **example only**, final configurable with heartbeat/retry target. Actual claim must filter supported engine/schema version, attempt cap, live scope/session/account and cancellation; reaper finalizes expired/cancelled jobs. SKIP LOCKED suitable for queue claim [R5], not a general query correctness mechanism. Commit lease before billable call. Worker renews with compare token/status/lease; before reserve/dispatch and finalize recheck current lease/deadline/cancel. Finalize update where status running AND fencing token matches AND lease/deadline valid AND no cancel; if zero rows stale worker discards proposal. Lease reaper invalidates old claim and requeues only within deadline and attempts. Cancel queued immediately; running sets request and cooperative worker/reaper terminal cancellation. Unexpected provider completion may still be billed; accounted conservatively. At-least-once processing with fenced finalization, never promise exactly-once Maps billing.

### 9.3 Reserve & settle cost units

- Server selects required bucket keys (global + actor + job if relevant) in same short transaction, locks stable order, checks scope/policy/lease/deadline and limit for each bucket.
- Insert one reservation per metric and unique attempt key; create allocations; increment reserved on every affected bucket. If any fail, roll back all, do not issue provider call.
- Before external request mark dispatched durably (CAS reserved→dispatched), one worker entitled to send. Never hold DB transaction during external call. Duplicate dispatch denied; if crash before/after network send, uncertain state counted conservatively. New retry has new attempt key/reservation.
- Settlement CAS transitions dispatched/uncertain→settled with actual accounted units; release reservation and increment consumed atomically across allocations/buckets. For undispatched expired reservation, release once; expired dispatched treated uncertain, no blind release. If actual > reserved, record variance, block future admissions, alert and reconcile rather than overwrite. Count cost from reservations not summed allocations. Rolling budgets and billing periods: attribute attempt to reservation/dispatch policy; finalize period policy before enabling live.
- Polling only reads status, makes no provider calls; request cap independent of cost units. If quota store unavailable fail closed.

### 9.4 Share create, lookup, revoke

Owner checks accepted revision and rights; generate cryptorandom token, store digest + selected public mask transactionally. Return plaintext once. Public GET hashes token, checks active/expiry/rights then selects safe revision projection under narrow function/role. Revoke owner-only updates revoked_at; subsequent read not cached. No direct RLS grant to recipient. See SAD §7.4.

## 10. Local draft contract (IndexedDB, not PostgreSQL)

| Field | Purpose |
|---|---|
| draft_id (uuid) | Stable local import key |
| schema_version / local_version | Migration and optimistic local state |
| region_id, mode, selected_ids, required_ids | Candidate intent, dedup |
| preferences, locks | Editable user input |
| accepted_proposal? | Only authorized durable data; no raw provider result |
| generation_id? | Temporary opaque job ID (not guest secret) |
| updated_at, dirty | Restore and explicit save state |

Local database version upgrade migrates safe known fields, handles corrupt records without silently discarding user input, and offers export/recovery where feasible. Local store not auth source; cloud save after explicit user action, not sync automatic. Account logout offers clear local sensitive data; no service worker caching auth/trip/share/provider responses. Offline allows restore/edit local draft and authorized visual data, not real routing/generation/save cloud/share. Device-specific access risk and clear-draft action documented.

## 11. Seed and synthetic fixture plan

Production catalog only after data audit. Initial dev/CI records deterministic UUIDs, clearly synthetic times/locations, no live Place IDs or unauthorized assets. No credentials seeded. For a 3-day Bali trip:

| Fixture | Record type | Relationship |
|---|---|---|
| Bali | region | timezone Asia/Makassar; synthetic fixture supported |
| Budaya | category | linked to all three |
| Venue example: Tanah Lot | venue | independent synthetic fixture label; no real coordinate promise |
| Venue example: Uluwatu | venue | hosts Pura Uluwatu and Tari Kecak |
| Tanah Lot | destination attraction | venue 1 |
| Pura Uluwatu | destination attraction | venue 2 |
| Tari Kecak Uluwatu | destination event | venue 2, synthetic confirmed-window test only |
| Trip Bali test | authenticated trip | manual, 3 days, no date |
| v1 | accepted revision | 3 candidates, 3 day rows (day 3 flexible) |
| Items / unscheduled | revision outcome | test all scheduled; separate scenario with unplaced reason |

Seed source type synthetic_test only permitted local/test; guard rejects publishing into production. No actual event time or route estimate asserted by seed. Use separate accounts A/B and guest sessions G1/G2 to test ownership/IDOR. Recommendation test with category Budaya uses same scheduler; explain reason code. Seed negative cases: unsupported region, archived source, destination without venue, empty schedules, conflicting event slot, full-day closure, missing route, long label, revoked shares, repeated job, lease expiry, parallel quota.

## 12. Migration and environment plan

| Migration order (Phase 02 proposals) | Scope |
|---|---|
| 001 | Create private schema, grants/default privileges, role strategy and helpers; verify Supabase existing auth.users |
| 002 | data_sources, regions, categories, venues, destinations, category join, schedules, assets, place_refs; provenance/publication constraints/indexes |
| 003 | trips, preferences, selections, revisions, candidates, days, items, unscheduled; add circular active FK after revision table exists |
| 004 | guest sessions, generation jobs; scoped unique indexes and lifecycle checks |
| 005 | quota buckets/reservations/allocations, operation_keys, share_links |
| 006 | RLS, grants, safe catalog projections, owner read policies, narrow mutation and queue/ledger functions, immutability and access controls |
| 007 | local/CI fixtures and Supabase migration/integration test suite (fixture data separate from prod migration) |

Before exposing any new tables (even migration 002–005), revoke automatic grants or enable RLS/default-deny in the creation transaction; migration 006 adds explicit access policies, not first protection. Run local reset only on designated disposable test DB. Staging uses isolated project and fixture or authorized catalog. Production requires signed-off migration, backup/recovery drill, compatible worker/API version, data/license approvals and explicit authorization. Prefer expand/contract migrations; no dropping data while deployed consumers depend on columns. Schema version supported by worker; reject incompatible job before any paid calls. Seed not silently applied to prod.

## 13. Database acceptance/implementation test checklist

| ID | Test | Expected |
|---|---|---|
| DB-01 | duplicate selection, category, candidate, sequence | uniqueness rejects |
| DB-02 | mismatched venue/region | composite FK rejects |
| DB-03 | wrong trip revision/day/candidate | composite FKs reject |
| DB-04 | active revision from other trip | FK rejects |
| DB-05 | negative visit, invalid day, invalid availability interval | check rejects |
| DB-06 | candidate both scheduled and unplaced or neither | accept rejects (transaction rollback) |
| DB-07 | gap in day indexes, overlapping visit, unknown travel filled as zero | domain/accept rejects or partial valid warning |
| DB-08 | stale row_version concurrent accept | exactly one wins; other 409 |
| DB-09 | A tries B trip/children, anon direct catalog drafts | deny; no metadata leak |
| DB-10 | direct owner write bypassing revision API | deny |
| DB-11 | guest scope G1 reads/cancels G2 job | deny |
| DB-12 | duplicate generation key same hash; different hash | same job / conflict |
| DB-13 | two workers claim and stale fence finalizes | one active lease; stale finalize rejected |
| DB-14 | concurrent quota reserves exceed one bucket | atomic deny; no over-admission or partial debit |
| DB-15 | uncertain timeout/retry and repeated settlement | conservative billing accounting; no double settle |
| DB-16 | revoked/expired share and foreign owner lookup | unavailable; no cache/private fields |
| DB-17 | rights withdrawal and malicious raw payload | publication/export/commit blocked for forbidden fields |
| DB-18 | deletion during running job and after share issue | no resurrection; revoke; remove private payload; ledger settle |
| DB-19 | date-null and Bali timezone vs client different | no browser TZ shift; null date preserved |
| DB-20 | local draft refresh/import repeated | stable UUID no duplicate; conflict review; no silent sync |
| DB-21 | fixtures in production | deployment/publish rejects synthetic_test |
| DB-22 | restore backup in staging | accepted trips/readability, revoke/deletion handling verified |
| DB-23 | restricted schema/direct SQL role check | private deny anon/auth, narrow privileged functions tested |

No database or migration has been executed for WP-01.03. Acceptance evidence here is design/test specification, not passing integration tests. Phase 02 must run actual PostgreSQL/Supabase integration & security tests; benchmark indexes and verify SQL/policies against target versions.

## 14. Requirement traceability

| FR | Database coverage |
|---|---|
| 01–03 Discovery | regions/categories/venues/destinations/schedules/assets + provenance |
| 04–05 Selection/preferences | local draft, trip_selections, trip_preferences |
| 06–08 Engine/route/timeline | jobs, revisions/candidates/days/items/unscheduled; route DTO runtime |
| 09 Edit | immutable revisions + row_version + operation key |
| 10 Navigation | authorized place references/venue mapping; no navigation cache |
| 11–12 Visual/share | revision snapshot, source rights, share_links; PNG local |
| 13 Save/restore | owner auth, trip root, IndexedDB, explicit import |
| 14 Analysis | warnings/reasons/unplaced |
| 19–20 Two modes | mode, preferences, origin and reasons; candidates accounting |
| 21 Free PWA | quota ledger, local draft, controlled API |
| 15–18 post-MVP | no committed schema for Apple/PDF/budget/collaboration |

## 15. Open decisions & handoff

| Open | Recommendation / gate |
|---|---|
| Actual Supabase/PostgreSQL version and role/grant setup | verify in Phase 02 test environment |
| Guest/auth identity & session TTL | guest-first, secure session scope; WP-01.04 |
| Cloud proposal accept/revision semantics | accepted only, temporary job proposal; API contract WP-01.04 |
| Daily windows, place locks, max job pairs and reason enums | finalize WP-01.05 |
| Quota unit limits/periods/worker lease | approve budget and runtime, load test before Phase 07 |
| Data source and durable derived rights | audit before publication/integration/export; don't store raw Maps |
| Privacy deletion/retention/backups | product owner review before beta |
| Search/geo indexes | start simple relational filters; add extensions only measured need |
| Worker hosting | candidate TBD; same DB queue contract |

**WP-01.03 Definition of Done (design):** 24 entity tables + auth identity, ERD and data dictionary, FK/PK/UQ/check/index plan, owner RLS/access matrix, job/lease quota lifecycle, local draft, migration and acceptance test plan. Draft ready for review, not deployed schema.

**Next:** WP-01.04 API Specification — endpoints, DTOs, response/error contracts, idempotency keys, owner/guest scope, job polling/cancel lifecycle, preview/accept, and share/revoke. API must enforce constraints in this document; full engine algorithms WP-01.05; actual schema implementation Phase 02.

## 16. References

Project: PRD v0.2 §§7–14; TDD v0.1 §§5–12; System Architecture v0.1 §§6–10,14. Official docs accessed 18 Desember 2026:
- R1 PostgreSQL constraints: https://www.postgresql.org/docs/current/ddl-constraints.html
- R2 Supabase RLS: https://supabase.com/docs/guides/database/postgres/row-level-security ; custom schemas: https://supabase.com/docs/guides/api/using-custom-schemas
- R3 Google Places policies: https://developers.google.com/maps/documentation/places/web-service/policies ; Place IDs: https://developers.google.com/maps/documentation/places/web-service/place-id
- R4 Google Routes policies: https://developers.google.com/maps/documentation/routes/policies
- R5 PostgreSQL SELECT row-locking: https://www.postgresql.org/docs/current/sql-select.html

Check exact versions, terms, and configuration again during implementation. No provider license, budget, or deployment is approved by this document.
