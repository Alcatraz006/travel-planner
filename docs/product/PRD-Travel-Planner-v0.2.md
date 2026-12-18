# Product Requirements Document (PRD)
## Smart Travel Planner
**Versi:** 0.2 | **Status:** Baseline keputusan produk; detail implementasi masih draft | **Tanggal:** 18 Desember 2026  
**Nama produk:** Belum ditentukan | **Platform:** Website responsif dan PWA

### Riwayat revisi
| Versi | Perubahan |
|---|---|
| 0.1 | Draft awal discovery-first dan itinerary otomatis dari daftar pilihan. |
| 0.2 | Mengintegrasikan keputusan product owner: pasar Indonesia, web responsif/PWA, dua metode itinerary, ilustrasi template, Google Maps dahulu, dan gratis selama validasi. |

### Keputusan produk yang disepakati
| Aspek | Keputusan |
|---|---|
| Nama produk | Belum ditentukan; Smart Travel Planner hanya working title |
| Target pasar | Indonesia terlebih dahulu |
| Platform | Website responsif dan PWA |
| Metode itinerary | Pilih sendiri destinasi atau biarkan sistem merekomendasikan destinasi; keduanya menghasilkan jadwal otomatis |
| Ilustrasi | Template visual otomatis, bukan gambar generatif AI |
| Navigasi | Google Maps terlebih dahulu |
| Model bisnis | Gratis untuk validasi pasar; tidak ada paywall atau pembayaran di MVP |

## 1. Product overview
Smart Travel Planner membantu wisatawan mandiri menemukan destinasi di suatu daerah dan membuat itinerary harian secara otomatis melalui dua metode: pengguna memilih dan menyimpan destinasi sendiri (Build My Trip), atau sistem merekomendasikan destinasi berdasarkan preferensi pengguna (Plan for Me). Keduanya memakai itinerary engine yang sama dan menghasilkan draf yang dapat ditinjau serta diedit. Itinerary mempertimbangkan rute, durasi perjalanan, waktu kunjungan, jam operasional yang tersedia, serta preferensi pengguna. Hasil disajikan sebagai timeline, peta interaktif, dan visual perjalanan yang dapat dibagikan.

**Value proposition:** Discover your destinations. Plan your journey effortlessly.

Pada Build My Trip, pengguna menentukan tempat dan sistem menyusun jadwal. Pada Plan for Me, sistem memilih kandidat tempat dan menyusun jadwal berdasarkan preferensi. Pengguna tetap mengendalikan hasil akhir.

**Prinsip:** discovery-first, otomatis tetapi dapat diedit, realistis, visual-first, dan berorientasi pada pengguna.

## 2. Problem statement
- Inspirasi perjalanan tersebar pada media sosial, artikel, dan peta.
- Wisatawan harus memindahkan daftar tempat antaraplikasi serta menyusun urutan dan jadwal secara manual.
- Jadwal yang tidak memperhitungkan durasi, lokasi, atau jam operasional dapat tidak realistis.
- Itinerary berupa catatan biasa sulit dibaca dan dibagikan.

**Hipotesis:** sebagian pengguna lebih menyukai eksplorasi visual dan memilih destinasi sendiri, sementara pengguna yang belum punya referensi lebih menyukai rekomendasi otomatis. Uji kedua metode dengan beban input minimal; hipotesis bukan fakta pasar.

## 3. Objectives & non-goals
### Tujuan MVP
1. Mengubah destinasi pilihan atau rekomendasi sistem menjadi rencana perjalanan yang dapat digunakan dengan langkah minimal.
2. Mengurangi waktu dan usaha menyusun urutan kunjungan.
3. Menyediakan rute dan penjelasan jadwal yang transparan.
4. Menyajikan hasil menarik, bisa diubah, dan bisa dibagikan.
5. Memvalidasi kebutuhan pengguna pertama sebelum memperluas fitur.

### Di luar MVP
Pemesanan tiket, hotel atau penerbangan; pembayaran; marketplace; aplikasi native; kolaborasi secara langsung; impor media sosial otomatis; optimasi ulang berbasis lokasi real-time; navigasi turn-by-turn internal; anggaran otomatis komprehensif; gambar generatif AI dan fitur berbayar. Apple Maps menjadi opsi fase berikutnya; navigasi Google Maps adalah keputusan MVP.

## 4. Target users
| Segmen | Kebutuhan |
|---|---|
| Wisatawan mandiri (utama) | Menyusun rencana liburan dengan cepat dan tetap memilih sendiri destinasi. |
| Pasangan / kelompok kecil | Membagikan jadwal agar semua anggota mengetahui rencana. |
| Wisatawan lokal | Menemukan aktivitas serta destinasi yang belum dikenal, termasuk lewat rekomendasi otomatis. |

**Jobs to be done:** Ketika ingin berlibur, saya ingin memilih sendiri tempat yang menarik atau mendapatkan saran tempat sesuai minat, lalu menerima jadwal realistis tanpa menyusun urutan satu per satu.

## 5. Scope & assumptions
- Target pasar awal: Indonesia. Bali diusulkan sebagai pilot operasional; daftar wilayah peluncuran belum dikunci dan ditentukan setelah audit data serta kesiapan layanan.
- Bahasa Indonesia, mobile-first, mata uang IDR; waktu mengikuti zona waktu tujuan.
- Eksplorasi dan pembuatan draf tanpa login; login untuk penyimpanan lintas perangkat (usulan).
- Dua metode tersedia sejak MVP: Build My Trip (pilihan pengguna) dan Plan for Me (rekomendasi otomatis). Pada metode manual, daftar pilihan dipertahankan; pada otomatis, hasil rekomendasi merupakan draf untuk ditinjau. Tempat yang dikunci pengguna tidak boleh diganti tanpa persetujuan.
- Semua fitur P0 dapat digunakan gratis selama validasi. Tidak ada langganan, pembelian dalam aplikasi, atau fitur terkunci berbayar. Batas penggunaan untuk mengendalikan biaya harus transparan, bukan paywall.
- Dukungan awal perjalanan 1–7 hari, maksimal 20 pilihan per perjalanan (batas MVP usulan, untuk validasi).
- Moda awal: mobil; titik mulai/akhir harian dari area penginapan atau lokasi yang ditentukan pengguna. Moda lain bergantung cakupan layanan.
- Ilustrasi MVP berupa kartu/poster dari template orisinal yang diisi data itinerary, bukan peta jalan hasil perkiraan AI.

## 6. User journey
### 6.1 Jalur A — Build My Trip
1. Home → cari dan pilih daerah → pilih Build My Trip.
2. Explore → lihat kartu destinasi, filter, detail, simpan ke My Selection.
3. Trip Setup → durasi/tanggal, titik keberangkatan, transportasi, pace.
4. Generate → susun pilihan pengguna menjadi jadwal dan rute.

### 6.2 Jalur B — Plan for Me
1. Home → cari dan pilih daerah → pilih Plan for Me.
2. Trip Setup → durasi/tanggal, titik keberangkatan, transportasi, pace; pilih minat (contoh: budaya, alam, pantai, kuliner) atau gunakan preferensi umum yang diperlihatkan. Pengguna boleh memasukkan tempat wajib.
3. Recommend & Generate → sistem memilih kandidat tempat yang relevan dari data yang tersedia, kemudian menyusun itinerary otomatis.
4. Review → lihat alasan rekomendasi, ubah/hapus tempat yang tidak diinginkan, atau kunci tempat untuk regenerasi. Jika kandidat kurang, tampilkan keterbatasan dan alternatif; jangan menciptakan destinasi fiktif.

### 6.3 Hasil bersama
- Result → overview, timeline per hari, peta, insight, template visual.
- Edit → pindah/hapus/tambah tempat, kunci jadwal, hitung ulang dengan persetujuan. Pengguna jalur manual dapat meminta saran tambahan; pengguna jalur otomatis dapat mengambil alih pilihan secara manual.
- Save / Share / Navigate → simpan perjalanan, bagikan tautan read-only, ekspor PNG, buka Google Maps. Tidak ada langkah pembayaran.

**Alternatif:** jika jadwal tidak layak, tampilkan penyebab dan pilihan penyesuaian. Jangan menghapus destinasi diam-diam. Jika data rute tidak tersedia, pengguna masih bisa melihat daftar pilihan dan mencoba lagi.

## 7. Functional requirements
P0 = wajib sebelum peluncuran MVP. P1 = peningkatan setelah core stabil, dapat ditarik ke MVP sesuai kapasitas. P2 = versi lanjutan.

| ID | Prioritas | Requirement | Acceptance criteria |
|---|---|---|---|
| FR-01 | P0 | Pencarian wilayah | Pengguna dapat memilih hasil pencarian yang membedakan wilayah bernama sama; empty/error state jelas. |
| FR-02 | P0 | Discovery destinasi | Kartu menampilkan nama, kategori, foto jika tersedia dan sumber yang sesuai. Filter kategori bekerja; tidak ada hasil ditangani. |
| FR-03 | P0 | Detail destinasi | Detail memuat lokasi, informasi kunjungan dan jam operasional jika tersedia. Data yang tidak diketahui tidak ditampilkan sebagai fakta. |
| FR-04 | P0 | Simpan destinasi | Satu klik menambah/menghapus tempat. Duplikasi dicegah dengan ID tempat; pilihan bertahan selama draf. |
| FR-05 | P0 | Trip setup | Durasi 1–7 hari, tanggal opsional, lokasi awal/akhir, moda dan pace dapat ditentukan. Minat dan tempat wajib opsional tersedia untuk Plan for Me. Validasi input sebelum generate. |
| FR-06 | P0 | Auto itinerary (dua metode) | Kedua jalur menghasilkan jadwal dan rute dengan format sama. Semua pilihan eksplisit pengguna dijadwalkan atau dicatat sebagai belum terjadwal beserta alasan. Tidak ada jadwal bentrok. |
| FR-07 | P0 | Smart route | Urutan dan pengelompokan mempertimbangkan waktu perjalanan, jam kunjungan dan lokasi awal/akhir; hasil mencantumkan ETA sebagai estimasi. |
| FR-08 | P0 | Timeline & map | Setiap hari menampilkan urutan, jam, durasi, dan rute yang konsisten. Waktu tempuh dipisahkan dari durasi aktivitas. |
| FR-09 | P0 | Edit itinerary | Pengguna dapat mengubah urutan, durasi atau hari aktivitas; sistem memvalidasi ulang dan memberi peringatan jika terjadi konflik. |
| FR-10 | P0 | Navigasi eksternal | Tombol membuka titik/segmen tujuan yang benar di Google Maps; jika banyak pemberhentian tidak didukung, berikan navigasi per tujuan. |
| FR-11 | P0 | Template visual itinerary | Sistem mengisi template orisinal secara otomatis dari itinerary (judul, hari, destinasi, jadwal/ringkasan dan ilustrasi/aset berizin). Hasil diperbarui saat jadwal berubah; tanpa AI image generation. Teks panjang tidak terpotong dan hari fleksibel ditandai. |
| FR-12 | P0 | Download & share | Poster dapat diunduh sebagai PNG; tautan read-only memuat itinerary terpilih, tidak memperlihatkan data privat secara default, serta dapat dicabut. |
| FR-13 | P0 | Penyimpanan draf & perjalanan | Draf dapat dipulihkan pada perangkat; akun dapat menyimpan, membuka, dan menghapus perjalanan sendiri. |
| FR-14 | P0 | Smart trip analysis | Tampilkan alasan pengelompokan, konflik, data belum tersedia dan hari kosong; saran bukan keputusan otomatis tanpa persetujuan. |
| FR-15 | P1 | Apple Maps | Buka tujuan atau segmen sesuai kemampuan perangkat dan platform yang didukung. |
| FR-16 | P1 | Ekspor PDF | File PDF memuat agenda yang sama dengan versi aktif saat ekspor. |
| FR-17 | P1 | Budget planner | Estimasi berdasarkan sumber atau input pengguna; biaya yang belum diketahui ditandai. |
| FR-18 | P2 | Replanning, social import, collaboration | Dirinci setelah validasi MVP dan evaluasi biaya/izin data; AI artwork bukan bagian dari scope yang disetujui. |
| FR-19 | P0 | Pemilihan metode | Pengguna dapat memilih Build My Trip atau Plan for Me setelah memilih daerah; kedua jalur dapat diselesaikan tanpa memilih metode lain. Draft pilihan dipertahankan ketika beralih metode. |
| FR-20 | P0 | Automatic destination recommendation | Berdasarkan wilayah, minat, durasi, pace, dan data tempat, sistem memilih kandidat yang tersedia, menjelaskan rekomendasi, menghormati tempat wajib, dan memungkinkan pengeditan atau regenerasi. Tidak ada tempat rekaan; keterbatasan data ditampilkan. |
| FR-21 | P0 | PWA & akses gratis | Core flow dapat digunakan pada web responsif tanpa biaya. Pada perangkat/browser pendukung, aplikasi mempunyai manifest dan dapat dipasang; draf lokal dapat dipulihkan. Saat offline, fitur yang memerlukan internet diberi status yang jelas, tanpa menjanjikan rute offline. |

## 8. Itinerary engine — business rules
### Input
- Wilayah tujuan; mode Build My Trip atau Plan for Me; daftar tempat dengan ID unik (wajib pada mode manual, opsional pada mode otomatis); durasi atau tanggal; titik awal/akhir; transportasi; pace; minat dan tempat wajib opsional.
- Jam operasional dan slot acara jika tersedia; durasi kunjungan estimasi atau input pengguna; prioritas dan waktu terkunci.

### Proses
0. Siapkan daftar kandidat: mode manual memakai seluruh pilihan pengguna; mode otomatis mencari kandidat dalam wilayah yang didukung, menyaring sesuai preferensi dan kualitas data, lalu memilih sesuai kapasitas waktu perjalanan. Sertakan tempat wajib yang dipilih pengguna. Rekomendasi otomatis boleh dikurangi demi kelayakan sebelum hasil ditampilkan, tetapi pilihan eksplisit pengguna tidak boleh hilang tanpa laporan.
1. Validasi data dan identifikasi aktivitas yang berbagi lokasi atau venue.
2. Ambil waktu tempuh antartempat sesuai moda yang didukung.
3. Kelompokkan tempat berdasarkan kedekatan dan kapasitas waktu harian.
4. Optimalkan urutan dengan mempertimbangkan perjalanan, jam buka, janji/slot tetap, waktu kunjungan, waktu makan dan jeda. Prioritaskan jadwal layak, baru efisiensi rute.
5. Validasi benturan dan waktu keberangkatan/kepulangan.
6. Hasilkan itinerary, alasan penyusunan, rute dan daftar pilihan yang belum dapat dimasukkan.
7. Jika tidak layak, tawarkan tambah hari, ubah preferensi, atau kurangi pilihan; tunggu keputusan pengguna.

### Aturan tambahan
- Satu tempat unik dijadwalkan satu kali secara default; beberapa aktivitas di lokasi sama boleh terjadi pada satu kunjungan.
- Jadwal yang terkunci tidak dipindahkan tanpa persetujuan.
- Jika tanggal belum dipilih, hasil berupa Hari 1, Hari 2, dst., dan jam operasional spesifik tanggal belum terkonfirmasi.
- Jika hari kosong, tampilkan waktu bebas. Mode manual hanya menambah rekomendasi setelah dipilih pengguna; mode otomatis boleh memasukkan kandidat sebagai draf selama memenuhi preferensi dan kapasitas jadwal. Setelah pengguna menetapkan atau mengunci rencana, penambahan dan pemindahan yang berdampak harus dapat ditinjau dan disetujui.
- Jangan mengklaim rute optimal global jika algoritma hanya heuristik; gunakan “rute yang disarankan”.
- Waktu tempuh, biaya, serta ketersediaan adalah perkiraan kecuali terkonfirmasi. AI dapat membantu deskripsi dan saran, tetapi tidak mengarang fakta operasional.

## 9. Initial information architecture
| Screen | Isi utama |
|---|---|
| Home | Pencarian daerah, destinasi populer yang didukung |
| Planning method | Build My Trip atau Plan for Me, penjelasan singkat keduanya |
| Explore | Kartu tempat, pencarian/filter, indikator tersimpan |
| Detail | Foto, informasi tempat, simpan |
| Saved places | Daftar pilihan perjalanan aktif |
| Trip setup | Durasi, tanggal, lokasi awal/akhir, transportasi, pace, minat dan tempat wajib pada mode otomatis |
| Recommendation review | Daftar kandidat yang dijadwalkan, alasan, pengeditan, penguncian dan regenerasi |
| Generating | Status proses, cancel/retry |
| Itinerary overview | Ringkasan, semua hari, analisis, edit |
| Day detail | Timeline, jadwal, rute, navigasi, konflik |
| Visual itinerary | Poster, download, share |
| My trips / account | Draf, perjalanan tersimpan, pengaturan privasi |

## 10. Example scenario — Bali
Input: durasi 3 hari, Tanah Lot, Pura Uluwatu, Tari Kecak Uluwatu; asumsi penginapan Kuta, mobil, pace santai.
- Hari 1: Tanah Lot sore; kembali ke penginapan.
- Hari 2: Pura Uluwatu sore; Tari Kecak pada slot pertunjukan yang dipilih/dikonfirmasi; kembali ke penginapan.
- Hari 3: waktu bebas atau keberangkatan; rekomendasi tambahan hanya jika pengguna menyetujui.
- Insight: Pura Uluwatu dan Tari Kecak berbagi kawasan sehingga digabungkan; seluruh pilihan masuk dalam dua hari.

### Skenario B — Plan for Me
Input: Bali, 3 hari, minat budaya dan sunset, pace santai, titik awal Kuta, mobil. Pengguna belum memilih tempat.
- Sistem mencari kandidat terverifikasi sesuai wilayah dan minat, memperhitungkan kapasitas hari, lalu menyusun jadwal.
- Tanah Lot, Pura Uluwatu dan Tari Kecak dapat muncul sebagai contoh kandidat; tidak dijamin selalu sama karena preferensi, tanggal, cakupan dan data dapat berubah.
- Pengguna meninjau rekomendasi, mengganti atau mengunci tempat, kemudian menyimpan hasil atau meminta regenerasi.

Skenario merupakan test case, bukan reservasi atau konfirmasi jadwal pertunjukan.

## 11. Non-functional requirements
| Area | Target usulan / release condition |
|---|---|
| Performance | P95 pencarian ≤3 detik dan generation ≤30 detik pada skenario pilot 1–20 lokasi dengan jaringan stabil; jika lambat, tampilkan status/retry. Target divalidasi dengan pengujian. |
| Reliability | Tidak kehilangan pilihan saat generate gagal; retry aman dari duplikasi. |
| Accessibility | WCAG 2.2 AA sebagai sasaran desain; semua aksi utama bisa digunakan dengan keyboard, memiliki label dan kontras. |
| Responsive / PWA | Mendukung mobile 360 px ke atas dan desktop; tampilan peta responsif, installability pada platform pendukung, pemulihan draf lokal; operasi yang bergantung pada API memerlukan koneksi. |
| Privacy | Perjalanan privat default; bagikan hanya dengan tindakan pengguna, tautan dapat dicabut; hapus data perjalanan dan akun. Lokasi presisi opsional. |
| Security | Otorisasi pada setiap operasi perjalanan; kredensial API dirahasiakan atau dibatasi; validasi input dan rate limit. |
| Data quality | tampilkan status data tak diketahui, estimasi, serta waktu pembaruan bila tersedia; jangan menggambarkan ilustrasi sebagai peta navigasi. |
| API cost | Ukur biaya per itinerary, quota dan error; batasi jumlah destinasi dan panggilan sesuai anggaran. |

## 12. Integrations & data
- Kandidat: Places API untuk pencarian/detail, Routes API untuk jarak/waktu, Maps URLs untuk navigasi. Pilihan final bergantung biaya, cakupan, serta ketentuan layanan; verifikasi sebelum implementasi.
- Entitas inti: User, Trip, Region, PlaceReference, SavedPlace, PlanningMode, TripPreferences, RecommendationCandidate, ItineraryDay, ItineraryItem, RouteLeg, ShareLink, VisualExport.
- Simpan preferensi, jadwal, dan referensi yang diizinkan; jangan menyimpan/mengekspor konten penyedia peta atau foto di luar izin. Gunakan aset ilustrasi milik sendiri/berlisensi dan atribusi sesuai syarat.
- Kandidat stack: Next.js, PostgreSQL/Supabase, backend itinerary engine, penyedia peta; bukan keputusan yang dikunci PRD.

## 13. Success metrics & validation plan
Semua angka adalah target hipotesis pilot, belum baseline atau proyeksi terukur.
| Metric | Definisi | Target awal |
|---|---|---|
| Activation | pengguna yang memilih daerah lalu berhasil generate / pengguna yang memulai pencarian daerah | ≥40% |
| Time to value | median waktu dari pilih daerah ke hasil itinerary pertama | ≤5 menit |
| Technical success | generate valid selesai / permintaan generate valid | ≥95% |
| Schedule integrity | itinerary tanpa benturan atau pilihan hilang tanpa laporan / itinerary berhasil | 100% |
| Save/share adoption | pengguna yang menyimpan atau membagikan / pengguna yang berhasil generate | ≥30% |
| Satisfaction | skor setelah tugas pembuatan itinerary | ≥4/5 |
| Recommendation acceptance | kandidat sistem yang dipertahankan pengguna / kandidat yang dijadwalkan sistem pada rencana yang disimpan | Ukur baseline pilot |
| Cost per generated itinerary | total biaya API yang teratribusi / jumlah itinerary berhasil | Ambang berdasarkan anggaran yang disetujui |

Segmentasikan activation, time to value, technical success dan satisfaction berdasarkan metode; bandingkan kedua metode tanpa mencampur denominasi. Karena MVP gratis, fokus validasi pada penggunaan, manfaat, minat kembali dan kelayakan biaya, bukan konversi berbayar.

Uji prototipe dengan 5–8 calon pengguna wisata mandiri yang mencakup kedua metode, lalu pilot beta kecil. Bandingkan waktu dan kemudahan menyusun itinerary dengan cara yang saat ini mereka gunakan. Catat keputusan edit, alasan kegagalan dan biaya/rencana. Target diperbarui berdasarkan data.

## 14. Roadmap & release gates
- **Discovery:** wawancara pengguna, validasi positioning, audit data wilayah pilot serta biaya/izin API.
- **Prototype:** user flow, wireframe, uji tugas dari cari hingga generate; perbaiki hambatan.
- **Core MVP:** pencarian, shortlist, pemilihan metode, recommendation engine, setup, optimizer bersama, timeline, map, edit, persist.
- **Launch readiness:** template poster PNG, share, navigasi Google Maps, PWA, QA kedua jalur, observability, privacy/security, validasi data dan biaya selama penggunaan gratis.
- **Post-MVP:** Apple Maps, PDF, budget, replanning, social import; prioritas mengikuti feedback. Monetisasi dan AI artwork tidak masuk komitmen saat ini; hanya dipertimbangkan setelah validasi dan persetujuan baru.

**Release gates:** FR P0 lulus acceptance test; skenario normal dan edge case lulus; akses data dan share aman; izin aset/data serta anggaran API ditinjau; pilot usability dievaluasi. Jadwal dan kapasitas tim belum ditetapkan.

## 15. Risks & mitigations
| Risiko | Mitigasi |
|---|---|
| Data destinasi/rute tidak lengkap | pilot wilayah terbatas; fallback dan penanda data tidak tersedia |
| Jadwal terlihat meyakinkan tetapi tidak layak | rule-based validation, time buffers, pemisahan data aktual dari estimasi |
| Biaya layanan selama MVP gratis | batas permintaan dan destinasi yang transparan, pengukuran biaya, optimasi request sesuai izin, quota monitoring |
| Rekomendasi otomatis kurang relevan | gunakan data destinasi terverifikasi, alasan rekomendasi, minat pengguna, review dan pengeditan; evaluasi kedua mode secara terpisah |
| Ilustrasi menyesatkan atau melanggar izin | aset orisinal/berlisensi, template dari data yang diizinkan, label non-navigasi |
| Produk mirip kompetitor | fokus discovery-to-itinerary, kecepatan, kendali pengguna, visual sharing; validasi melalui tes |
| Kebocoran lokasi/itinerary | private default, kontrol visibilitas, share token dapat dicabut |

## 16. Open decisions (perlu persetujuan product owner)
1. Nama produk dan identitas merek tetap belum ditentukan sesuai keputusan product owner.
2. Wilayah pilot dan daftar wilayah Indonesia yang siap diluncurkan (Bali sebagai usulan awal).
3. Fokus pengguna wisatawan domestik, asing, atau keduanya serta rencana bahasa tambahan.
4. Model akses: guest-first dengan login untuk simpan lintas perangkat (usulan) atau login sejak awal.
5. Pilihan gaya template, jumlah desain awal dan aset berlisensi.
6. Batas durasi/jumlah destinasi dan rate limit untuk menjaga biaya layanan gratis; anggaran API, tim, dan timeline.
7. Teknologi penyedia pencarian/detail/rute serta algoritma rekomendasi dan optimasi, setelah evaluasi data dan biaya.
8. Kriteria evaluasi pilot dan titik keputusan pascavalidasi; model monetisasi lanjutan belum diputuskan dan tidak diperlukan untuk MVP gratis.

**Next step:** susun user flow & information architecture terperinci untuk kedua metode → wireframe/prototype → uji pengguna → backlog teknis dan QA test cases. Keputusan produk yang telah disepakati menjadi baseline; asumsi yang belum dikonfirmasi tetap dapat direvisi.
