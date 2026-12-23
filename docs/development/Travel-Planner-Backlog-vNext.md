# Travel Planner — Backlog vNext (proposal v0.2)
23 December 2026 WIB · companion: [JSON](Travel-Planner-Backlog-vNext.json)

Owner decision: **ITERATE**, not launch. This is a proposed follow-up, not a replacement of approved v0.1 roadmap. No item is authorized by the decision alone. No effort/calendar commitment; reassess after scoping and approval. P0 means release blocker/readiness priority, P1 means investigation, P2 deferred (not a change to PRD feature priorities). Offline candidates first; dependency order, not automatic execution. No paid services, billing, live API, deployment, beta users, monetization or new features authorized.

| ID | Prioritas | Pekerjaan | Status | Dependensi |
|---|---|---|---|---|
| VN-01 | P0 | Audit artefak fixture dan strategi pemisahan build | proposal_offline | — |
| VN-02 | P0 | Manual accessibility dan browser/device matrix | proposal_offline | — |
| VN-03 | P0 | Dependency advisory dan tinjauan keamanan | proposal_offline | — |
| VN-04 | P0 | Katalog Bali dan hak publikasi | proposal_offline | — |
| VN-05 | P1 | Kejelasan status retry, rekomendasi dan discovery | proposal_offline | — |
| VN-06 | P0 | Keputusan hak routing dan batas biaya nol | blocked_separate_approval | VN-04 |
| VN-07 | P0 | Identity, retention, privacy dan operasi penghapusan aktual | blocked_separate_approval | VN-03 |
| VN-08 | P0 | Readiness infrastruktur dan release nyata | blocked_separate_approval | VN-01, VN-03, VN-04, VN-06, VN-07 |
| VN-09 | P0 | Prototype usability dengan partisipan nyata | blocked_separate_approval | VN-02, VN-03, VN-04 |
| VN-10 | P0 | Closed beta terbatas dan keputusan production | blocked_separate_approval | VN-02, VN-08, VN-09 |
| VN-11 | P2 | Post-MVP FR-15–18 dan monetisasi | deferred_not_approved | VN-10 |

## Acceptance and approval requirements

### VN-01 — Audit artefak fixture dan strategi pemisahan build
- Evidence: [evidence/WP-10.01/release-runbook.md](evidence/WP-10.01/release-runbook.md).
- Acceptance: Inventaris fixture code, demo routes/assets, server/client bundles; uji exclusion dan fail-closed pada build lokal, bukan deployment; dokumentasi perubahan kontrak jika perlu.
- Approval: Persetujuan WP baru sebelum perubahan apa pun.

### VN-02 — Manual accessibility dan browser/device matrix
- Evidence: [evidence/WP-09.02/traceability.md](evidence/WP-09.02/traceability.md).
- Acceptance: Uji keyboard fisik dan assistive technology pada kedua mode dan layar penting; Chromium/non-Chromium/perangkat yang tersedia; catat gap perangkat dan temuan, jangan klaim WCAG jika tidak lengkap.
- Approval: WP baru; perangkat/audit lingkungan yang tersedia, tanpa peserta beta.

### VN-03 — Dependency advisory dan tinjauan keamanan
- Evidence: [evidence/WP-09.03/verification.md](evidence/WP-09.03/verification.md).
- Acceptance: Inventaris dependency terkunci; review advisory dari sumber tepercaya yang tersedia setelah izin penggunaan yang diperlukan; catat severity, reachability, keputusan remediation dan regresi, jangan klaim bersih jika database advisory tidak tersedia.
- Approval: WP baru; akses sumber advisory terpisah jika diperlukan; tidak mengaktifkan produk berbayar.

### VN-04 — Katalog Bali dan hak publikasi
- Evidence: [evidence/WP-03.01/verification.md](evidence/WP-03.01/verification.md).
- Acceptance: Audit field provenance, atribut, gambar, penggunaan share/export, missing fields dan kriteria kelengkapan; susun keputusan izin; tidak publish katalog tanpa approval.
- Approval: WP baru; izin sumber/publikasi terpisah.

### VN-05 — Kejelasan status retry, rekomendasi dan discovery
- Evidence: [evidence/WP-10.02/verification.md](evidence/WP-10.02/verification.md).
- Acceptance: Susun skenario inspeksi lokal untuk status retry, perbedaan kandidat, abandonment dan consent share; verifikasi task/edge dengan fixture; perubahan UI hanya bila temuan nyata terkonfirmasi. Tidak menganggap data fiktif sebagai defect.
- Approval: WP baru; tidak merekrut peserta.

### VN-06 — Keputusan hak routing dan batas biaya nol
- Evidence: [evidence/WP-07.01/verification.md](evidence/WP-07.01/verification.md).
- Acceptance: Tinjau kontrak berlaku, derived data/export, atribusi, alternatif tanpa billing dan hard quota; jika tidak ada opsi diizinkan, tetap mock dan NO-GO.
- Approval: Izin dan kebijakan biaya terpisah; live API/billing dilarang saat ini.

### VN-07 — Identity, retention, privacy dan operasi penghapusan aktual
- Evidence: [evidence/WP-08.03/verification.md](evidence/WP-08.03/verification.md).
- Acceptance: Verifikasi real auth/OTP, identity isolation, retention, backup/delete/revoke dengan kebijakan owner; tidak ada data pribadi aktual sampai approval.
- Approval: Kebijakan privasi, layanan, credential dan pengujian terpisah.

### VN-08 — Readiness infrastruktur dan release nyata
- Evidence: [evidence/WP-10.01/release-runbook.md](evidence/WP-10.01/release-runbook.md).
- Acceptance: Setelah approval: isolasi staging/DB/key, HTTPS, worker, rate/cost guard, security smoke, restore/rollback/reapply dan monitoring; host/worker compatibility dan anggaran diverifikasi. Jika biaya/billing diperlukan, jangan lanjut dalam kebijakan saat ini.
- Approval: Persetujuan provisioning, migrasi dan deployment terpisah, tidak diberikan.

### VN-09 — Prototype usability dengan partisipan nyata
- Evidence: [evidence/WP-10.02/pilot-protocol.md](evidence/WP-10.02/pilot-protocol.md).
- Acceptance: 5–8 peserta dewasa yang berizin, lingkungan aman, consent/retention, dua mode dan evaluasi sesungguhnya; laporkan denominator dan ketidakpastian.
- Approval: Rekrutmen, consent, pengumpulan data dan environment perlu izin terpisah; peserta nyata dilarang saat ini.

### VN-10 — Closed beta terbatas dan keputusan production
- Evidence: [evidence/WP-10.02/pilot-protocol.md](evidence/WP-10.02/pilot-protocol.md).
- Acceptance: Persetujuan invite/cap, validasi KPI real, stop rules, biaya, triage dan owner GO/ITERATE/PAUSE; production tetap NO-GO hingga approval release terpisah.
- Approval: Beta nyata dan deployment tidak diizinkan; approval tersendiri.

### VN-11 — Post-MVP FR-15–18 dan monetisasi
- Evidence: [../product/PRD-Travel-Planner-v0.2.md](../product/PRD-Travel-Planner-v0.2.md).
- Acceptance: Evaluasi kebutuhan setelah bukti nyata; Apple Maps, PDF, budget planner, replanning, social import, collaboration, monetisasi tetap deferred; bukan izin implementasi.
- Approval: Keputusan produk baru, perubahan scope dan anggaran terpisah.

**First candidate recommended: VN-01** (offline inventory and fixture exclusion test planning). It starts only after WP-10.03 acceptance and specific authorization. Actual release gate remains blocked even if all offline candidates pass. Revisit backlog after actual evidence, not fictional scores.
