# Technical Design Document (TDD)
## Travel Planner — WP-01.01

| Metadata | Nilai |
|---|---|
| Versi | 0.1 |
| Tanggal | 18 Desember 2026 |
| Status | Draft baseline teknis — untuk review product owner |
| Fase | Phase 01 — Technical Planning |
| Work Package | WP-01.01 |
| Produk | Belum ditentukan; Travel Planner adalah working title |
| Referensi | PRD v0.2; IA & User Flow v0.1; Design System/Design Tokens v0.1; High-Fidelity Prototype v0.1 |
| Target | Indonesia; Bali sebagai pilot yang diusulkan |
| Platform | Website responsif dan PWA |
| Model bisnis | Gratis selama validasi |

## 0. Executive summary

Travel Planner akan dibangun sebagai aplikasi **modular monolith** berbasis Next.js + TypeScript, PostgreSQL/Supabase, dan Google Maps Platform. Satu aplikasi menggabungkan frontend dan backend dengan batas domain yang tegas; itinerary engine merupakan modul TypeScript independen, bukan microservice. Build My Trip dan Plan for Me memakai kontrak input serta engine penjadwalan yang sama. Data katalog pilot berasal dari sumber independen yang sah dan terkurasi, sementara integrasi Google dipakai sesuai izin untuk pencarian/detail, rute, peta, dan navigasi.

MVP mengutamakan akses tamu, penjadwalan yang dapat diaudit, hasil yang bisa diedit, penyimpanan, tautan publik read-only yang dapat dicabut, template Journal/Minimal, dan PWA dengan offline terbatas. Tidak ada pembayaran, AI artwork, atau aplikasi native.

Dokumen ini menetapkan arah dan kontrak tingkat sistem; diagram arsitektur terperinci, ERD/migration, API specification/OpenAPI, engine specification, backlog, serta AGENTS.md akan dituntaskan pada WP-01.02 hingga WP-01.07. Tidak ada implementasi produksi, akun cloud, pembelian layanan, atau kredensial yang dibuat melalui dokumen ini.

## 1. Scope, baseline, dan decision log

### 1.1 Baseline yang wajib dipertahankan

| Keputusan PRD v0.2 | Implikasi teknis |
|---|---|
| Nama belum ditentukan | Konfigurasi branding; hindari nama brand permanen pada domain, kode, schema |
| Indonesia terlebih dahulu | Bahasa id-ID; IDR jika kelak ada biaya; zona waktu IANA berdasarkan wilayah |
| Web responsif + PWA | Mobile-first 360 px, desain adaptif, manifest, service worker, draf offline |
| Dua metode itinerary | Dua strategi pemilihan kandidat, satu engine dan model hasil |
| Template ilustrasi | Ekspor deterministik dari data yang diizinkan; tanpa AI image generation |
| Google Maps terlebih dahulu | Adapter Google; Maps URLs; Apple Maps di luar MVP |
| Gratis | Tidak ada checkout/paywall; kuota teknis transparan |

### 1.2 Keputusan teknis usulan (ADR ringkas)

| ADR | Pilihan yang direkomendasikan | Alternatif / alasan | Status |
|---|---|---|---|
| ADR-001 | Modular monolith Next.js | Microservices menambah deployment, monitoring, dan biaya | Usulan |
| ADR-002 | PostgreSQL + Supabase | Data relational mendukung versi, ownership, dan constraint | Usulan |
| ADR-003 | Domain engine TypeScript murni, rule-based + heuristik | LLM tidak diperlukan untuk jadwal deterministik; solver eksak belum diperlukan | Usulan |
| ADR-004 | Katalog independen kurasi + referensi Google Place ID | Menekan ketergantungan, menjaga provenance/izin data | Usulan; audit izin wajib |
| ADR-005 | Draf lokal tanpa akun; login saat simpan cloud/share | Mengurangi friction, kepemilikan dan pencabutan tautan jelas | Usulan |
| ADR-006 | Google Maps adapter, mock provider untuk dev | API berbayar/kuota tidak menghalangi pengembangan inti | Usulan |
| ADR-007 | Peta online dan PNG non-navigasi dari aset berizin | Menghindari replikasi peta serta konten provider di ekspor | Usulan |
| ADR-008 | Job generation idempotent, polling; worker eksternal jika diperlukan | Memisahkan lifetime browser/request dari eksekusi yang lambat | Usulan, validasi runtime |
| ADR-009 | Git + CI gates, migration dan review per work package | Kontinuitas kerja manusia/GPT, perubahan dapat ditinjau | Usulan |

Khusus FR-12/FR-13, PRD mengharuskan share link yang dapat dicabut dan akun yang dapat menyimpan/membuka/menghapus trip. Jadi autentikasi minimum, persistence cloud, dan share link masuk **P0 sebelum launch**, walaupun pengerjaannya dilakukan pada fase akhir. Profil lengkap dan metode login tambahan boleh P1.

### 1.3 Tidak termasuk MVP

Booking, pembayaran, marketplace, native apps, live collaborative editing, scraping media sosial, optimasi real-time mengikuti posisi pengguna, navigasi internal turn-by-turn, anggaran komprehensif, Apple Maps, PDF, dan generative AI artwork. Pengembangan awal tanpa real API hanya milestone teknis, bukan produk yang sudah layak launch.

## 2. Technology stack

| Layer | Teknologi | Tanggung jawab |
|---|---|---|
| App | Next.js App Router, React, TypeScript | SSR/SSG untuk publik, komponen client untuk wizard, route handlers server |
| UI | Tailwind CSS + shadcn/ui | Komponen aksesibel, design tokens, form, toast/dialog |
| Validation | Zod | Boundary validation, shared DTO schemas |
| Database | PostgreSQL (Supabase) | Relasi, constraint, transaction, revision, RLS |
| Identity | Supabase Auth | Login minimum dan session akun |
| Local draft | IndexedDB | Draft offline, schema version, dirty state; bukan sumber otorisasi |
| Engine | TypeScript, domain module | Kandidat, penjadwalan, constraints, hasil deterministik |
| Maps | Google Places API (New), Routes API, Maps JavaScript API, Maps URLs | Detail/identitas bila perlu, estimasi route, peta, navigasi |
| Visual | HTML Canvas 2D, aset lokal | Generate PNG Journal/Minimal; layout deterministik |
| PWA | Web manifest, service worker | Installability pada browser yang mendukung dan app shell offline |
| Test | Vitest, Playwright | Unit, integration/contract, E2E |
| Tooling | pnpm, ESLint, TypeScript, Git/GitHub Actions | Reproducible builds, lint, typecheck, CI |
| Hosting | Vercel (kandidat) + Supabase | Preview/staging/production; worker/queue bila dibutuhkan |
| Observability | Structured logging + metrics/error tracking | Generation rate, latency, biaya estimasi, error without PII |

Versi dependency dan Node runtime dipilih dari rilis stabil yang kompatibel saat Phase 02; pin runtime, lockfile, dan CI. Tidak menggunakan latest tanpa batas atau menyalin secret ke repository.

## 3. System architecture (overview)

```mermaid
flowchart TB
    UI[Browser / PWA - Next.js] --> API[Server API / Application services]
    UI <--> LOCAL[IndexedDB - draf tamu]
    UI --> MAP[Google Maps JS - key browser terbatas]
    UI --> VIS[Canvas template - data first-party]
    UI --> NAV[Google Maps external navigation]
    API --> AUTH[Supabase Auth]
    API --> DB[(PostgreSQL + RLS)]
    API --> CAT[Catalog / Trip / Share services]
    CAT --> DB
    API --> JOB[Generation job - owner / request ID]
    JOB --> ENG[Recommendation + Itinerary Engine]
    ENG --> CAT
    ENG --> ROUTE[Routing provider adapter]
    ROUTE --> G[Google Places / Routes]
    JOB --> DB
```

**Runtime flow:** UI mengirim DTO; server memvalidasi identitas, input, ownership serta kuota; application service mengambil data sah; engine menghitung rencana; server menyimpan hanya data yang diizinkan; UI menampilkan hasil dan peringatan. Akses Maps JS dari browser terbatas pada peta, bukan kredensial Routes/Places backend.

**Boundaries:** Domain engine tidak boleh mengimpor React, database client, HTTP SDK, atau environment secrets. Infrastruktur mengimplementasikan port yang dibutuhkan engine. Auth/otorisasi, kuota, persistence, dan audit ditempatkan di application/infrastructure layer. Data provider mentah dipisahkan dari data domain yang boleh disimpan.

### 3.1 Service/module ownership

| Modul | Input utama | Output/ownership | Ketergantungan |
|---|---|---|---|
| Catalog | region, filters, query | region, tempat/aktivitas, provenance | DB; adapter detail opsional |
| Draft/Trip | user actions, preferences, selection | trip, selections, revisions | identity, DB/local draft |
| Recommendation | region, interests, pace, required places | kandidat + reason codes | Catalog |
| Scheduling | candidates, constraints, travel estimates | itinerary + unplaced + warnings | pure domain; routing port |
| Generation Jobs | snapshot input, request ID | status, provisional revision | quota, engine, DB |
| Route | ordered stops, visit time/context | leg estimate, distance, live geometry if allowed | provider adapter |
| Editor | base revision, changes | candidate revision + validation/diff | scheduling, Trip |
| Visual | active revision sanitized | preview/PNG | template renderer |
| Share | owner, revision, public fields | token read-only/cancel | auth, Trip, DB |
| Identity | auth session | identity, access context | Supabase Auth |

## 4. Project structure

```text
travel-planner/
├── AGENTS.md
├── README.md
├── docs/
│   ├── product/                  # PRD, user flow, design references
│   ├── technical/                # TDD, architecture, ERD, API, engine spec
│   └── development/              # backlog, work packages, progress, changelog
├── src/
│   ├── app/
│   │   ├── (public)/             # home, explore, regions
│   │   ├── trips/                # wizard, schedule, map, editor, visual
│   │   ├── account/
│   │   ├── auth/
│   │   ├── share/[token]/
│   │   ├── api/v1/
│   │   ├── manifest.ts
│   │   └── layout.tsx
│   ├── components/
│   │   ├── ui/
│   │   └── layout/
│   ├── features/                 # presentation and use-case hooks
│   │   ├── discovery/
│   │   ├── trip-builder/
│   │   ├── itinerary/
│   │   ├── maps/
│   │   └── visual/
│   ├── domain/                   # pure business logic
│   │   ├── catalog/
│   │   ├── recommendation/
│   │   └── itinerary/
│   ├── server/
│   │   ├── services/
│   │   ├── repositories/
│   │   ├── providers/google/
│   │   ├── providers/mock/
│   │   └── security/
│   ├── shared/                   # DTO, validation, common types
│   └── styles/
├── public/                       # original/licensed assets, icons, sw.js
├── supabase/
│   ├── migrations/
│   └── seed.sql
├── tests/{unit,integration,e2e}/
├── .github/workflows/
├── .env.example                   # key names only
├── package.json
└── pnpm-lock.yaml
```

Folder route dan API final mengikuti IA v0.1 serta WP-01.04. Jangan mengimpor modul server dari client. Jangan menjadikan HTML prototype sebagai basis runtime produksi; gunakan sebagai referensi visual dan perilaku.

## 5. Data architecture — conceptual model

| Entitas | Tujuan dan atribut minimum | Akses |
|---|---|---|
| Region | id, slug, name, parent, timezone, supported | Baca publik hanya published |
| Destination | id, region_id, name, category, venue_id?, own/authorized coords, visit_duration, source, updated_at, publication | Baca published; update admin terbatas |
| DestinationSchedule | destination_id, weekday/local date, opening windows, event slots, verification status, source | Baca published; admin update |
| PlaceReference | reference_id, destination_id, provider, external_place_id | Internal/public jika diperlukan sesuai izin |
| Trip | id UUID, owner_id, region_id, title, status, active_revision, timestamps | Owner |
| TripPreferences | trip_id, mode, days, start_date?, pace, transport, points, interests | Owner |
| TripSelection | trip_id, destination_id, required/locked flag, user priority | Owner; unique trip+destination |
| GenerationJob | id, owner/session scope, input fingerprint, idempotency key, status, progress stage, expiry, error code | Owner/session |
| ItineraryRevision | id, trip_id, version, input snapshot allowed, engine_version, status, accepted_at | Owner; immutable once accepted |
| ItineraryDay | revision_id, day_index, date?, start/end window | Owner |
| ItineraryItem | day_id, destination_id, sequence, planned local time, duration, lock, source/status | Owner |
| UnscheduledItem | revision_id, destination_id, reason_code | Owner |
| ShareLink | id, owner_id, revision_id, token_hash, projection policy, revoked_at, expiry? | Owner; public only via token |
| VisualExport | template ID/version, revision_id; optional metadata only | Owner; file generated locally by default |

RouteLeg adalah DTO runtime dengan from/to, duration, distance, geometry, provider status, estimated_at. Persist hanya field yang terbukti boleh disimpan; jika belum ada izin, jangan membuat tabel cache hasil Routes. Perjalanan tersimpan harus bisa dibuka kembali dari data first-party/user-authored dan referensi yang diizinkan; refresh data live saat dibuka. Audit penggunaan data Google dalam jadwal turunan juga termasuk release gate, bukan asumsi bahwa semua hasil transformasi boleh disimpan.

**Model relasi:** Region 1:N Destination; Destination 1:N schedule/reference; User 1:N Trip; Trip 1:1 preferences, 1:N selection dan 1:N revision; revision 1:N day, day 1:N item; revision 1:N unscheduled/share. Account menggunakan ID Supabase Auth, bukan password lokal.

**Integritas:** unique indexes, FK, check day 1–7, nonnegative durations, row owner, revision transaction, optimistic locking expected_revision, tidak ada orphan/duplikasi. Hapus akun mencabut share dan menghapus data pribadi sesuai kebijakan retensi yang disetujui; hindari hard-coded masa retensi belum disepakati. ERD fisik, data types, constraints, policies, dan migration di WP-01.03.

**Waktu:** date-only & local wall time untuk itinerary, timezone wilayah (Bali Asia/Makassar). Timestamp audit disimpan UTC. Tanggal kosong berarti day_index saja; jadwal acara spesifik tanggal belum terverifikasi. Jangan mengubah jadwal Bali mengikuti timezone browser.

## 6. Application/API design

REST JSON versioned /api/v1; contract detail di WP-01.04. Semua mutasi validate schema dan authorization server-side; resource ownership tidak boleh hanya diperiksa dari UI.

| Method + endpoint usulan | Kegunaan | Akses |
|---|---|---|
| GET /regions?q= | Pencarian wilayah dengan cakupan | Publik/rate limit |
| GET /regions/:id/destinations | Search dan filter | Publik/rate limit |
| GET /destinations/:id | Detail, status sumber | Publik/rate limit |
| POST /generations | Snapshot input, idempotency key, enqueue/claim job | Guest session / akun, kuota |
| GET /generations/:id | Status/result/error | Pemilik akun atau guest session |
| POST /generations/:id/cancel | Batalkan jika belum selesai; jangan overwrite rencana lama | Owner/session |
| POST /trips | Migrasikan draf yang pengguna pilih, key idempotensi | Akun |
| GET /trips | Trip sendiri | Akun |
| GET /trips/:id | Trip + revision aktif | Owner |
| PATCH /trips/:id | Preferensi/title dengan expected revision | Owner |
| POST /trips/:id/revisions | Validasi edit/regen, preview; simpan revisi saat disetujui | Owner |
| DELETE /trips/:id | Hapus dan revoke tautan | Owner |
| POST /trips/:id/shares | Buat share untuk revisi tertentu | Owner |
| GET /shares/:token | Public sanitized projection | Token valid/rate limit |
| DELETE /shares/:id | Revoke | Owner |

Edit tamu divalidasi lewat generation request yang berisi draft snapshot, tanpa wajib cloud save. Peta live/refresh memakai endpoint internal terotorisasi (detail pada WP-01.04) dengan kuota dan aturan izin. PNG dirender client; tak perlu endpoint khusus.

Contoh kontrak generation (ID hanya ilustrasi, bukan data production):

```json
{
  "schemaVersion": 1,
  "mode": "manual",
  "regionId": "bali",
  "days": 3,
  "startDate": null,
  "timeZone": "Asia/Makassar",
  "transport": "car",
  "pace": "relaxed",
  "startPoint": { "label": "Kuta", "referenceId": "fixture-kuta" },
  "endPoint": { "label": "Kuta", "referenceId": "fixture-kuta" },
  "selectedIds": ["tanah-lot", "uluwatu-temple", "kecak-uluwatu"],
  "requiredIds": [],
  "interests": [],
  "locks": []
}
```

Server menetapkan timezone dari region; label titik awal harus di-resolve atau ditandai tidak cukup untuk routing. JSON hasil memuat generationId, status, revision proposal, days[], unplaced[], reasons[], warnings[], metadata (engine/provider availability, estimate status). Route leg runtime terpisah dari schema persist. Setiap warning berisi code, affected IDs, message id-ID, severity, actionable suggestion.

**HTTP:** 200 read, 201 create, 202 generation accepted, 400 malformed, 401 unauthenticated, 403/404 akses ditolak (jangan bocorkan keberadaan objek privat), 409 revision conflict/idempotency mismatch, 422 validation, 429 quota, 503 provider unavailable. Error envelope { error: { code, message, requestId, details? } }. 429 beri informasi retry yang sesuai; jangan log token/PII.

### 6.1 Generation lifecycle & reliability

QUEUED → RUNNING (validate → candidates → routing → schedule → validate) → READY / PARTIAL / FAILED / CANCELLED. Job berisi immutable snapshot; UI polling dengan backoff dan stop saat terminal/unmount. PARTIAL bukan rute tervalidasi penuh; tampilkan alasan dan opsi retry. Snapshot retry harus memiliki fingerprint dan request ID; mutasi baru memakai idempotency key baru, replay key sama memberi hasil konsisten. Atomic quota reservation sebelum provider call (menghitung cost units bukan hanya request), bounded retries untuk transient errors, lease/timeout job, cleanup TTL untuk job tamu sesuai kebijakan retensi. Jangan menjanjikan progress persen palsu.

Phase 02–06 menggunakan mock provider dan job runner lokal. Pada Phase 07, verifikasi batas runtime/deployment; jika tidak dapat menjamin job lanjut setelah HTTP response, gunakan worker/queue durable sesuai runtime (bukan detached background task). Persist job state dengan owner dan expiry; detail orchestration di WP-01.02/01.04. P95 generation ≤30s menjadi target pilot, bukan SLA atau benchmark terukur.

## 7. Itinerary Engine — high-level specification

### 7.1 Input dan batas usulan

- Region; planning mode; 1–7 hari; maks 20 pilihan eksplisit. Auto candidate pool bounded; default maksimum 20 kandidat penjadwalan setelah filter agar penggunaan routing terkontrol.
- Starting/ending point, transport mobil pada MVP, pace, minat/required, jam aktif, waktu makan/buffer, durasi aktivitas, availability/time windows, lock waktu/hari/urutan.
- Default pace dan jam aktif terlihat dan dapat diubah (angka final di WP-01.05). Sumber durasi estimasi dinyatakan. Fixed events tanpa jadwal terkonfirmasi tidak boleh dianggap fixed reservation.
- Candidate catalog hanya wilayah didukung, status published dan sumber sah.

### 7.2 Alur bersama

```mermaid
flowchart TD
  A[Validasi snapshot & limits] --> M{Planning mode}
  M -->|Manual| B[Semua pilihan eksplisit]
  M -->|Auto| C[Score kandidat dari katalog + tempat wajib]
  B --> D[Normalize venue, windows, locks]
  C --> D
  D --> E[Group geografis dari data yang diizinkan; estimasi perjalanan]
  E --> F[Insert aktivitas mengikuti capacity dan windows]
  F --> G[Perbaiki urutan yang layak dan cek rute terpilih]
  G --> H[Validasi hard constraints]
  H --> I{Layak seluruh pilihan?}
  I -->|Ya| J[Draft jadwal + alasan]
  I -->|Tidak| K[Draft parsial + unplaced reason atau konflik]
  J --> L[Review/edit/accept]
  K --> L
```

Manual: seluruh explicit IDs tidak boleh hilang. Auto: score kategori/minat, kelayakan jam dan durasi, keragaman, kualitas data; reasons berbasis faktor aktual, tie-break stable ID (deterministik). Filter kandidat sebelum panggilan rute. Tempat wajib mendapat prioritas serta reported unplaced jika tidak layak. Jangan membuat nama atau jam operasional fiktif.

Scheduling: kelompokkan berdasarkan kawasan/koordinat independen sah; gunakan constrained insertion dari fixed locks dan time windows, urutan feasible yang meminimalkan travel effort, lalu optimasi lokal terbatas (mis. swap/2-opt setelah validasi ulang). Dapatkan estimasi rute melalui adapter hanya jika izin penggunaan untuk tujuan penjadwalan dikonfirmasi; gunakan jumlah leg terkontrol. Hindari klaim optimum global. Jika akses/izin/data tidak cukup, tampilkan tidak terverifikasi dan hentikan status rute tervalidasi. Rekomendasi otomatis tidak memerlukan LLM.

Hard constraints: tidak overlap, perjalanan + kunjungan + buffer muat dalam jendela hari, urutan waktu benar, tidak menjadwalkan kunjungan saat jam tutup yang diketahui, fixed slot dan lock tidak digeser tanpa izin, semua explicit items tepat satu kali atau unplaced + alasan, start/end leg dipertimbangkan, venue sama boleh aktivitas berbeda. Soft objective: prioritaskan hard feasibility > pemenuhan pilihan eksplisit > preferensi > sedikit travel/wait > stabilitas edit. Unknown hours dan route harus diberi label; jangan mengganti unknown menjadi nol.

Pseudo code:

```text
generate(snapshot, catalog, routePort):
  validate(snapshot)
  candidates = selectByMode(snapshot, catalog)
  normalized = normalize(candidates, snapshot.constraints)
  draft = allocateWithLocks(normalized, snapshot.days, permittedRouteCosts)
  draft = improveFeasibleOrder(draft, boundedIterations)
  verifySelectedLegs(draft, routePort, requestBudget)
  result = validateAll(draft, explicitIds, windows, locks)
  return proposedRevision(result.days, result.unplaced, result.warnings)
```

Jadwal disetujui hanya setelah review; persetujuan terhadap partial/unknown dicatat sebagai demikian, bukan garansi layak. Edit/regen menghasilkan usulan diff terhadap revision aktif; tidak menimpa saat batal/gagal. Rule weights, default windows, pseudocode penuh, fixture dan tests menjadi WP-01.05.

### 7.3 Fixture Bali (test scenario, bukan rekomendasi aktual)

Input: Bali, 3 hari, Kuta sebagai titik contoh, mobil, santai, Tanah Lot + Pura Uluwatu + Tari Kecak Uluwatu. Fixture offline memuat venue, durasi, slot dan travel cost sintetis yang terlabel. Expected: semua tiga aktivitas tampil satu kali; Uluwatu/Kecak berdekatan pada hari yang sama jika fixture slot memungkinkan; hari tersisa fleksibel; tidak ada auto-add pada manual. Jam pertunjukan tidak diasumsikan aktual. Plan for Me / budaya dapat menghasilkan daftar sama pada fixture, tetapi hasil produksi mengikuti katalog dan tanggal. Uji kapasitas tidak cukup, slot konflik, provider error, lock, tanggal kosong, route unknown, retry dan edit cancel.

## 8. Google Maps & data governance

| Kapabilitas | Rencana implementasi | Fase |
|---|---|---|
| Discover | Katalog kurasi + reference; Places API (New) on demand bila perlu, field mask minimum | 03/07 |
| Detail | Tambah informasi live ketika diizinkan; provenance, atribusi, unknown status | 07 |
| Route estimates | Routes Compute Route Matrix untuk pasangan terbatas; Compute Routes leg/route yang dipilih | 07 |
| Map | Maps JS menampilkan pin, urutan dan polyline live yang diizinkan pada peta Google | 07 |
| Navigate | URL universal Google Maps, place IDs valid bila tersedia; fallback tujuan tunggal | 04/07 |
| Illustration | Canvas; bukan screenshot peta, tidak menyalin tiles, polyline atau data provider tanpa izin | 08 |

Adapter interfaces: CatalogDetailProvider, RouteProvider (estimatePairs, getRoute), NavigationLinkFactory; mock adapter pada development/CI dengan data sintetis. Google API server-side request uses restricted separate credentials; browser Maps JS key hanya untuk origin/API yang diperlukan. Bila deployment egress IP dinamis, pilih metode credential/restriction yang sesuai layanan dan uji sebelum production; jangan menonaktifkan pembatasan demi kemudahan.

Google Maps Platform memiliki pembatasan penyimpanan, caching, ekspor, dan derived content. Place ID punya pengecualian penyimpanan; data lain tidak diasumsikan boleh disimpan, termasuk geometry, jarak/waktu, foto, jam, alamat/nama yang hanya berasal dari penyedia. Tidak menggunakan hasil Google untuk membangun katalog permanen. Jangan cache raw responses di DB, IndexedDB, service worker, logs atau analytics secara default. Tampilkan Google Maps attribution dan atribusi penyedia lain berdasarkan layanan. Referensi S1–S4.

**Release gate:** dokumentasikan sumber/lisensi setiap atribut, penggunaan Google untuk penjadwalan/rekomendasi serta hasil yang disimpan dan diekspor (termasuk jadwal yang diturunkan dari estimasi Google). Dapatkan review ketentuan yang berlaku untuk akun billing dan bantuan provider/legal bila diperlukan. Jika tidak diizinkan, gunakan data sumber independen yang lisensinya mendukung engine, cadangkan Google untuk peta/navigasi serta tampilan live yang diizinkan. Jangan meluncurkan scheduling berlabel valid bila sumber estimasi yang sah belum tersedia. Tidak membangun scraper.

## 9. Frontend, design system & PWA

- IA v0.1: /, /explore, /regions/:region, /trips/:trip/method, places, selection, setup, generating, results (overview/schedule/map/edit/visual), /trips, /auth, /account, /share/:token.
- Reuse design tokens (Tropical Editorial): primary #165D54, accent #F4A261, background #F5F8F6, DM Sans & Playfair Display. Mobile bottom navigation di discovery/account, wizard CTA kontekstual. Min target sentuh 44 px, keyboard/labels/focus, kontras dan reduced-motion.
- Public pages dapat server-render/cache hanya data katalog first-party published; trip/account/share response private/no-store (share revocation tidak boleh terhambat CDN). Peta di-load on demand saat tab dibuka; route view sinkron dengan hari aktif.
- State: URL untuk route/filter yang relevan, local state dalam wizard; IndexedDB untuk versi draf, server untuk saved trips/auth. Draf tamu tidak bergantung akun; simpan cloud atau create share meminta login (usulan). Setelah login, impor hanya draf terpilih secara idempotent; jangan otomatis mengunggah semua draf.
- PWA: HTTPS production, manifest (name/icon/start_url/scope/display/theme), service worker versioned untuk app-shell dan aset first-party statis saja. Offline memungkinkan akses draf lokal, template dari aset yang tersedia, dan status koneksi; generate baru, Maps, refresh, cloud save/share membutuhkan jaringan. Tidak mengantre mutasi cloud tanpa persetujuan atau cache data privasi. Logout/clear draft memberi kontrol pengguna. PWA installability diuji per browser/OS, bukan dijamin universal.
- PNG: dua template 1080 px lebar, tinggi adaptif; wrapping/ukur teks, font loaded, hari kosong, timezone bila tanggal tersedia; berasal dari revision aktif dengan field share-safe dan aset asli/berlisensi. Jangan sertakan alamat penginapan, lokasi privat, payload provider atau logo yang tidak berizin. Preview dan export mengacu revisi/template sama; test long text, 7 hari, missing asset. Ilustrasi AI yang digunakan hanya untuk prototipe harus diganti/dilabel sesuai provenance sebelum konten produk; generator runtime tidak menggunakan AI.

## 10. Security, privacy & governance

| Risiko | Kontrol minimum |
|---|---|
| Akses trip lintas user | Server checks + Supabase RLS pada tabel exposed, policies owner untuk SELECT/INSERT/UPDATE/DELETE dan child ownership |
| Credential exposure | Secret server-only, .env lokal gitignored, environment terpisah, rotasi, restricted Maps key |
| Abuse free API | Rate limits per session/account dan sinyal abuse, hard cost-unit quota atomic, cooldown, challenge bila abuse; user tidak perlu memasukkan kartu |
| ID enumeration | UUID bukan pengganti authorization; test IDOR, return generic denied |
| Share leak | Random token cryptographic (>=128 bit), simpan hash, sanitized fixed revision, revoke/optional expiry, noindex/no-store, no tokens in logs or third-party analytics |
| XSS/CSRF | Escape user content, CSP yang diuji dengan Maps, CSRF/origin check untuk mutasi cookie, session secure/HttpOnly/SameSite sesuai auth integration |
| Privacy location | Titik awal/akhir optional input pada tahap discovery; diperlukan/di-resolve untuk rute yang layak. Tidak meminta lokasi perangkat otomatis; hide private lodging/address dari share/footer/export |
| Job abuse/stale result | Bound CPU/data size/time, idempotency, expected revision, never overwrite newer edit; retention cleanup |
| Loss/deletion | DB backup & restore rehearsal, user delete trip/account + revoke share, documented data lifecycle |
| Supply chain | Lockfile, lint/typecheck/test, dependency audit dan review migration |

Supabase key server administratif dapat bypass RLS; gunakan user-scoped client untuk aktivitas normal dan service credential hanya pada tugas internal yang terotorisasi (S7–S8). Guest session untuk generation beridentitas opaque, time-limited cookie/token server, bukan ID dari client; tidak perlu membuat akun Supabase otomatis untuk semua pengunjung. Tentukan retensi draft server/job, sharing defaults, data processor wilayah hosting, privacy notice serta data request sebelum beta; review regulasi privasi yang berlaku bersama pihak berkompeten, bukan asumsi patuh otomatis.

## 11. Performance, reliability & financial controls

| Metric | Target awal (PRD, belum diuji) | Pengukuran |
|---|---|---|
| Search p95 | ≤3s, jaringan stabil | API latency + end-to-end RUM |
| Generation p95 | ≤30s, pilot 1–20 lokasi | queue + execution + provider + result |
| Technical success | ≥95% permintaan valid | successful usable/partial separately; definisi sukses final sesuai PRD |
| Schedule integrity | 100% tanpa benturan atau explicit item hilang tanpa laporan | engine invariant tests dan telemetry |
| Draft recovery | tidak kehilangan pilihan akibat gagal/retry | E2E reload/timeout/restore |
| Accessibility | target WCAG 2.2 AA | audit otomatis + manual keyboard/reader |
| Cost | ukur cost per successful generation | SKU units + actual billing reconciliation |

Telemetry: region search, method selected, generation started/succeeded/partial/failed, reason codes, edit applied, save, share, export; segmentasi manual/auto. Jangan log koordinat, alamat, token, raw responses, isi itinerary maupun email secara default. Track latency + quota utilization, provider error/429, unsuccessful retries, cost units. Review target activation ≥40%, median time-to-value ≤5 menit, save/share ≥30% dan satisfaction ≥4/5 dari PRD; analytics minimum dan feedback pilot, bukan pengumpulan data berlebihan.

**Pengendalian biaya:** matrix ditagih per elemen origin × destination, bukan sebuah request (S3, S5). Contoh 20 destinasi dan satu titik start/end sama menghasilkan 21 × 21 = 441 elemen full matrix (termasuk self-pairs jika dikirim); 1.000 generation seperti itu = 441.000 elemen. Mulai dengan grouping independen dan candidate pruning, batasi pasangan per job, gunakan field mask, hanya hitung leg yang dibutuhkan, request budget untuk retry, quota project dan app-level hard stop; tidak mengandalkan cache Google yang tidak diizinkan. Alarm billing bukan hard cap (S9).

### 11.1 Perkiraan biaya skenario, bukan anggaran yang disetujui

Rumus: total biaya bulanan = hosting + DB/auth + Maps SKU usage + domain (amortized) + monitoring + worker bila ada. Maps = Σ tarif tier masing-masing SKU × elemen/request billable setelah allowance yang berlaku. Harga dan free caps harus dicek ulang di akun billing sebelum Phase 07; tidak menjanjikan free tier atau rupiah tetap.

Ilustrasi hanya untuk Compute Route Matrix Essentials: 1.000 itinerary/bulan × rata-rata 36 elemen = 36.000 elemen. Berdasarkan daftar harga resmi yang dibaca 18 Desember 2026 (S6), asumsi 10.000 free cap belum terpakai, tarif pertama USD 5/1.000 elemen: (36.000 − 10.000)/1.000 × USD 5 = **USD 130/bulan** untuk satu SKU saja. Compute Routes, Places, Maps JS, tax, kurs, hosting, database dan login email belum termasuk. Fitur/traffic dapat memicu SKU lain dan tarif berbeda. Model awal tidak menganggarkan sampai user menyetujui monthly budget, volume, dan max units/job.

Proposal pilot: active region Bali, limit 1–7 hari dan 20 tempat, kuota per user/session dan global. Angka harian/bulanan final setelah simulasi dengan budget owner. Saat kuota habis, jelaskan status, simpan pilihan dan izinkan retry kemudian; jangan melakukan panggilan berbayar tanpa batas atau menyamarkan perkiraan sebagai route live.

## 12. Deployment & development workflow

| Environment | Tujuan | Data dan provider |
|---|---|---|
| Local/CI | Implementasi, regression | Seed synthetic/authorized catalog, mock API, local/test DB |
| Preview/staging | Review WP, E2E, integration smoke | DB project terpisah, restricted test credentials dan quota |
| Production | Pilot closed beta | Isolated Supabase/Google project, HTTPS, monitoring, budget guard |

Environment example (hanya nama; final mengikuti SDK pada setup):
- NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: konfigurasi publik yang tepat dan RLS.
- SUPABASE_SECRET_KEY: server only bila dibutuhkan; tidak diperlukan pada client normal.
- GOOGLE_MAPS_SERVER_CREDENTIAL: server only, pilih bentuk credential sesuai layanan.
- NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY: browser key terbatas domain & API.
- ROUTE_PROVIDER=mock untuk dev/test; prod=google hanya setelah gate.
- APP_BASE_URL, GENERATION_MAX_PAIRS, quota config: tidak hard-code biaya final.

CI per branch: install frozen lockfile → lint → typecheck → unit → integration → build → E2E smoke preview. Migration additive/forward-compatible, backup sebelum perubahan destruktif, versioned seed dan rollback/restore plan. Git commits kecil per WP; pull request berisi scope, test evidence, changed files, migration/secret-impact, open issues. Preview diverifikasi sebelum production promotion; release flag untuk provider integration. Jangan meluncurkan UI static prototype sebagai backend MVP.

### 12.1 Cara kerja sesi pengembangan GPT

1. Baca AGENTS.md, PRD, TDD, WP terkait, progress, dan git status; jangan menimpa perubahan user.
2. Konfirmasi scope serta risiko, usulkan rencana dan kriteria lulus.
3. Implementasi satu WP pada branch atau checkpoint; gunakan mock bila API key belum tersedia.
4. Jalankan test, lint, typecheck, build; cek responsive/accessibility dan regression.
5. Catat keputusan, file yang berubah, known limitations, test results, dan next WP di progress/changelog.
6. Commit setelah review sesuai workflow repo; jangan push/deploy, membuat layanan berbayar, menjalankan migration production, atau memakai credential tanpa otorisasi yang sesuai.
7. Pada sesi baru, repository + docs menjadi source of truth. Jangan mengasumsikan history chat lengkap atau mengirim secret/raw personal information ke prompt.

AGENTS.md final ditulis pada WP-01.07; instruksi di atas merupakan rancangan awal.

## 13. Release validation — traceability P0

| PRD FR | Modul/phase utama | Acceptance test/gate |
|---|---|---|
| FR-01–03 | Discovery/Phase 03 | Search ambiguity, filter, detail provenance and unknown fields |
| FR-04–05 | Builder/04 | Dedup, persistence, valid limits/date/travel preferences, mode-specific inputs |
| FR-06–07 | Engine/05 + Routes/07 | Both modes, every explicit item accounted, constraints, route/ETA status |
| FR-08 | Result/05 + Routes/07 | Timeline/map same day order and separate travel vs visit durations |
| FR-09 | Editor/08 | Move/edit/locks, validation, cancel retains active revision |
| FR-10 | Navigation/07 | Correct place/segment links, mobile waypoint fallback |
| FR-11–12 | Visual/share/08 | Journal/Minimal long text, PNG, sanitized read-only link, revoke |
| FR-13 | Draft/04 + Auth and DB trip save/08 | Draft recovery, login import, cross-device read and delete; deny foreign owner |
| FR-14 | Engine/05 | Explain grouping, pending/conflicts, uncertain data, empty day |
| FR-19–20 | Method/04 + Auto/06 | Both paths independently; switching retains selected list; auto only known destinations + reasons |
| FR-21 | PWA/09 + all phases | Free core, unsupported offline features clearly marked, installability where supported |

FR-15–17 (Apple Maps, PDF, budget) P1; FR-18 P2. Test at minimum: unit (selection uniqueness, time overlap, all IDs accounted, unknown travel ≠ 0, locks, venue, DST/timezone handling, determinism), contract (provider malformed/partial/429/timeout, idempotent jobs, concurrent edits), DB security (RLS against another user, share revoke, deletion), E2E both modes with Bali fixture, mobile 360 px / tablet / desktop, PWA offline draft/reconnect, load & cost controls, actual Maps smoke with approved test budget. Review an actual pilot usability exercise before public release even if design-stage test was deferred.

**Definition of Done for production MVP:** all P0 pass; no unresolved critical security/privacy/data-license issues; staging smoke and rollback exercised; Google quota/budget set; pilot catalog validated and authorized; both modes route integration and display verified; analytics/test evidence captured. TDD completion is not MVP completion.

## 14. Work breakdown & handoff

| Phase | Scope | Gate |
|---|---|---|
| 01 | Technical Planning | Review 7 work packages |
| 02 | Foundation | Repo, migrations, dev/test build, baseline auth/ownership |
| 03 | Discovery | Published authorized Bali catalog |
| 04 | Build My Trip | Valid manual draft; local persistence |
| 05 | Engine | Deterministic fixture/mocked scheduling, unplaced reasons |
| 06 | Plan for Me | Candidates + reasons, shared engine |
| 07 | Maps | Provider-policy review, cost gate, live routes/map/nav |
| 08 | Management/Visual | Edit, account save, share/revoke, PNG |
| 09 | PWA/QA | FR P0 + reliability/security/a11y gates |
| 10 | Deployment/validation | Closed beta, measurement, feedback |

| Technical Planning WP | Deliverable | Status |
|---|---|---|
| WP-01.01 | TDD v0.1 (this document) | Draft complete; review |
| WP-01.02 | Architecture detail / C4, runtime sequences, ADRs | Next |
| WP-01.03 | ERD, schema, RLS and migrations plan | Pending |
| WP-01.04 | API specification (OpenAPI/DTO/errors/contracts) | Pending |
| WP-01.05 | Itinerary Engine specification and fixtures | Pending |
| WP-01.06 | Implementation backlog, WPs, acceptance criteria | Pending |
| WP-01.07 | AGENTS.md & development workflow | Pending |

## 15. Open decisions and risks

| Keputusan belum final | Rekomendasi / alasan | Kapan dikunci |
|---|---|---|
| Nama dan branding | Working title; konfigurasi terpisah | Sebelum launch |
| Wilayah pilot | Bali; audit sumber katalog & venue/events | WP-01.03/Phase 03 |
| Sumber data/izin Google | Katalog independen + Google reference; review downstream itinerary/export/route use | Sebelum Phase 07 |
| Akun | Guest-first, email login untuk cloud save/share; pilih mekanisme email dan delivery | WP-01.04/Phase 02 |
| Deployment | Vercel/Supabase; verifikasi hosting region, runtime & job worker | WP-01.02 |
| Budget/quota | Tentukan anggaran bulanan dan units per job sebelum real API | WP-01.05/Phase 07 |
| Pace & constraint defaults | Terlihat & dapat diubah, data waktu tidak dikarang | WP-01.05 |
| Retention/share visibility | Minimal data, fixed revision, revoke; tetapkan expiry/retention dan kebijakan penghapusan | WP-01.03/04 |
| Timeline & developer capacity | Estimasi 11 minggu sebelumnya hanyalah asumsi; rebaseline setelah backlog | WP-01.06 |

Risiko prioritas: penggunaan provider tak sesuai izin, biaya matrix melonjak, ketersediaan/jam event tidak akurat, job timeout, kebocoran itinerary, regresi oleh sesi GPT yang berbeda. Mitigasi: deployment gates, atomic quote/limits, fixture/runtime validation, durable work execution, ownership tests, repo documentation dan CI. Jika provider tidak boleh dipakai untuk penyusunan/persistensi seperti dirancang, revisi ADR-004/006 dan pilih data berizin sebelum implementasi produksi.

## 16. References (official documentation checked 18 Dec 2026)

Referensi ini mendukung asumsi teknis, bukan jaminan harga/izin untuk kontrak billing tertentu. Periksa kembali ketika mengimplementasikan integrasi.

- S1 Google Places API policies & attribution: https://developers.google.com/maps/documentation/places/web-service/policies
- S2 Google Routes API policies & attribution: https://developers.google.com/maps/documentation/routes/policies
- S3 Compute Route Matrix: https://developers.google.com/maps/documentation/routes/compute_route_matrix
- S4 Maps URLs: https://developers.google.com/maps/documentation/urls/get-started
- S5 Routes API usage and billing: https://developers.google.com/maps/documentation/routes/usage-and-billing
- S6 Google Maps Platform pricing: https://developers.google.com/maps/billing-and-pricing/pricing
- S7 Supabase Row Level Security: https://supabase.com/docs/guides/database/postgres/row-level-security
- S8 Supabase auth anonymous users (alternative guest approach, not selected): https://supabase.com/docs/guides/auth/auth-anonymous
- S9 Google Cloud budgets and alerts: https://docs.cloud.google.com/billing/docs/how-to/budgets
- S10 Google Maps API security guidance: https://developers.google.com/maps/api-security-best-practices
- S11 Next.js PWA guide: https://nextjs.org/docs/app/guides/progressive-web-apps

**Next action:** review ADR, open decisions, dan scope. Lanjutkan WP-01.02 untuk system context/component/deployment diagram, trust boundaries dan generation/save/share sequence; tanpa membuka layanan berbayar atau mengubah PRD yang telah disetujui.
