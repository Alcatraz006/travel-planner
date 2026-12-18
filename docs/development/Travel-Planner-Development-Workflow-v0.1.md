# Development Workflow — Travel Planner v0.1
## Phase 01 / WP-01.07

| Metadata | Detail |
|---|---|
| Date | 18 Desember 2026 |
| Status | Draft ready for owner review |
| Companion | AGENTS.md (root repository) |
| Baseline | PRD v0.2, IA/design v0.1, TDD/SAD/DB/API/engine v0.1, Development Backlog v0.1 |
| Implementation | 36 WP Phase 02–10; 108 technical tasks; 79 canonical DB/API/ENG cases |
| Current state | Phase 01 documents drafted; implementation not started; review and workspace authorization pending |

## 1. Objective and roles

Sumber kebenaran adalah file repository yang diperiksa, bukan ingatan percakapan. Kerjakan satu WP per sesi/kelompok sesi dengan checkpoint review. AGENTS.md adalah aturan root repository; workflow adalah playbook dan templates, bukan grant permission.

| Role | Responsibility |
|---|---|
| Product owner (pengguna) | Scope, prioritas, review desain/acceptance, data rights, budget, kredensial/akses, release, perubahan kontrak. |
| GPT / implementation assistant | Memeriksa repo, merencanakan, implementasi scope, membuat/menjalankan test, review diff, catat bukti dan blocker. |
| Reviewer (owner atau yang ditunjuk) | Verifikasi diff, AC, evidence; approve/request changes. GPT self-review bukan owner approval. |
| Operator (authorized) | Environment, billing, backup, migration/deployment sesuai runbook dan sign-off. Bisa orang yang sama, tetapi approval tetap dicatat. |

Belum ada penetapan tim, kapasitas, host, anggaran atau tanggal peluncuran. Person-days 87–153 dari backlog adalah range awal, bukan calendar commitment. Re-estimate setelah Phase 02.

## 2. Bootstrap repository (WP-02.01)

### 2.1 Before starting

- Owner meninjau Phase 01 dan menyetujui baseline; keputusan terbuka tidak harus semuanya final sebelum WP pertama jika belum diperlukan.
- Pilih repository/folder proyek dan aksesnya. Jika belum ada, inisialisasi Git lokal hanya setelah pengguna mengizinkan lokasi. Jangan membuat remote, akun/cloud project atau publish tanpa izin terpisah.
- Periksa tree, AGENTS yang sudah ada, git status, branch dan remote metadata jika repo sudah ada; jangan menimpa repo lain. Jika root tidak tersedia, minta pilihan lokasi.
- Salin dokumen asli versi yang diselesaikan dalam Library ke lokasi repo setelah otorisasi; pertahankan nama/versi. Jangan mengandalkan history chat atau link sementara.

### 2.2 Planned layout / file manifest

~~~text
travel-planner/
├── AGENTS.md
├── README.md
├── docs/
│   ├── product/
│   │   ├── PRD-Travel-Planner-v0.2.md
│   │   ├── Travel-Planner-IA-User-Flow-v0.1.md
│   │   ├── Travel-Planner-Wireframe-v0.1.html
│   │   ├── Travel-Planner-Design-System-v0.1.pdf
│   │   ├── Travel-Planner-Design-Tokens-v0.1.json
│   │   └── Travel-Planner-High-Fidelity-v0.1.html
│   ├── technical/
│   │   ├── Travel-Planner-TDD-v0.1.md
│   │   ├── Travel-Planner-System-Architecture-v0.1.md
│   │   ├── Travel-Planner-Database-Design-v0.1.md
│   │   ├── Travel-Planner-ERD-v0.1.png
│   │   ├── Travel-Planner-API-Specification-v0.1.md
│   │   ├── Travel-Planner-OpenAPI-v0.1.yaml
│   │   ├── Travel-Planner-Itinerary-Engine-Specification-v0.1.md
│   │   └── Travel-Planner-Itinerary-Engine-Fixtures-v0.1.json
│   └── development/
│       ├── Travel-Planner-Development-Backlog-v0.1.md
│       ├── Travel-Planner-Development-Backlog-v0.1.json
│       ├── Travel-Planner-Development-Workflow-v0.1.md
│       ├── progress.md
│       ├── changelog.md
│       ├── decisions/
│       └── evidence/
├── src/
│   ├── app/
│   ├── components/{ui,layout}/
│   ├── features/{discovery,trip-builder,itinerary,maps,visual}/
│   ├── domain/{catalog,recommendation,itinerary}/
│   ├── server/{services,repositories,providers,security,ports,jobs,composition}/
│   ├── worker/
│   ├── shared/
│   └── styles/
├── public/
├── supabase/{migrations/,seed.sql}
├── tests/{unit,integration,e2e}/
├── .github/workflows/
├── .env.example
├── .gitignore
├── package.json
└── pnpm-lock.yaml
~~~

Scaffold minimal di WP-02.01 dan tambah folder modul saat WP relevan. Root instructions harus berupa file nyata di root repo; preview chat saja tidak dibaca agen repository. Prototype HTML bukan source runtime; salin aset ke public/ hanya setelah rights audit. README mencantumkan path, run commands, scope. Jangan taruh source desain privat di repo publik tanpa izin.

### 2.3 Tooling baseline

WP-02.01 memilih kompatibilitas Node/pnpm/deps, pin runtime+lockfile, konfigurasi strict TS, lint/test/CI. Periksa dokumentasi resmi terkini saat implementasi untuk pemilihan versi, jangan asumsikan. Local/CI mock default, env example placeholder, ignore secret. Build reproducible clean clone. Berikut nama script usulan, bukan klaim yang sudah tersedia.

| Purpose | Proposed command / evidence |
|---|---|
| Runtime check | node --version; pnpm --version; verify package manager pin |
| Clean install | pnpm install --frozen-lockfile (setelah lock dibuat) |
| Lint | pnpm lint |
| Typecheck | pnpm typecheck |
| Unit | pnpm test:unit (Vitest) |
| Integration / contract | pnpm test:integration; pnpm test:contract (define in relevant WP) |
| Build | pnpm build |
| Browser | pnpm test:e2e (Playwright; smoke profile) |
| Local run | pnpm dev |
| Local DB integration | Supabase CLI/workflow setelah Phase 02; verify disposable DB target first |
| Boundary / security | import restriction, secret scanning, permissions and dependency checks |

Consult actual scripts and installed environment. Jika runtime/DB/Playwright/services tidak tersedia, laporkan blocked/not run; jangan mengarang acceptance. Jangan gunakan --no-verify, hapus test atau suppress error demi lulus. CI hanya pada repo yang diotorisasi, no live provider calls/prod secrets. Tidak ada automatic production deploy.

### 2.4 Initial progress content (create during WP-02.01 after verification)

~~~md
# Travel Planner — Progress

- Baseline: PRD v0.2 / technical docs v0.1 / backlog v0.1 / AGENTS v0.1
- Phase 00 / 01: documents drafted; owner review: [pending or evidence reference]
- Implementation: 0/36 WP done (before actual implementation)
- Active WP: WP-02.01 (planned; ready only after approval)
- Repository / branch / checkpoint: [actual verified values or not created]
- Environment: local/mock; live provider: disabled
- Last verified: [actual date/time]
- Next action: confirm repository and begin WP-02.01 AC
- Open blockers: [owner decision / docs / tools]
~~~

Initialize changelog setelah dokumen benar-benar diimpor. Jangan isi owner approved atau WP-02.01 done tanpa evidence. JSON backlog adalah baseline berstatus planned; actual status dicatat di progress.md (atau register turunan dengan approval); revisi baseline memperbarui kedua MD/JSON satu versi. Jangan buat dua status register yang bertentangan.

## 3. Session state machine

~~~mermaid
flowchart TD
  A[Read repository and docs] --> B[Select WP and check prerequisites]
  B --> C{Ready and authorized?}
  C -->|No| D[Record blocker and required decision]
  C -->|Yes| E[Plan and checkpoint existing changes]
  E --> F[Implement scoped increment in mock/test]
  F --> G[Run checks and inspect diff]
  G --> H{AC evidence complete?}
  H -->|No| I[Fix or record blocker / checkpoint]
  I -->|Resume when possible| F
  H -->|Yes| J[Review report and approval]
  J -->|Changes requested| F
  J -->|Approved| K[Commit if authorized and mark done]
  K --> L[Select next eligible WP in later request]
~~~

| Status | Meaning | Allowed transition |
|---|---|---|
| planned | defined, not started | ready/blocked |
| ready | dependencies done, decisions/access/scope/test clear | in_progress/blocked |
| in_progress | scoped implementation active, safe interim checkpoints | review/blocked |
| review | relevant checks run, evidence complete; awaiting reviewer | done/in_progress/blocked |
| blocked | missing dependency, permission, test infrastructure, data, contract or failed gate; reason + resume condition | return to prior workable state when verified resolved |
| done | AC/evidence/review accepted; safe checkpoint | regression creates issue and re-evaluation, preserve history |

Required check gagal = belum done. Review state bukan release. Paid/external/production actions memiliki gate terpisah.

## 4. Session playbook

### Step A — Read / verify

- Cek root repo, branch, git status, diff staged/unstaged/untracked, last progress dan AGENTS terkait; hindari mencetak secret. Pertahankan pre-existing user edits; jika overlapping, minta arahan.
- Baca WP di Markdown + JSON, FR/IA/API/DB/ENG terkait. Periksa prerequisite, phase gates, baseline version dan ADR. Jika docs hilang, minta file tepat; jangan mengarang.
- Periksa tools dan lingkungan/mock tanpa secret values. Bedakan planned dan verified. Jika repo belum ada, tunggu keputusan lokasi/akses.

### Step B — Plan & scope

Sebut ID, objective, scope/non-scope, dependensi, file yang akan diubah, AC, test, gate keputusan. Kerjakan scope aman yang telah diberikan tanpa approval berulang untuk perubahan rutin, tetapi approval khusus tidak bisa diasumsikan. Jika terlalu besar, propose child ID, parent belum done sampai seluruh child lulus. Blocker: jelaskan apa yang diperlukan dan alternatif aman.

### Step C — Implement

Branch usulan feat/wp-02-01-foundation, fix/wp-05-02-day-simulator, docs/wp-01-07-workflow hanya jika branch operation diotorisasi. Ikuti pola repo yang sudah ada. Tidak ada repo = jangan fabricated branch/hash. Small coherent increments; test domain first, integration, UI; fixture/adapters, default mock. Review diff berkala. Tidak melakukan refactor tak terkait, mengganti stack/contract diam-diam, atau memasukkan raw private/provider data.

### Step D — Verify

1. Unit/property tests untuk domain (deterministic, fixture, unknown, lock conflict, return, explicit accounting).
2. Contract checks canonical OpenAPI + DTO semantic, invalid/unauthorized, errors, idempotency. DB tests constraints/RLS/CAS/lease/quota pada disposable local test DB; jangan production.
3. UI E2E: dua flow bila relevan, mobile 360/768/1024+, keyboard, loading/empty/error/offline/cancel/partial, PNG private audit, Google nav fallback. Inspect actual screenshot/layout if needed, not static prototype.
4. lint/typecheck/build, integration/E2E as scripts exist; full phase suite sebelum gate, CI clean clone jika terpasang.
5. Review diff: no unrelated edits, permission escalation, secret or raw personal/provider content, incompatible contract. Record actual outcomes + not-run reasons.

### Step E — Handoff / review

Laporkan hasil nyata, file, cara reproduce, bukti test, limitations, keputusan tanpa petunjuk eksplisit, approval dibutuhkan. Update progress entry review/blocked, evidence paths, next eligible WP. Reviewer menyetujui WP secara spesifik. Stage hanya file scope; jangan git add . jika ada user work. Commit kecil setelah review dan otorisasi; contoh subject feat(engine): WP-05.02 add day simulator. No push otomatis. Report actual commit hash jika ada, otherwise not committed. Failed check tidak disembunyikan.

### Step F — Resume after context switch

Sesi baru baca progress, check checkpoint vs actual git status dan docs. Jika ada perubahan di luar sesi, reconcile terlebih dahulu. WP yang belum done dilanjutkan, bukan dilewati. Simpan artifacts/logs aman di repo bukan mengandalkan history chat. Jika repo berbeda, jangan menyentuhnya tanpa konfirmasi.

## 5. Command prompt templates

### 5.1 Start WP-02.01 (after owner approval)

~~~text
Saya menyetujui baseline Phase 01 untuk mulai Phase 02 dengan scope MVP,
dan mengizinkan repository lokal pada [lokasi/repository yang sudah dipilih].
Lanjutkan WP-02.01 — Foundation & Repository Setup saja.

Baca AGENTS.md, dokumen baseline, Development Backlog, dan cek keadaan repo.
Jika repository belum ada, buat setup lokal hanya pada lokasi tersebut setelah
memastikan tidak menimpa data. Salin dokumen ke lokasi yang ditentukan AGENTS.
Tetapkan versi runtime/stack stabil yang kompatibel; buat reproducible setup,
CI, env example tanpa secret, mock default, dan progress/changelog.
Tunjukkan rencana dan acceptance criteria; implementasikan hanya WP-02.01.
Jalankan verifikasi nyata; catat yang tidak dijalankan serta blocker.
Berhenti pada review, jangan push/deploy/membuat layanan berbayar atau
melakukan migration produksi. Laporkan diff, bukti test dan WP berikutnya.
~~~

Isi lokasi dengan target nyata terotorisasi; persetujuan baseline bukan persetujuan biaya, data rights, host, production migration atau remote deploy.

### 5.2 Continue a work package

~~~text
Lanjutkan [WP-ID] berdasarkan AGENTS.md dan Development Backlog v0.1.
Baca progress.md dan changelog, cek git status, dependensi dan acceptance.
Jika belum ready, jelaskan blocker dan jangan melewati approval gate.
Do only scoped implementation; gunakan mock default; jangan ubah scope atau
kontrak tanpa ADR. Jalankan pemeriksaan, catat test evidence, known issues,
migration/secret/cost impact, perubahan file dan next action.
Berhenti di review, jangan push/deploy atau akses berbayar tanpa izin.
~~~

### 5.3 Resume / review

~~~text
Lanjutkan sesi [WP-ID] dari checkpoint repository terakhir. Periksa diff
dan progress actual, jangan ulang bagian yang sudah terbukti selesai.
Review AC satu per satu, jalankan check yang tertunda jika aman,
dan laporkan blocker. Jangan menandai done sebelum evidence dan review.
~~~

## 6. Review checklist and reproducible evidence

Track exact commands/run IDs, environment class, result/time dan sanitized output/reference. No raw token, coordinates, personal data, provider payload dalam evidence/screenshot. Save evidence kecil di docs/development/evidence/<WP-ID>/ atau CI links berizin. Test assignment Backlog: DB-01–23, API-01–26, ENG-01–30. Tambah UI E2E/a11y, regression Phase 09. Mock result bukan proof real provider.

~~~md
## WP-ID — title
- Status: review / blocked / done (after sign-off)
- Start / last verified: YYYY-MM-DD hh:mm TZ (actual)
- Baseline: PRD v0.2 + related doc versions + backlog v0.1
- Branch / checkpoint / commit: actual or not committed
- Objective, scope and dependencies:
- Changed files:
- Acceptance:
  - [ ] AC-1 text + evidence path
  - [ ] AC-2 text + evidence path
- Verification (exact command | local/test/staging | pass/fail/not-run | evidence):
  - [command actually run]
- DB/API/engine compatibility:
- Privacy/security/data-rights/cost/secret impact:
- Migration / rollback plan:
- Known issues / blockers and unblock conditions:
- Pending decisions / ADR links:
- Reviewer / approval evidence: pending or actual
- Next eligible WP or action:
~~~

Definition of Ready: verified deps done; pertinent decisions/access; exact scope and AC/test; env identified, safe checkpoint; mock default. Definition of Done: actual scoped deliverable, AC lulus with evidence, relevant tests/lint/typecheck/build/CI checked, review approved, no critical/high security/blocking issue, compatibility/data rights audited, no unauthorized actions, records updated. If required check cannot run, blocked/review with explicit limitation, not done. Regression after done creates issue/reopen and preserve history.

| Field in final report | What to report |
|---|---|
| Result | Actual status and deliverable |
| Files | Changed/added/deleted paths |
| Tests | Actual command + pass/fail/not-run reason |
| AC | Fulfilled vs unresolved criteria |
| Limitations | Gaps, risks, decisions made |
| Manual steps | Setup/approval needed |
| Next WP | Only if dependencies + phase gate met |

## 7. Versioning, change request and ADR

API /api/v1, spec 0.1, DB migration ordering and schemaVersion; breaking contract needs reviewed migration/version plan, regenerate types/schemas/tests and revise impacted docs. Additive check compatibility. Versioned migration, backup and recovery; RLS/default-deny before exposure. Never alter production schema automatically. Design prototypes not canonical data.

~~~md
# ADR-NNN — title
Status: proposed / accepted / rejected / superseded
Context / affected WP / source baseline:
Problem and alternatives:
Decision (proposed unless explicitly accepted):
Why, trade-offs, security and cost:
Affected contracts, migrations, docs and tests:
Rollout / rollback / owner approval required:
Reviewer, date and evidence:
~~~

Update docs/development/decisions/ and changelog when approved; preserve old decision. Changed effort or feature becomes new WP/child or revised backlog after review; preserve ID, synchronize MD/JSON. Status only updates progress, not backlog baseline. No silent schema change or overwriting unrelated Library file.

## 8. Environment and approval matrix

| Action | Default | Approval / gate |
|---|---|---|
| Chosen local repo, mock, isolated test | scoped WP | verify scope, folder, preserve edits |
| Branch/commit | controlled local, scoped | repo workflow, review; no implicit remote |
| External repo, remote push, public PR | not automatic | destination/visibility/explicit authorization |
| Cloud project, keys, paid service/live calls | no | WP-07.01 approved rights, budget, SKU/actor/job cap, restricted credentials, tool authorization |
| Staging migration/deploy | isolated only | approved target/access, migration, budget |
| Production migration/deploy | no | WP-10.01 gates + specific explicit release authorization |
| Destructive DB reset/erase | never unknown DB | confirm disposable local target; account erase via verified user workflow; prod change separate scope |
| New dataset/asset/share | no uncontrolled public | rights, sanitized projection and explicit user share/revoke |
| Change product scope/contract | freeze baseline | reviewed ADR/version |

Env names only (actual SDK validated at WP-02): NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY server-only, GOOGLE_MAPS_SERVER_CREDENTIAL server-only, NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY API/domain-restricted, ROUTE_PROVIDER=mock, APP_BASE_URL, GENERATION_MAX_PAIRS and quota config. Separate local/CI, preview/staging and production DB/projects/keys. Never prompt/log/commit credentials. Mock safe default; deny live if ledger unavailable. 64 matrix elements technical proposal not spend permission; approved lower cap, transient retry ≤1 within deadline. No raw Google output/derived durable content without rights. Offline allowed shell + draft only, never private/API cache.

## 9. Phase gates & release process

| Phase | WP | Evidence before promoting |
|---|---|---|
| 02 Foundation | 02.01–02.05 | reproducible setup/CI; migration/test DB/RLS default-deny, auth/guest, OpenAPI lint and contracts |
| 03 Discovery | 03.01–03.03 | approved pilot and data/asset rights, publication validation, search/filter/detail |
| 04 Build My Trip | 04.01–04.03 | valid manual draft/shortlist, method switch, setup/local recovery |
| 05 Engine | 05.01–05.06 | pure deterministic solver, fixture, explicit accounted, safe constraints, durable queue/cancel/poll |
| 06 Plan for Me | 06.01–06.02 | known catalog recommendations/reasons and both flows shared engine |
| 07 Google Maps | 07.01–07.05 | signed rights/cost gate, restricted creds, quota/worker/repair, map/route/nav consistency and fallback |
| 08 Management & Visual | 08.01–08.05 | review/accept/CAS, cloud ownership/import/delete, PNG/share/revoke |
| 09 PWA & QA | 09.01–09.04 | install support, offline draft, P0/19 IA/24 API/79 tests, E2E/a11y/security, performance/restore |
| 10 Deployment & Validation | 10.01–10.03 | stage runbook, isolated targets, rollback, approved beta, evidence and go/iterate/pause |

Mock-only development of later provider-dependent modules can proceed only within approved scope and explicitly blocked live gate; no Phase 07 exit/production ready claim. Release checklist: all P0 passed, no unresolved critical/high issue, rights/license approved, cost caps and kill switch exercised, safe logs, backup restore/RPO/RTO tested, compatible migration, fixture guard, data controls, staging reviewed. Production separate approved action. Stop on privacy/security/budget/integrity failures. Rollback compatible prior app release; DB forward migration or reviewed restore as appropriate, not blind destructive reset. Record incident/actions under authorized operator.

Pilot goals: activation ≥40%, median time to value ≤5 min, technical success ≥95% segmented Ready/Partial/Failed, integrity 100% accepted, save/share ≥30%, satisfaction ≥4/5, auto recommendation acceptance baseline, p95 search ≤3s/generation ≤30s incl queue. Hypotheses, not SLA or measured results. 5–8 consented usability tasks then limited beta after gates; sample/measurement caveats and privacy-minimized aggregate feedback. No public launch or new business model automatically.

## 10. Initial handoff & limitations

- Phase 00/01 design artifacts drafted (7 technical WP now documented); owner review pending unless actual sign-off recorded. No repo/CI initialized.
- 14 source artifacts mapped in §2 plus backlog MD/JSON. AGENTS and Workflow aligned, not substitute API/DB/engine docs; 79 cases planned, no runtime tests run in WP-01.07.
- Open decisions: name/brand, pilot/source rights, auth/retention, runtime/host, budget/quotas, engine defaults/partial/lock contract, worker, pilot measurements and review responsibilities.
- Next Phase 02 — WP-02.01 after baseline review and repo location approval. Install AGENTS root and docs within authorized repo as part of WP-02.01; update progress after actual work.

**Definition of Done WP-01.07 (design):** agent repo rules, baseline/architecture/contract/engine/product guardrails, scoped workflow, Git/CI/environment/approval rules, tests and done gates, templates and phase handoff. Draft complete for review. No app implementation, migration, provider activation, deployment or runtime tests claimed.
