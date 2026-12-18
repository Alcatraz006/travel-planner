# Development Backlog Travel Planner v0.1
## Phase 01 — WP-01.06

| Metadata | Nilai |
|---|---|
| Tanggal | 18 Desember 2026 |
| Status | Draft siap review; belum ada implementasi |
| Companion | Travel-Planner-Development-Backlog-v0.1.json |
| Product | Travel Planner (working title), Indonesia; Bali pilot usulan |
| Scope | Website responsif/PWA, manual + auto, gratis MVP, template visual, Google Maps |

## 1. Tujuan dan aturan baseline

Backlog memecah fase implementasi TDD §14 menjadi paket yang bisa dikerjakan satu sesi atau beberapa sesi GPT. PRD menentukan scope P0/P1/P2; IA dan desain menentukan pengalaman, TDD/SAD/DB menentukan batas sistem, API/OpenAPI menjadi kontrak boundary, engine specification menentukan aturan algoritma. Jika konflik, catat ADR dan revisi dokumen terkait dengan persetujuan, bukan mengubah diam-diam. Seluruh pekerjaan P0 harus lulus sebelum launch. Tidak membangun repository, melakukan deploy atau memanggil API live dalam WP ini.

**Baseline (versi yang ditinjau):**
- PRD-Travel-Planner-v0.2.md
- Travel-Planner-IA-User-Flow-v0.1.md
- Travel-Planner-Wireframe-v0.1.html
- Travel-Planner-Design-System-v0.1.pdf
- Travel-Planner-Design-Tokens-v0.1.json
- Travel-Planner-High-Fidelity-v0.1.html
- Travel-Planner-TDD-v0.1.md
- Travel-Planner-System-Architecture-v0.1.md
- Travel-Planner-Database-Design-v0.1.md
- Travel-Planner-ERD-v0.1.png
- Travel-Planner-API-Specification-v0.1.md
- Travel-Planner-OpenAPI-v0.1.yaml
- Travel-Planner-Itinerary-Engine-Specification-v0.1.md
- Travel-Planner-Itinerary-Engine-Fixtures-v0.1.json

Design handoff: Tropical Editorial, semantic colors/token, DM Sans dan Playfair Display editorial, grid 4/8/12 kolom, 360/768/1024 breakpoint; original/licensed photo, Journal dan Minimal. Prototype HTML adalah referensi interaksi/visual, bukan source production; jangan menyalin hardcoded fake data atau mengeklaim offline/nav yang belum ada.

## 2. Roadmap dan effort

| Phase | Fokus | WP | Person-days (range) | Exit gate |
|---|---|---:|---:|---|
| 02 | Foundation | 5 | 13–21 | Repository, schema, CI, identity minimum, security baseline |
| 03 | Discovery | 3 | 7–12 | Katalog pilot yang disetujui, search/filter/detail berfungsi |
| 04 | Build My Trip | 3 | 6–11 | Manual draft valid, pemulihan lokal, metode pilihan |
| 05 | Itinerary Engine | 6 | 15–26 | Solver mock deterministik, worker durable, hasil transparan |
| 06 | Plan for Me | 2 | 4–8 | Dua metode independen, shared engine, rekomendasi beralasan |
| 07 | Google Maps | 5 | 13–23 | Izin/biaya disetujui, live routing/map/nav terverifikasi |
| 08 | Management & Visual | 5 | 14–24 | Edit, cloud save, account/delete, PNG dan share/revoke |
| 09 | PWA & QA | 4 | 10–18 | Semua P0, security, a11y, cost, reliability diuji |
| 10 | Deployment & Validation | 3 | 5–10 | Staging siap, beta terbatas atas izin, hasil validasi |
| **Total Phase 02–10** | | **36** | **87–153** | Semua exit gate P0 |

Estimasi awal 87–153 person-days efektif (1 hari = asumsi 6–8 jam kerja fokus developer/reviewer; GPT membantu tetapi bukan pengali kapasitas terukur). Jika satu orang 5 hari/minggu, setara sekitar 17.4–30.6 minggu kerja efektif, **bukan janji kalender**. Tidak termasuk waktu tunggu persetujuan, akses akun, rekrutmen/observasi beta atau rework besar; tidak mengasumsikan tim paralel. Asumsi lama 11 minggu belum terkonfirmasi; rebaseline setelah velocity Phase 02. Estimasi per WP termasuk coding/review/regression lokal, sedangkan Phase 09 fokus pengujian lintas sistem. Owner belum menyetujui kapasitas, anggaran atau tanggal launch.

## 3. Milestone, dependensi, prioritas

M1 (02–04): fondasi + discovery + draf; M2 (05–06): dua mode dengan MOCK, belum layak dipakai untuk perjalanan aktual; M3 (07–08): maps dan management/visual setelah gate; M4 (09): release candidate; M5 (10): closed beta dan validasi keputusan. Mode mock dapat dipakai mengembangkan WP 07.02–08 secara lokal sebelum izin live, tetapi status exit Phase 07/launch tetap blocked. Jangan mengakali quota/provider gate dengan fixture production. Fase mengatur urutan default, dependensi langsung mengatur kesiapan WP; verifikasi exit gate fase sebelum memulai fase berikutnya.

Prioritas P0 = wajib MVP, P1 = kandidat pasca-MVP, P2 = eksplorasi kemudian. Semua paket teknis P0 di bawah juga mencakup enabling work; P0 bukan klaim sudah selesai. Status planned → ready → in_progress → review → done; blocked jika dependensi/approval/test belum lulus. Ready hanya jika dependency done, akses tersedia dan scope disepakati. Split WP jika terlalu besar; ID stabil, child ID mis. WP-05.02.a.

## 4. Implementation backlog (epic → work package)

Setiap WP mempunyai deliverable, acceptance criteria eksplisit, referensi layar/FR, kontrak API serta test yang harus dibuat dan lulus. Estimasi ialah person-days, bukan waktu GPT. WP-01.07 menjadi external prerequisite (belum selesai).

### Phase 02 — Foundation

#### WP-02.01 — Inisialisasi repository, dokumentasi, runtime dan CI

- Epic: Foundation & repo · P0 · Planned · 2–3 person-days.
- Depends on: WP-01.07
- Trace: FR-21; screen internal
- User story: Sebagai pengembang, saya ingin setup reproducible agar sesi GPT berikutnya dapat melanjutkan pekerjaan tanpa menebak environment.
- Technical tasks:
  - Tetapkan runtime dan scaffold App Router
  - Tambahkan config lint/type/build/test dan CI
  - Dokumentasikan setup/env/checkpoint.
- Output: README, AGENTS, pnpm lock, env example, CI
- Approval/gate: Phase 01 review dan otorisasi repo; jangan push/deploy tanpa persetujuan.
- Acceptance criteria:
  - Versi Node/deps stabil dipin
  - clean clone install frozen, lint, typecheck, unit, build, E2E smoke berhasil
  - mock default, tidak ada secret atau push tanpa izin.

#### WP-02.02 — Design tokens, komponen dan shell responsif

- Epic: Foundation & UI · P0 · Planned · 2–3 person-days.
- Depends on: WP-02.01
- Trace: FR-21; screen IA-01, IA-02, IA-15, IA-17
- User story: Sebagai wisatawan, saya ingin navigasi konsisten pada ponsel dan desktop agar dapat menyelesaikan wizard tanpa hambatan.
- Technical tasks:
  - Implementasikan CSS token dan primitives
  - Rancang global shell dan wizard shell
  - Uji breakpoint, focus dan keyboard.
- Output: src/styles, components/ui, layout, Storybook alternatif lokal
- Acceptance criteria:
  - Token Tropical Editorial dan fallback font benar
  - 360/768/1024 px, fokus keyboard, label status, touch 44 px, reduced motion
  - nav global berbeda dari wizard.

#### WP-02.03 — Migrasi 001–003 katalog, trip dan revision

- Epic: Data foundation · P0 · Planned · 3–5 person-days.
- Depends on: WP-02.01
- Trace: FR-01, FR-02, FR-03, FR-13; screen internal
- User story: Sebagai pengembang, saya ingin schema katalog dan trip berconstraint agar integritas data tidak hanya bergantung UI.
- Technical tasks:
  - Buat migration private/public dan katalog
  - Buat tabel trip/revisi dan composite constraints
  - Uji migration/reset lokal.
- Output: supabase/migrations, local seed, tests/integration
- Test refs: DB-01, DB-02, DB-03, DB-04, DB-05 (primary ownership; QA regression all).
- Acceptance criteria:
  - FK/unique/check/composite constraint lulus
  - tabel default-deny sejak dibuat
  - seed sintetis terpisah dan ditolak di prod.

#### WP-02.04 — Migrasi 004–007 job, quota, share dan RLS

- Epic: Data foundation · P0 · Planned · 3–5 person-days.
- Depends on: WP-02.03
- Trace: FR-06, FR-12, FR-13, FR-21; screen internal
- User story: Sebagai pemilik perjalanan, saya ingin data saya terisolasi agar tidak dapat dibaca pengguna lain.
- Technical tasks:
  - Buat tabel queue/ledger/share
  - Terapkan RLS/grants/secured RPC
  - Uji dua akun, guest dan race.
- Output: private schema, grants, scoped RPC, RLS, migration tests
- Test refs: DB-09, DB-10, DB-11, DB-23 (primary ownership; QA regression all).
- Acceptance criteria:
  - A/B dan G1/G2 tidak bisa mengakses data silang
  - direct write dan private schema ditolak
  - narrow RPC, lease/fence dan atomic reserve diuji di DB test.

#### WP-02.05 — Auth minimum, guest session, DTO dan OpenAPI tooling

- Epic: Identity & contracts · P0 · Planned · 3–5 person-days.
- Depends on: WP-02.01, WP-02.04
- Trace: FR-13, FR-21; screen IA-16
- User story: Sebagai pengguna, saya ingin mencoba tanpa login dan masuk ketika diperlukan agar proses mulai ringan.
- Technical tasks:
  - Tetapkan auth/session design
  - Implementasikan guest bootstrap dan auth minimum
  - Pin OpenAPI tooling, DTO dan contract tests.
- Output: src/shared, security, /guest-sessions, auth shell
- Owns API: POST /guest-sessions
- Test refs: API-04, API-26 (primary ownership; QA regression all).
- Approval/gate: Pilih mekanisme akun & email, verifikasi versi dan session/retention awal.
- Acceptance criteria:
  - Pilih dan dokumentasikan login/email delivery, CSRF origin, scoped bearer, expiry
  - seluruh OpenAPI lint/codegen/contract contoh lulus
  - logout tidak otomatis mengimpor atau membuka draf privat.

**Phase exit gate:** Repository, schema, CI, identity minimum, security baseline. Simpan evidence serta review; jika gagal, status blocked dan perbaiki sebelum promosi.

### Phase 03 — Discovery

#### WP-03.01 — Audit wilayah dan sumber/aset; curated catalog

- Epic: Catalog governance · P0 · Planned · 2–4 person-days.
- Depends on: WP-02.03, WP-02.05
- Trace: FR-01, FR-02, FR-03; screen internal
- User story: Sebagai wisatawan, saya ingin menemukan tempat yang benar-benar tersedia di daerah pilot agar rekomendasi dapat dipercaya.
- Technical tasks:
  - Audit sumber dan hak publikasi
  - Kurasi region/venue/destination/event/asset
  - Buat import operator dan validasi publication gate.
- Output: catalog manifest, source rights register, published seed/import CLI
- Test refs: DB-17, DB-21, ENG-22 (primary ownership; QA regression all).
- Approval/gate: Konfirmasi pilot, hak data/aset, workflow operator.
- Acceptance criteria:
  - Owner konfirmasi Bali dan sumber
  - venue/event beda ID, timezone, status jam dan provenance
  - publikasi hanya konten terverifikasi berizin
  - fixture tetap terpisah.

#### WP-03.02 — Search wilayah, kategori dan listing/detail destinasi

- Epic: Discovery API · P0 · Planned · 2–4 person-days.
- Depends on: WP-03.01, WP-02.05
- Trace: FR-01, FR-02, FR-03; screen IA-01, IA-02, IA-03, IA-05, IA-06
- User story: Sebagai wisatawan, saya ingin mencari wilayah dan menyaring katalog agar dapat memilih tempat relevan.
- Technical tasks:
  - Bangun read repository dan search/filter/paging
  - Implementasikan lima handler katalog
  - Uji suppression/provenance/unknown.
- Output: 5 catalog read endpoints, repository, DTO tests
- Owns API: GET /regions, GET /regions/{regionId}, GET /categories, GET /regions/{regionId}/destinations, GET /destinations/{destinationId}
- Test refs: API-01, API-02, API-03 (primary ownership; QA regression all).
- Acceptance criteria:
  - Query/ambiguity, kategori, paging cursor stable, empty/invalid filter
  - suppress unpublished dan raw provider
  - detail unknown tidak dipastikan.

#### WP-03.03 — Beranda, jelajahi, detail wilayah, destinasi dan filter

- Epic: Discovery UI · P0 · Planned · 3–4 person-days.
- Depends on: WP-03.02, WP-02.02
- Trace: FR-01, FR-02, FR-03; screen IA-01, IA-02, IA-03, IA-05, IA-06
- User story: Sebagai wisatawan, saya ingin melihat foto dan detail tempat agar dapat memilih destinasi dengan yakin.
- Technical tasks:
  - Bangun home/explore/region detail
  - Bangun cards, filter dan detail destination
  - Implementasikan state loading/empty/error dan E2E.
- Output: src/features/discovery, page states, E2E
- Acceptance criteria:
  - Kartu/sumber/jam/foto sesuai data sah
  - empty/error/loading, back dan deep-link bekerja
  - desain high-fi sebagai referensi, bukan HTML runtime.

**Phase exit gate:** Katalog pilot yang disetujui, search/filter/detail berfungsi. Simpan evidence serta review; jika gagal, status blocked dan perbaiki sebelum promosi.

### Phase 04 — Build My Trip

#### WP-04.01 — IndexedDB draft schema, version, recovery & mode selection

- Epic: Trip builder · P0 · Planned · 2–4 person-days.
- Depends on: WP-03.03, WP-02.05
- Trace: FR-04, FR-13, FR-19, FR-21; screen IA-04, IA-15
- User story: Sebagai wisatawan, saya ingin melanjutkan draf setelah menutup browser dan beralih metode tanpa hilang pilihan.
- Technical tasks:
  - Buat IndexedDB adapter/versioned DTO
  - Buat method selector dan recovery
  - Uji refresh, clear dan switch.
- Output: draft repo, migration, method screen
- Test refs: DB-20 (primary ownership; QA regression all).
- Acceptance criteria:
  - Draft UUID dibuat sekali saat mulai
  - refresh/offline bertahan, logout/shared device clear eksplisit
  - switching mode mempertahankan selection tanpa cloud sync otomatis.

#### WP-04.02 — Shortlist, detail save dan review pilihan

- Epic: Trip builder · P0 · Planned · 2–3 person-days.
- Depends on: WP-04.01
- Trace: FR-04, FR-19; screen IA-05, IA-06, IA-07
- User story: Sebagai wisatawan, saya ingin mengumpulkan dan menghapus pilihan destinasi dengan mudah agar daftar saya siap dijadwalkan.
- Technical tasks:
  - Implementasikan reducer dan limit/dedup
  - Hubungkan tombol card/detail dan shortlist
  - Tambahkan priority, required, CTA dan tests.
- Output: selection reducer, cards, sticky CTA
- Acceptance criteria:
  - Tambah/hapus idempotent, dedup ID, max 20, satu minimum manual
  - navigasi kembali tidak menghilangkan pilihan
  - prioritas dan required jelas.

#### WP-04.03 — Trip setup dan point resolve (independent/mock)

- Epic: Trip builder · P0 · Planned · 2–4 person-days.
- Depends on: WP-04.02, WP-02.05
- Trace: FR-05, FR-19, FR-20; screen IA-08
- User story: Sebagai wisatawan, saya ingin menentukan durasi, lokasi dan pace agar jadwal sesuai perjalanan saya.
- Technical tasks:
  - Bangun form conditional manual/auto
  - Implementasikan resolve independen/mock dan Zod validation
  - Uji batas dan timezone.
- Output: PlanInput form, /points/resolve, semantic tests
- Owns API: POST /points/resolve
- Acceptance criteria:
  - 1–7 hari, car, pace/default window editable, tanggal nullable timezone tujuan, origin/end venue/ambiguity, minat/required auto
  - validasi server, lokasi opsional dan private
  - tanpa autocomplete berbayar.

**Phase exit gate:** Manual draft valid, pemulihan lokal, metode pilihan. Simpan evidence serta review; jika gagal, status blocked dan perbaiki sebelum promosi.

### Phase 05 — Itinerary Engine

#### WP-05.01 — Pure domain types, constraints dan graph mock

- Epic: Engine · P0 · Planned · 2–3 person-days.
- Depends on: WP-04.03, WP-02.05
- Trace: FR-06, FR-07, FR-14; screen internal
- User story: Sebagai pengembang, saya ingin domain kontrak yang terisolasi agar engine diuji tanpa database atau Google.
- Technical tasks:
  - Definisikan types dan reason codes
  - Normalisasi windows/venue/graph
  - Validasi semantic input dan fixture.
- Output: domain/itinerary, graph fixture, ports
- Test refs: API-07, ENG-03, ENG-04, ENG-08, ENG-11, ENG-12, ENG-13, ENG-14, ENG-20, ENG-21 (primary ownership; QA regression all).
- Acceptance criteria:
  - Tidak import server/React
  - validasi lock/required/excluded, directed costs unknown bukan 0, timezone Asia tujuan, fixed event no invented slot, fixture JSON terpakai.

#### WP-05.02 — Day simulator: window, transfer, lunch, event, return

- Epic: Engine · P0 · Planned · 3–5 person-days.
- Depends on: WP-05.01
- Trace: FR-06, FR-07, FR-14; screen internal
- User story: Sebagai wisatawan, saya ingin jadwal yang mempertimbangkan waktu tempuh dan jeda agar rencana tidak bertabrakan.
- Technical tasks:
  - Implementasikan simulator waktu, lunch dan check-in
  - Terapkan route buffer dan pulang
  - Bangun final validator dan property tests.
- Output: simulateDay, availability, final validator
- Test refs: DB-07, DB-19, ENG-15 (primary ownership; QA regression all).
- Acceptance criteria:
  - Tidak overlap, check-in/meal/buffer/return dihitung
  - date null dan dated closure benar
  - empty flexible, unknown status dan unplaced eksplisit
  - Bali reference arithmetic sesuai fixture.

#### WP-05.03 — Manual candidate strategy, grouping, constrained insertion

- Epic: Engine · P0 · Planned · 3–5 person-days.
- Depends on: WP-05.02
- Trace: FR-06, FR-07, FR-14; screen internal
- User story: Sebagai wisatawan, saya ingin semua pilihan saya dipertimbangkan tanpa tambahan tersembunyi agar tetap mengendalikan itinerary.
- Technical tasks:
  - Implementasikan candidate strategy manual
  - Bangun grouping/affinity dan bounded insertion
  - Keluarkan placed/unplaced dengan reasons.
- Output: manualCandidate, affinity, scheduler, reason codes
- Test refs: ENG-01, ENG-05, ENG-09, ENG-10, ENG-25, ENG-29 (primary ownership; QA regression all).
- Acceptance criteria:
  - Tanpa auto-add
  - semua pilihan eksplisit sekali placed/unplaced
  - stable precedence, bounded search, directed graph dan same venue
  - cap bukan bukti tak layak
  - ready/partial/failed sesuai spec.

#### WP-05.04 — Bounded local search, lock/edit semantic, repair

- Epic: Engine · P0 · Planned · 2–4 person-days.
- Depends on: WP-05.03
- Trace: FR-06, FR-07, FR-09, FR-14; screen internal
- User story: Sebagai wisatawan, saya ingin jadwal diperbaiki tanpa melanggar waktu yang dikunci agar hasil tetap sesuai kebutuhan.
- Technical tasks:
  - Implementasikan lexicographic objective/local improvement
  - Buat edit/lock validation dan bounded repair
  - Uji deterministic dan batas workload.
- Output: localImprove, edit validator, property tests
- Test refs: ENG-06, ENG-07, ENG-18, ENG-23, ENG-24 (primary ownership; QA regression all).
- Acceptance criteria:
  - Lock tidak digeser diam-diam, objective lexicographic, cap 8000/2000/3 pass/2 repair sebagai config usulan
  - determinisme dan validation setelah re-route
  - 20 kandidat/7 hari finite.

#### WP-05.05 — Durable queue, worker, idempotency dan lifecycle

- Epic: Generation runtime · P0 · Planned · 3–5 person-days.
- Depends on: WP-05.04, WP-02.04, WP-02.05
- Trace: FR-06, FR-13, FR-14; screen IA-09
- User story: Sebagai wisatawan, saya ingin hasil generate tetap tersedia saat refresh serta dapat membatalkan proses.
- Technical tasks:
  - Implementasikan scoped job service dan idempotency
  - Buat worker claim/fence/heartbeat/cancel
  - Integrasikan mock solver dan test retry.
- Output: /generations POST/GET/cancel, worker and lease
- Owns API: POST /generations, GET /generations/{generationId}, POST /generations/{generationId}/cancel
- Test refs: DB-12, DB-13, API-08, API-09, API-11, API-12 (primary ownership; QA regression all).
- Acceptance criteria:
  - Atomic admission, same key/hash replay vs 409, scoped poll hanya read, restart/reclaim fence, cancel/race no overwrite
  - mock provider no charges, no browser lifetime
  - test isolated DB.

#### WP-05.06 — Generating, ringkasan, timeline dan insight (mock)

- Epic: Result UI · P0 · Planned · 2–4 person-days.
- Depends on: WP-05.05, WP-04.03, WP-02.02
- Trace: FR-06, FR-08, FR-14; screen IA-09, IA-10, IA-11
- User story: Sebagai wisatawan, saya ingin melihat agenda dan alasan konflik agar dapat meninjau hasil sebelum menyimpannya.
- Technical tasks:
  - Buat polling status dan cancel/retry
  - Bangun overview/timeline/insight
  - Uji fixture Bali dan partial/failed.
- Output: itinerary result, status/retry/cancel, fixture E2E
- Test refs: API-05 (primary ownership; QA regression all).
- Acceptance criteria:
  - 3 hari Bali test, explicit accounting, time visit vs journey, unknown ETA/empty day, warning dan alasan
  - no live claim, retry mempertahankan draft, fixture label.

**Phase exit gate:** Solver mock deterministik, worker durable, hasil transparan. Simpan evidence serta review; jika gagal, status blocked dan perbaiki sebelum promosi.

### Phase 06 — Plan for Me

#### WP-06.01 — Eligible catalog query, ranking, diversity dan reasons

- Epic: Auto recommendation · P0 · Planned · 2–4 person-days.
- Depends on: WP-05.03, WP-03.02
- Trace: FR-19, FR-20; screen internal
- User story: Sebagai wisatawan yang belum punya daftar tempat, saya ingin rekomendasi relevan agar dapat merencanakan perjalanan dengan cepat.
- Technical tasks:
  - Implementasikan catalog eligibility/filter
  - Buat scoring, rank, diversity dan alasan
  - Uji no-match, required dan cap.
- Output: domain/recommendation, score/config tests
- Test refs: ENG-02, ENG-26 (primary ownership; QA regression all).
- Acceptance criteria:
  - Known permitted catalog only
  - minat filter, explicit always retained, stable scoring weights draft 30/25/20/15/10
  - shortage tidak mengarang kandidat
  - max 200 pre-rank/20 final.

#### WP-06.02 — Plan for Me integration dan review

- Epic: Auto recommendation · P0 · Planned · 2–4 person-days.
- Depends on: WP-06.01, WP-05.06, WP-04.03
- Trace: FR-06, FR-14, FR-19, FR-20; screen IA-04, IA-08, IA-09, IA-10
- User story: Sebagai wisatawan, saya ingin Plan for Me langsung menghasilkan draf tanpa harus memilih sendiri semua destinasi.
- Technical tasks:
  - Hubungkan auto strategy ke generation worker
  - Tampilkan alasan dan review auto
  - Uji kedua flow independen serta switch.
- Output: auto input, strategy dispatch, explanation UI, dual-mode E2E
- Test refs: API-06 (primary ownership; QA regression all).
- Acceptance criteria:
  - Dua mode independen use same simulator, required/unplaced dan recommendation reasons terlihat
  - back/switch preserve draft
  - hapus/regen review, tidak auto-accept.

**Phase exit gate:** Dua metode independen, shared engine, rekomendasi beralasan. Simpan evidence serta review; jika gagal, status blocked dan perbaiki sebelum promosi.

### Phase 07 — Google Maps

#### WP-07.01 — Provider rights, budget, host, privacy & keys decision

- Epic: Maps gate · P0 · Planned · 2–4 person-days.
- Depends on: WP-06.02, WP-03.01, WP-02.04
- Trace: FR-07, FR-08, FR-10, FR-21; screen internal
- User story: Sebagai product owner, saya ingin memahami hak data dan biaya sebelum mengaktifkan integrasi berbayar agar MVP gratis tetap terkendali.
- Technical tasks:
  - Review dokumen provider/host dan rights matrix
  - Tentukan quota/budget/credential policy
  - Catat sign-off atau blocked.
- Output: ADR, approved source/use matrix, budget & quota config, threat checklist
- Approval/gate: Persetujuan eksplisit biaya, rights, host/runtime, credential dan batas SKU; tidak membeli/mengaktifkan layanan di WP ini.
- Acceptance criteria:
  - Verifikasi actual terms/retention/durable derived output/SDK/SKU, host worker, latency, approve paid budget and per actor/job/global caps
  - tanpa approval tetap mock dan blocked untuk live.

#### WP-07.02 — Quota ledger service, admission & settlement

- Epic: Maps & quota · P0 · Planned · 3–5 person-days.
- Depends on: WP-07.01, WP-05.05
- Trace: FR-07, FR-21; screen internal
- User story: Sebagai product owner, saya ingin membatasi penggunaan provider agar retry dan request serentak tidak melampaui anggaran.
- Technical tasks:
  - Implementasikan reserve/admit/settle
  - Tambahkan safe counters dan rate limiting
  - Uji timeout/429/race/DB outage.
- Output: reservation service, audit counters, parallel tests
- Test refs: DB-14, DB-15, API-10, ENG-16 (primary ownership; QA regression all).
- Acceptance criteria:
  - Units atomic per SKU/job/actor/global including retry
  - uncertain timeout conservative, settle once, DB failure deny
  - no poll costs, fail closed
  - 64 max draft bukan budget.

#### WP-07.03 — Google adapter, authorized point resolution & route acquisition

- Epic: Maps & routing · P0 · Planned · 3–5 person-days.
- Depends on: WP-07.02, WP-05.04
- Trace: FR-05, FR-07, FR-08; screen IA-08
- User story: Sebagai wisatawan, saya ingin estimasi perjalanan yang bersumber dari data yang diizinkan agar rute realistis.
- Technical tasks:
  - Implementasikan adapters resolve/route matrix
  - Hubungkan budget, masks dan error
  - Uji failure mock dan smoke terbatas setelah izin.
- Output: RouteProvider/point adapter, restricted creds, mock+authorized smoke
- Approval/gate: Live smoke hanya dengan approval dan restricted test credential; mock sementara.
- Acceptance criteria:
  - Only fixed allowlist/masks, directed edges, missing/failure typed
  - reserve verify budget, ≤1 transient retry
  - policy-safe persistence, no raw response
  - actual live use only approval.

#### WP-07.04 — Final verification/repair, route preview API

- Epic: Maps & routing · P0 · Planned · 2–4 person-days.
- Depends on: WP-07.03, WP-05.05
- Trace: FR-06, FR-07, FR-08, FR-14; screen IA-11, IA-12
- User story: Sebagai wisatawan, saya ingin jadwal disesuaikan ketika estimasi berubah agar hasil tidak menyesatkan.
- Technical tasks:
  - Implementasikan verify/repair/unplace
  - Tambahkan scoped route preview endpoint
  - Uji refresh/unknown/fixture guard.
- Output: /routes/preview, verify worker, fallback states
- Owns API: POST /routes/preview
- Test refs: API-19, API-20, API-25, ENG-17, ENG-27, ENG-30 (primary ownership; QA regression all).
- Acceptance criteria:
  - Route target scoped revision/proposal
  - changed travel revalidate/repair/unplace
  - no fabricated ETA, no extra polling call, explicit refresh quota
  - production fixture denied.

#### WP-07.05 — Peta, ETA, Google Maps URLs dan fallback

- Epic: Maps UI · P0 · Planned · 3–5 person-days.
- Depends on: WP-07.04, WP-05.06, WP-02.02
- Trace: FR-08, FR-10; screen IA-10, IA-11, IA-12
- User story: Sebagai wisatawan, saya ingin melihat rute hari aktif dan membuka navigasi Google Maps agar mudah memulai perjalanan.
- Technical tasks:
  - Implementasikan map renderer dan day selection
  - Buat stop/day URL dan fallback
  - Uji attribution, ordering dan mobile.
- Output: maps UI, nav link generator, E2E
- Acceptance criteria:
  - Day/sequence matches timeline
  - attribution, online only
  - browser key domain/API restricted, private origin not shared
  - mobile waypoint constraints fallback per stop, unknown no false route.

**Phase exit gate:** Izin/biaya disetujui, live routing/map/nav terverifikasi. Simpan evidence serta review; jika gagal, status blocked dan perbaiki sebelum promosi.

### Phase 08 — Management & Visual

#### WP-08.01 — Editor: move/add/delete/duration/lock; preview and review

- Epic: Trip management · P0 · Planned · 3–5 person-days.
- Depends on: WP-07.04, WP-06.02
- Trace: FR-09, FR-14, FR-20; screen IA-13
- User story: Sebagai wisatawan, saya ingin mengubah hari, urutan atau durasi tanpa kehilangan rencana aktif sampai saya menyetujui perubahan.
- Technical tasks:
  - Buat editor dan lock controls
  - Integrasikan preview intent dan conflict report
  - Uji cancel/accept dan keyboard.
- Output: editor UI, edit intent, regen review tests
- Test refs: API-16, ENG-19 (primary ownership; QA regression all).
- Acceptance criteria:
  - Before/after, exact edit validated, invalid lock/conflict blocked
  - required removal explicit, cancellation no change active
  - keyboard alternative drag, clear warning/unplaced.

#### WP-08.02 — Account trips, draft import & acceptance transaction

- Epic: Trip management · P0 · Planned · 3–5 person-days.
- Depends on: WP-08.01, WP-02.05, WP-02.04
- Trace: FR-09, FR-13; screen IA-15, IA-16
- User story: Sebagai pengguna akun, saya ingin menyimpan dan membuka perjalanan lintas perangkat agar dapat melanjutkannya nanti.
- Technical tasks:
  - Buat CRUD/list/revision routes
  - Implementasikan explicit import dan immutable commit CAS
  - Hubungkan My Trips/login return dan uji owner.
- Output: trip CRUD, revision list/read/accept API + UI
- Owns API: GET /trips, POST /trips, GET /trips/{tripId}, PATCH /trips/{tripId}, DELETE /trips/{tripId}, GET /trips/{tripId}/revisions, POST /trips/{tripId}/revisions, GET /trips/{tripId}/revisions/{revisionId}
- Test refs: DB-06, DB-08, API-13, API-14, API-15, API-17, API-18, ENG-28 (primary ownership; QA regression all).
- Acceptance criteria:
  - Imported guest requires explicit same cookie/CSRF and input match
  - CAS one wins, immutable revisions, operation replay same, acknowledged partial only if no blocking contradiction
  - list/load/delete own only.

#### WP-08.03 — Account and deletion/revocation workflow

- Epic: Trip management · P0 · Planned · 2–4 person-days.
- Depends on: WP-08.02
- Trace: FR-13, FR-21; screen IA-17
- User story: Sebagai pengguna, saya ingin menghapus perjalanan atau akun saya agar memiliki kendali atas data.
- Technical tasks:
  - Implementasikan account UI dan reauth
  - Buat fence/revoke/erase job dan retry
  - Uji deletion concurrent dan privacy policy.
- Output: account page, /account DELETE, erase workflow
- Owns API: DELETE /account
- Test refs: DB-18, API-23, API-24 (primary ownership; QA regression all).
- Approval/gate: Persetujuan kebijakan retensi, erase, backup, reauth.
- Acceptance criteria:
  - Reauth and explicit confirmation, delete fences workers and revokes links, no resurrection
  - retention/backup policy approved, cleanup resumable, no raw personal logs.

#### WP-08.04 — Journal & Minimal template renderer

- Epic: Visual itinerary · P0 · Planned · 3–5 person-days.
- Depends on: WP-08.02, WP-02.02
- Trace: FR-11, FR-12; screen IA-14
- User story: Sebagai wisatawan, saya ingin poster yang sesuai jadwal aktif agar dapat menyimpan visual liburan.
- Technical tasks:
  - Buat layout Journal/Minimal dengan asset rights
  - Render Canvas preview dan PNG
  - Uji wrapping, dynamic height, private fields.
- Output: Canvas renderer, licensed asset manifest, PNG download
- Acceptance criteria:
  - 1080 width dynamic height, long title/7 days/no clipping, empty day label, approved revision only, no private address or raw maps data
  - export updates with active revision and screenshot/PNG test.

#### WP-08.05 — Fixed revision share create/list/read/revoke and public view

- Epic: Sharing · P0 · Planned · 3–5 person-days.
- Depends on: WP-08.02, WP-08.04
- Trace: FR-12, FR-13; screen IA-18, IA-19
- User story: Sebagai wisatawan, saya ingin berbagi jadwal yang dipilih dan mencabut tautannya agar kendali tetap di tangan saya.
- Technical tasks:
  - Implementasikan fixed revision sanitized projection dan token
  - Buat create/list/read/revoke handlers
  - Hubungkan share dialog/public page dan audit.
- Output: 4 share endpoints, dialog, public route
- Owns API: GET /trips/{tripId}/shares, POST /trips/{tripId}/shares, DELETE /trips/{tripId}/shares/{shareId}, GET /shares/{shareToken}
- Test refs: DB-16, API-21, API-22 (primary ownership; QA regression all).
- Acceptance criteria:
  - Explicit whitelist preview
  - digest token >=128 bits, no token log/replay
  - fixed revision, read-only no private fields, no-store/noindex, expired/revoked generic unavailable
  - owner only create/revoke.

**Phase exit gate:** Edit, cloud save, account/delete, PNG dan share/revoke. Simpan evidence serta review; jika gagal, status blocked dan perbaiki sebelum promosi.

### Phase 09 — PWA & QA

#### WP-09.01 — Manifest, service worker, icons and offline recovery

- Epic: PWA · P0 · Planned · 2–4 person-days.
- Depends on: WP-08.05, WP-08.03, WP-07.05, WP-04.01
- Trace: FR-21, FR-13; screen IA-01, IA-15
- User story: Sebagai wisatawan, saya ingin membuka aplikasi dan memulihkan draf saat offline agar pekerjaan tidak hilang.
- Technical tasks:
  - Buat manifest/icon/service worker
  - Batasi caching ke shell/static
  - Uji supported install, offline recovery dan update.
- Output: manifest, sw, icons, offline E2E
- Acceptance criteria:
  - Install on supported browser
  - shell/static permitted assets, never private/API/token cache
  - offline draft/recovery, network features disabled/clear retry
  - update version safe.

#### WP-09.02 — End-to-end dual modes, state and responsive accessibility

- Epic: QA · P0 · Planned · 3–5 person-days.
- Depends on: WP-09.01, WP-08.05, WP-08.03
- Trace: semua P0 (cross-cutting); screen IA-01..IA-19
- User story: Sebagai pengguna, saya ingin semua aksi utama dapat dilakukan di berbagai ukuran layar dan dengan keyboard.
- Technical tasks:
  - Buat E2E dual flow dan failure
  - Uji breakpoint, keyboard, contrast dan screenreader
  - Review desain/IA dan tangani defect.
- Output: Playwright device matrix, visual, keyboard/a11y audit
- Acceptance criteria:
  - Every PRD P0 and IA screen trace signed
  - both independently from search to save/share/nav/PNG
  - mobile 360, tablet 768, desktop 1024+, manual keyboard/screenreader and contrast, no critical issue.

#### WP-09.03 — Security, privacy, failure and regression suite

- Epic: QA · P0 · Planned · 3–5 person-days.
- Depends on: WP-09.01, WP-08.05, WP-07.05, WP-08.03
- Trace: semua P0 (cross-cutting); screen internal
- User story: Sebagai product owner, saya ingin bukti pengujian keamanan dan integritas agar pilot tidak merisikokan data.
- Technical tasks:
  - Jalankan/regress DB/API/ENG suite
  - Audit threats, redaction, secret, owner
  - Perbaiki defect dan laporkan blocker.
- Output: DB/API/ENG suite, threat tests, redaction report
- Acceptance criteria:
  - All 79 specified cases implemented/executed or documented alternate equivalence
  - cross-owner, CSRF, XSS, SSRF, stale worker, quotas, deletion/revoke/restore
  - no secret in bundle or logs
  - no unresolved critical/high.

#### WP-09.04 — Performance, cost guard, metrics & recovery drill

- Epic: Quality & observability · P0 · Planned · 2–4 person-days.
- Depends on: WP-09.03, WP-09.02
- Trace: semua P0 (cross-cutting); screen internal
- User story: Sebagai operator, saya ingin mengukur latency, biaya dan recovery agar gangguan dapat dideteksi sebelum pilot.
- Technical tasks:
  - Tentukan skenario load dan safe metrics
  - Uji p95, success, cost, alerts
  - Uji restore dan catat RPO/RTO.
- Output: staging load/metrics, alert, cost dashboard, restore report
- Test refs: DB-22 (primary ownership; QA regression all).
- Approval/gate: Ambang biaya, profil beban, RPO/RTO disetujui.
- Acceptance criteria:
  - p95 search≤3s generation≤30s measured incl queue at approved pilot
  - integrity 100%, technical success ≥95% target, partial tracked
  - RPO/RTO approved and restore exercised
  - budgets reconciled and alerts.

**Phase exit gate:** Semua P0, security, a11y, cost, reliability diuji. Simpan evidence serta review; jika gagal, status blocked dan perbaiki sebelum promosi.

### Phase 10 — Deployment & Validation

#### WP-10.01 — Staging readiness, compatible migration, release/rollback runbook

- Epic: Deployment · P0 · Planned · 2–4 person-days.
- Depends on: WP-09.04
- Trace: semua P0 (cross-cutting); screen internal
- User story: Sebagai operator, saya ingin release yang dapat di-rollback agar kegagalan tidak merusak data.
- Technical tasks:
  - Siapkan staging config, migration & credentials
  - Susun checklist dan rollback runbook
  - Review evidence dan approval.
- Output: release checklist, runbook, evidence bundle
- Approval/gate: Persetujuan promosi, migration dan production release terpisah.
- Acceptance criteria:
  - Separate DB/keys, HTTPS, production excludes fixtures
  - backup/restore and flags/kill switch exercised
  - data rights/product sign-off and no production action without explicit authorization.

#### WP-10.02 — Closed beta rollout and usability validation

- Epic: Pilot · P0 · Planned · 2–4 person-days.
- Depends on: WP-10.01
- Trace: semua P0 (cross-cutting); screen IA-01..IA-19
- User story: Sebagai product owner, saya ingin menguji dua metode dengan pengguna awal agar memahami kebutuhan dan biaya nyata.
- Technical tasks:
  - Rekrut peserta berizin dan jalankan tasks
  - Luncurkan closed beta hanya setelah approval
  - Pantau metrics dan stop conditions.
- Output: pilot protocol, consent/feedback, safe metrics
- Approval/gate: Persetujuan peserta/consent/rollout; beta tidak otomatis publik.
- Acceptance criteria:
  - 5–8 prototype/task participants across both modes then limited beta
  - collect activation/time-to-value/save-share/satisfaction/recommendation acceptance and cost
  - approved rollout only, stop on privacy/budget/critical failures.

#### WP-10.03 — MVP decision, issues, retrospective and backlog vNext

- Epic: Pilot review · P0 · Planned · 1–2 person-days.
- Depends on: WP-10.02
- Trace: semua P0 (cross-cutting); screen internal
- User story: Sebagai product owner, saya ingin keputusan berbasis hasil beta agar pengembangan selanjutnya tidak menambah fitur yang tidak perlu.
- Technical tasks:
  - Analisis metrics berdasarkan mode
  - Prioritaskan temuan dan bug
  - Dokumentasikan keputusan go/iterate/pause.
- Output: validation report, decision log, prioritized backlog
- Approval/gate: Keputusan owner go/iterate/pause.
- Acceptance criteria:
  - Segment by mode, compare targets and confidence/sample caveat
  - decide continue/iterate/pause with owner
  - no monetization or post-MVP feature auto-approved.

**Phase exit gate:** Staging siap, beta terbatas atas izin, hasil validasi. Simpan evidence serta review; jika gagal, status blocked dan perbaiki sebelum promosi.

## 5. P0 traceability: product → implementation

| FR | Primary delivery WPs (cross-cutting QA excluded) |
|---|---|
| FR-01 | WP-02.03, WP-03.01, WP-03.02, WP-03.03 |
| FR-02 | WP-02.03, WP-03.01, WP-03.02, WP-03.03 |
| FR-03 | WP-02.03, WP-03.01, WP-03.02, WP-03.03 |
| FR-04 | WP-04.01, WP-04.02 |
| FR-05 | WP-04.03, WP-07.03 |
| FR-06 | WP-02.04, WP-05.01, WP-05.02, WP-05.03, WP-05.04, WP-05.05, WP-05.06, WP-06.02, WP-07.04 |
| FR-07 | WP-05.01, WP-05.02, WP-05.03, WP-05.04, WP-07.01, WP-07.02, WP-07.03, WP-07.04 |
| FR-08 | WP-05.06, WP-07.01, WP-07.03, WP-07.04, WP-07.05 |
| FR-09 | WP-05.04, WP-08.01, WP-08.02 |
| FR-10 | WP-07.01, WP-07.05 |
| FR-11 | WP-08.04 |
| FR-12 | WP-02.04, WP-08.04, WP-08.05 |
| FR-13 | WP-02.03, WP-02.04, WP-02.05, WP-04.01, WP-05.05, WP-08.02, WP-08.03, WP-08.05, WP-09.01 |
| FR-14 | WP-05.01, WP-05.02, WP-05.03, WP-05.04, WP-05.05, WP-05.06, WP-06.02, WP-07.04, WP-08.01 |
| FR-19 | WP-04.01, WP-04.02, WP-04.03, WP-06.01, WP-06.02 |
| FR-20 | WP-04.03, WP-06.01, WP-06.02, WP-08.01 |
| FR-21 | WP-02.01, WP-02.02, WP-02.04, WP-02.05, WP-04.01, WP-07.01, WP-07.02, WP-08.03, WP-09.01 |

Semua 19 screen IA dirujuk secara eksplisit; QA harus menguji alur manual dan otomatis dari pemilihan daerah sampai hasil yang dapat ditinjau, edit, save, share, PNG, navigasi, failure dan recovery. API 24 operasi dimiliki oleh WP pada §4. Auth SDK dan UI page bukan API tambahan. OpenAPI lebih baru daripada TDD endpoint sketches; jangan membuat API preview lewat accept.

## 6. Test strategy & release evidence

| Suite | Jumlah | Primary implementer | Regression |
|---|---:|---|---|
| DB-01–23 | 23 | WP sesuai §4 | WP-09.03 + restore WP-09.04 |
| API-01–26 | 26 | WP sesuai §4 | WP-09.03 |
| ENG-01–30 | 30 | WP sesuai §4 | WP-09.03 |
| UI / A11y / E2E | cakupan 19 screen | WP layar | WP-09.02 |
| Performance/ops | pilot approved profile | WP-09.04 | WP-10.01 |

Setiap case referensi 79 test memiliki satu primary owner, bisa melibatkan WP lain dan dijalankan kembali setelah dependensi tersedia. Test yang membutuhkan provider nyata hanya setelah izin, selain itu stub/mock failure dan quota. Skenario ENG-01 baseline Bali sintetis memakai fixture JSON canonical dan OpenAPI examples; tidak memvalidasi jam kunjungan aktual. Pengujian status belum dijalankan. Gate tidak boleh dilewati dengan menghapus test; jika tidak relevan, catat alasan, test ekuivalen, reviewer approval.

Matriks test: unit Vitest domain pure (constraint, deterministic, unknown, reason); DB integration disposable local Supabase/Postgres (RLS, transaction, CAS, lease, quota, deletion); API structural OpenAPI dan semantic validation (auth, idempotency, no-store, errors); Playwright browser (dual-mode, recovery, share, responsive, PNG); staging load dan audit. Use independent graph/fixture and check 20/7; no live credentials in CI.

## 7. Definition of Ready / Done

**Ready:** dependensi selesai; source docs dan ID jelas; input/outputs, authorization dan test plan diketahui; keputusan owner terkait tersedia; branch clean/checkpoint; mock default.

**Done (setiap WP):**
- Deliverables nyata di repo dan tidak melampaui scope; migration forward-compatible dan tanpa production action otomatis.
- Unit/integration/contract/E2E relevan lulus; lint, typecheck, build, CI green atau blocker tercatat (blocker berarti belum done).
- Perubahan memenuhi P0, UI state/aksesibilitas dan provenance; no secrets/private data in logs/client; negative security test relevan.
- API/DB/engine compatibility check; jika kontrak perlu berubah, ADR + versioned spec update + regression, review dulu.
- Review diff, changed files, commands/results, known limitations, rollback, migration/secret impact dan langkah manual; evidence disimpan di docs/development/progress.md.
- Commit kecil setelah review sesuai AGENTS; tidak push, deploy, menggunakan biaya atau menjalankan prod migration tanpa otorisasi. Status hanya done setelah evidence/review.

## 8. Pending decisions, risks dan mitigasi

| Decision / risiko | Default sementara | Owner gate |
|---|---|---|
| Nama/brand/language | Working title; Bahasa Indonesia, tidak hard-code logo final | WP-02.02 dan review produk |
| Pilot Bali dan katalog | Independent curated; fixture synthetic terpisah | WP-03.01 izin sumber/aset dan publikasi |
| Auth/email/retention | Guest-first; minimal login cloud, no auto import | WP-02.05 / 08.03 |
| Stack/host/worker | Next.js + Supabase kandidat; local DB queue/worker mock | WP-02.01, 07.01 verifikasi actual runtime |
| Defaults engine dan API contract gap | Draft pace/priority/reason, partialAck/lock confirmation; jangan silent schema change | WP-05.01–05.04 ADR sebelum implementasi; owner approve |
| Budget/rights/quotas | Default mock, 64 elements technical cap bukan anggaran | WP-07.01 approve actual budget and rights/limits |
| Data quality/copyright | Tidak mengarang slot/ETA, no durable provider output unless permitted | 03.01/07.01/08.04/08.05 |
| Privacy/retention/restore | Minimum data, no private cache, revoke and delete | 08.03/09.03/09.04 |
| Capacity/rework | Range person-days; re-estimate after foundation | 02 exit, owner review |
| Beta acceptance | Targets PRD hypotheses, not SLA; no launch date | 09.04/10.01/10.03 |

Risiko: quota/rights rejected → keep mock, independent lawful routing evaluation and revise scope with approval; no Google route claim. Worker failure → lease fencing, quota conservative, draft retained. Poor recommendation → analysis and revise weights based on pilot. Design usability issue → evidence and iterate, not expand MVP.

## 9. Pilot metrics & release acceptance

| Metric | Target / action |
|---|---|
| Activation | ≥40% choose region → generated / started region search |
| Time to value | Median ≤5 min from region selection |
| Technical success | ≥95% valid requests completed; Ready/Partial/Failed segmented, do not count every partial as success |
| Schedule integrity | 100% accepted no overlap or hidden explicit drop |
| Save/share adoption | ≥30% generated users save or share |
| Satisfaction | ≥4/5 task score |
| Recommendation acceptance | baseline preserved recommended / scheduled auto candidates saved |
| Search/generation latency | p95 ≤3s / ≤30s incl queue staging approved test |
| Cost per itinerary | approved budget and actual billing reconciliation |

Segment both planning modes; distinguish phase 00 prototype evidence from beta real data; 5–8 task users for usability, small closed beta after release gate. No invented baseline; gather only consented/minimized aggregate events, no precise coordinates, private content, identifiers/tokens in telemetry. User feedback and costs inform go/iterate/pause, not automatic monetization.

## 10. Post-MVP parking lot

- FUT-01 / P1 / FR-15: Apple Maps — Feedback pilot dan verifikasi dukungan platform.
- FUT-02 / P1 / FR-16: Export PDF — Permintaan pengguna dan audit aset.
- FUT-03 / P1 / FR-17: Budget planner — Sumber tarif yang dapat dipertanggungjawabkan.
- FUT-04 / P2 / FR-18: Replanning, social import, collaboration — Validasi pasar, scope/izin/biaya baru.

Excluded unless new approval: booking/payment, native apps, marketplace, AI artwork, premium paywall. No P1/P2 in P0 estimate.

## 11. Workflow GPT — execution card template

Use one WP at a time. AGENTS.md is next deliverable (WP-01.07); then Phase 02. Keep docs/technical, docs/product, docs/development and machine backlog in repository source of truth. A session should start with repo state, docs and target WP; implement only scope, run checks, report evidence, stop at review. Do not trust history alone or send credentials.

~~~text
Lanjutkan [WP-ID] pada repository Travel Planner.
Baca AGENTS.md, PRD v0.2, TDD, SAD, DB, OpenAPI, engine spec, backlog,
dan docs/development/progress.md. Periksa git status dan dependensi.
Sebutkan scope, rencana, acceptance criteria, serta keputusan yang belum disetujui.
Kerjakan satu WP, mock/default offline dev, jangan ubah kontrak/scope tanpa ADR.
Jalankan test terkait, lint, typecheck, build, dan E2E jika relevan.
Laporkan hasil/lulus/gagal, diff, risiko, manual steps, progress dan WP berikutnya.
Jangan push, deploy, mengakses provider berbayar atau migrasi prod tanpa izin.
~~~

Handoff record: WP-ID, status, baseline version, branch/commit jika ada, file changed, commands + results (not-run explicit), acceptance checkboxes, ADR/open decisions, migration/secret/cost impact, next dependency, reviewer. JSON companion adalah manifest machine-readable, bukan auto-executor atau import khusus platform. Update status after review, jangan mengeksekusi acceptance text sebagai shell.

## 12. WP-01.06 validation & next

Backlog design: 36 WP implementation, 9 phase, 17 P0 FR, 19 IA screen, 24 API operations, 79 canonical test IDs with primary owner. Validasi otomatis: unique IDs, dep references and topological order (WP-01.07 external), coverage sets, operation count, estimate sums, JSON roundtrip. Belum ada kode, runtime test, schema migration, auth, Maps live atau usability pilot dijalankan untuk WP ini. Estimates and numerical defaults require review.

Phase 01: WP-01.01–01.06 draft complete (6/7); WP-01.07 AGENTS.md & Development Workflow — next. Phase 02 only setelah technical planning review and workspace/repo setup authorized.

