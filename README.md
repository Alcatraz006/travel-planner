# Travel Planner

Fondasi aplikasi perencanaan perjalanan Indonesia — working title, MVP gratis, Bali sebagai pilot.
Repository privat: https://github.com/Alcatraz006/travel-planner

## Status

WP-02.01 selesai. WP-02.02 — fondasi UI untuk review lokal, belum fitur discovery, itinerary engine, PWA installable, akun, atau navigasi peta. Semua provider mock. Tidak ada deployment dan tidak memerlukan Google/Supabase credentials.

## Setup

- Node.js sesuai .node-version.
- pnpm sesuai packageManager di package.json.
- Dari root: pnpm install --frozen-lockfile (setelah lockfile tersedia).
- Opsional salin .env.example ke .env.local, biarkan ROUTE_PROVIDER=mock.
- pnpm dev, buka http://localhost:3000.

## Pratinjau lokal WP-02.02

Dengan `pnpm dev`:

- `/`: shell global dan halaman awal sementara.
- `/explore`, `/trips`, `/account`: rute placeholder dengan status jujur, bukan fitur aktif.
- `/planning-preview`: contoh wizard dua langkah, tanpa membuat atau menyimpan trip.
- `/ui-preview`: katalog komponen lokal untuk review, bukan fitur produk.

Font stack mengikuti design tokens; menggunakan font lokal/fallback tanpa permintaan eksternal.

## Verifikasi

- pnpm lint
- pnpm typecheck
- pnpm test:unit
- pnpm build
- pnpm exec playwright install chromium (hanya jika browser belum tersedia, unduh gratis dari sumber resmi).
- pnpm test:e2e (setelah build; memakai localhost port 4310).
- Jika Chromium kompatibel sudah terpasang, set PLAYWRIGHT_CHROMIUM_EXECUTABLE ke path executable lokal.
- pnpm check untuk menjalankan rangkaian lint/type/unit/build/E2E.

CI manual workflow_dispatch saja; jangan jalankan GitHub Actions sebelum pemilik menyetujui kuota. Tidak ada workflow deploy. Test DB/API dan full engine ditambahkan pada WP terkait, bukan test fiktif di fondasi.

## Dokumen

- [AGENTS.md](AGENTS.md): aturan repo.
- [PRD v0.2](docs/product/PRD-Travel-Planner-v0.2.md) dan design assets di docs/product.
- [Technical Design](docs/technical/Travel-Planner-TDD-v0.1.md), [System Architecture](docs/technical/Travel-Planner-System-Architecture-v0.1.md), [DB Design](docs/technical/Travel-Planner-Database-Design-v0.1.md), [API](docs/technical/Travel-Planner-API-Specification-v0.1.md), [OpenAPI](docs/technical/Travel-Planner-OpenAPI-v0.1.yaml), [Engine](docs/technical/Travel-Planner-Itinerary-Engine-Specification-v0.1.md).
- [Backlog](docs/development/Travel-Planner-Development-Backlog-v0.1.md), [Workflow](docs/development/Travel-Planner-Development-Workflow-v0.1.md), [Progress](docs/development/progress.md).

Baseline Phase 00/01 disetujui pengguna; parameter operasional yang memerlukan approval tetap terbuka. Jangan push, deploy, akses live provider atau melakukan migrasi production tanpa persetujuan terpisah.

## Identity / OpenAPI (WP-02.05)
Use `pnpm api:check` for the current contract subset and generated DTO checks, `pnpm api:generate` to regenerate after authorized contract changes. No new dependencies. Local-only guest session and email OTP UI preview: set `AUTH_MODE=local-mock APP_BASE_URL=http://127.0.0.1:4315` and run `pnpm dev --hostname 127.0.0.1 --port 4315`; use `node scripts/guest-smoke.mjs` with the same APP_BASE_URL while dev server is running. OTP preview never sends mail or produces credentials; guest store and CSRF key in memory; production route fails closed. See ADR-002 and WP evidence.

## Discovery API local review (WP-03.02)
Run CATALOG_MODE=local-review APP_BASE_URL=http://127.0.0.1:4317 pnpm dev --hostname 127.0.0.1 --port 4317. The five catalog GET APIs read the WP-03.01 explicitly reviewed local snapshot and recheck rights. Manifest remains draft; production fails closed; no provider/database connection. Run bash scripts/run-discovery-smoke.sh development, or after building, bash scripts/run-discovery-smoke.sh production (expects all five endpoints disabled). Do not expose the dev server outside loopback. Real catalog publication and production read adapter require separate authorization.

### Discovery UI (WP-03.03)

With the local-review command above, open http://127.0.0.1:4317/ and search Bali; Explore links to /regions/:regionId and /regions/:regionId/places/:destinationId. Search/filter/page state is encoded in the URL and retained on detail return. The client calls the relative, no-store Discovery API; no direct manifest access or third-party images. Unknown photos, schedules and location details are explicitly unavailable. Save/itinerary functionality remains deferred; links lead to the existing planning preview. Production continues to display the catalog-unavailable state.

For browser checks, run `pnpm test:e2e` after `pnpm build` (production restrictions and regression), then `pnpm exec playwright test --config playwright.discovery.config.ts` (separate loopback dev review server, real Discovery API). Existing manual CI runs both. 

### Local draft (WP-04.01)

Using the existing local-review command, choose a region and select **Mulai atau lanjutkan draf**. One active draft per region per browser profile is created/resumed atomically with a stable UUID. Change method and return via Perjalanan Saya; use explicit confirmation to delete a single draft or clear all local drafts on a shared device. No login, network write, cloud sync or provider call. IndexedDB v1 has no earlier shipped version; unsupported/corrupt records are retained and flagged; do not clear them unless intentionally discarding data. Browser storage may be evicted or disabled; cold-start offline shell is deferred until PWA. The selection/shortlist UI, preferences and engine are not implemented in this WP.

### Shortlist (WP-04.02)

Save or remove destinations from the region grid/detail or the draft's Places screen. If a region has no draft, the user's first Save creates the local draft; it does not choose a method. Review the shortlist, mark required and priority 1–20 (0 unspecified), and change methods without losing selections. Manual requires at least one; auto can review an empty shortlist. The next preference step is deliberately disabled until WP-04.03. Valid v1 records automatically migrate to DTO v2 in the same IndexedDB store; no raw provider data or destination names are persisted by the shortlist. Unknown/newer versions remain unreadable and retained.

### Trip setup (WP-04.03)

Run local review with `AUTH_MODE=local-mock CATALOG_MODE=local-review APP_BASE_URL=http://127.0.0.1:4317 pnpm dev --hostname 127.0.0.1 --port 4317`. Select a method, review destinations, then **Lanjut ke preferensi**. Save the setup explicitly to IndexedDB DTO v3 (valid earlier versions migrate without losing selections); the itinerary action remains disabled. Point lookup is opt-in only and uses guest bootstrap plus CSRF, Origin, idempotency key and local rights-reviewed venues. Unknown labels can remain private and unresolved. Venue identity is not proof of route/coordinates. No GPS, real provider, live account, cloud sync or paid autocomplete. Both modes accept nullable dates/points; date-only arithmetic follows destination calendar. Existing discovery smoke includes point HTTP smoke and verifies production denial.

## WP-09.01 — Mock PWA and offline recovery

Run only on the secure loopback development origin:
```sh
PWA_MODE=local-mock AUTH_MODE=local-mock CATALOG_MODE=local-review ROUTE_PROVIDER=mock APP_BASE_URL=http://127.0.0.1:4329 pnpm dev --hostname 127.0.0.1 --port 4329
```
After the status says recovery is ready, use the browser's install option (if supported) or the in-app prompt when available. While offline, open the home/My Trips/guest wizard recovery shell; it shows read-only summaries of existing IndexedDB v3 drafts. Network-required actions are not queued and private/account/share/API content is never stored in Cache Storage. Reconnect to resume the full draft; unsupported records are retained until normal online validation. Existing hydrated local draft editing continues independently when available. Keep storage on this device; browser eviction or disabled storage may prevent recovery. No automatic reload: close all Travel Planner tabs to activate a waiting update. Production auto-registration remains disabled. See ADR-021 and the WP-09.01 verification evidence.
