# Information Architecture & User Flow
## Smart Travel Planner
**Versi:** 0.1 | **Status:** Draft desain untuk review | **Tanggal:** 18 Desember 2026  
**Baseline:** PRD Travel Planner v0.2 (21 functional requirements)  
**Platform:** Responsive website / PWA | **Pasar:** Indonesia | **Bahasa awal:** Indonesia

## 1. Prinsip struktur informasi
- Pengguna dapat memulai dari wilayah tanpa login, lalu memilih metode: Pilih sendiri (Build My Trip) atau Buatkan untuk saya (Plan for Me).
- Discovery visual menjadi titik masuk utama, tetapi pengguna yang belum mengetahui destinasi bisa melewati tahap memilih tempat.
- Kedua metode berbagi trip setup, itinerary, peta, analisis, editor, dan template visual.
- Perjalanan adalah entitas utama. Tempat tersimpan dan preferensi melekat pada perjalanan, bukan keranjang global yang bercampur antarlokasi.
- Navigasi global dibedakan dari navigasi kontekstual dalam proses membuat perjalanan.
- Nama halaman dan label Indonesia merupakan usulan UX, belum identitas merek final.

## 2. Sitemap / hierarki
```text
Home / Beranda
├── Pencarian wilayah
├── Explore / Jelajahi
│   ├── Detail wilayah
│   │   ├── Pilih metode perencanaan
│   │   ├── Eksplorasi destinasi
│   │   └── Detail destinasi
│   └── Wilayah populer yang didukung
├── Rencana perjalanan baru
│   ├── Pilih metode (manual / otomatis)
│   ├── Destinasi pilihan [manual]
│   ├── Preferensi perjalanan [keduanya]
│   │   └── Minat & tempat wajib [otomatis]
│   ├── Proses penyusunan
│   ├── Itinerary
│   │   ├── Ringkasan & analisis
│   │   ├── Jadwal harian
│   │   ├── Peta rute
│   │   ├── Edit / susun ulang / review rekomendasi
│   │   └── Visual itinerary (template / unduh PNG)
│   └── Simpan / Bagikan / Buka Google Maps
├── Perjalanan Saya
│   ├── Draf lokal
│   ├── Perjalanan tersimpan [login]
│   └── Buka / lanjutkan / hapus perjalanan
└── Akun
    ├── Masuk / daftar
    ├── Pengaturan akun
    └── Privasi & kelola tautan berbagi

Tautan publik read-only
└── Ringkasan, jadwal & informasi rute yang diizinkan
    └── Buat perjalanan sendiri
```
Catatan: sitemap bersifat logis. Beberapa node dapat tampil sebagai panel, modal, atau tab tanpa halaman URL baru.

## 3. Navigation model
### Mobile / PWA
Bottom navigation hanya tampil pada area jelajah dan pengelolaan perjalanan: Beranda, Jelajahi, Perjalanan, Akun. Pada wizard, gunakan header kembali + progress dan CTA bawah, tanpa bottom navigation agar tidak bertabrakan. Tombol keluar mengembalikan pengguna ke halaman asal dengan draf tetap tersimpan.

### Desktop
Top navigation berisi brand, Jelajahi, Perjalanan Saya, Akun, dan aksi Buat perjalanan. Brand mengarah ke Beranda. Discovery dapat memakai grid dengan peta opsional pada layar lebar. Halaman itinerary memakai timeline dan peta berdampingan jika ruang cukup; pada mobile keduanya tab/subview yang tersinkronisasi.

### Navigasi di dalam perjalanan
- Ringkasan, Jadwal, Peta, Visual (tab/kontrol setara).
- Pilihan hari bersama antara Jadwal dan Peta; pilihan tempat memfokuskan lokasi terkait bila data tersedia.
- Edit, Simpan, Bagikan dan Navigasi adalah aksi, bukan empat halaman utama terpisah.
- CTA kontekstual mengikuti tahap: Pilih metode → Lanjutkan → Buat itinerary → Selesaikan perubahan → Simpan/bagikan.

## 4. Page inventory & screen hierarchy
ID stabil untuk wireframe dan test case. Route hanya usulan logis; :region, :place, :trip, :token adalah parameter. Draf baru dibuat sekali ketika alur perjalanan dimulai, bukan saat hanya melihat wilayah.

| Screen ID | Halaman / route usulan | Hierarki informasi (prioritas atas ke bawah) | CTA utama / kondisi |
|---|---|---|---|
| IA-01 | Beranda / | Pencarian wilayah; mulai perjalanan; wilayah populer; penjelasan ringkas produk | Cari wilayah |
| IA-02 | Jelajahi /explore | Search wilayah; daftar wilayah yang didukung; status cakupan | Pilih wilayah |
| IA-03 | Detail wilayah /regions/:region | Nama & foto wilayah; dua metode; preview kategori dan tempat populer | Mulai rencana |
| IA-04 | Pilih metode /trips/:trip/method | Judul wilayah; dua opsi dengan manfaat; opsi kembali | Pilih sendiri / Buatkan untuk saya |
| IA-05 | Destinasi /trips/:trip/places | Wilayah; search/filter kategori; kartu nama/foto/kategori; status tersimpan; pilihan sticky | Lanjutkan (≥1 tempat pada manual) |
| IA-06 | Detail tempat /regions/:region/places/:place | Foto berizin; nama; lokasi; jam yang tersedia; durasi estimasi; informasi sumber | Simpan ke perjalanan aktif jika ada; jika belum, mulai perjalanan |
| IA-07 | Pilihan destinasi /trips/:trip/selection | Daftar pilihan; jumlah; prioritas; hapus; tambah | Lanjutkan ke preferensi |
| IA-08 | Trip setup /trips/:trip/setup | Durasi/tanggal; titik mulai/akhir; transportasi; pace; minat/tempat wajib pada otomatis; ringkasan | Buat itinerary |
| IA-09 | Generating /trips/:trip/generating | Status nyata pemrosesan; opsi batal; informasi jika lambat | Coba lagi / kembali jika gagal |
| IA-10 | Ringkasan /trips/:trip | Nama trip; durasi; destinasi terjadwal vs belum; estimasi tempuh; insight; tab hasil | Lihat jadwal / edit |
| IA-11 | Jadwal /trips/:trip/schedule | Hari; waktu; urutan tempat; durasi kunjungan dan tempuh; status konflik/jam belum diketahui | Navigasi tujuan / edit |
| IA-12 | Peta /trips/:trip/map | Hari aktif; pin; rute tersedia; urutan dan ETA; atribusi | Buka Google Maps |
| IA-13 | Edit /trips/:trip/edit | Daftar hari & aktivitas; tambah/hapus/pindah/durasi; kunci; perubahan sebelum/setelah; laporan konflik | Terapkan perubahan |
| IA-14 | Visual itinerary /trips/:trip/visual | Pilihan template; preview jadwal; format non-navigasi; status pembaruan | Unduh PNG / bagikan |
| IA-15 | Perjalanan Saya /trips | Draf lokal; perjalanan tersimpan akun; pencarian sederhana bila diperlukan | Lanjutkan / buat perjalanan |
| IA-16 | Autentikasi /auth | Masuk/daftar; alasan login; error; kembali | Masuk dan lanjutkan aksi tertunda |
| IA-17 | Akun /account | Profil; privasi; sesi; hapus akun / keluar; kelola data/tautan | Simpan perubahan |
| IA-18 | Share read-only /share/:token | Judul; hari; jadwal yang disetujui; visual jika tersedia; data lokasi privat disembunyikan | Buat perjalanan sendiri |
| IA-19 | Bagikan (dialog) | Preview informasi publik; peringatan visibilitas; buat/salin tautan; cabut tautan aktif | Buat tautan / salin tautan |

Review rekomendasi otomatis merupakan state IA-10/IA-13, bukan halaman tambahan wajib. Dialog konfirmasi, pilihan hari, filter dan warning adalah komponen pendukung, bukan screen terpisah.

## 5. User flow A — Build My Trip
```mermaid
flowchart TD
 A[Home: pilih daerah] --> B[Pilih metode: Build My Trip]
 B --> C[Explore destinasi]
 C --> D{Destinasi dipilih?}
 D -->|Belum| C
 D -->|Ya| E[Review pilihan]
 E --> F[Trip setup]
 F --> G{Input valid?}
 G -->|Tidak| F
 G -->|Ya| H[Generate itinerary dari seluruh pilihan]
 H --> I{Hasil tersedia?}
 I -->|Gagal| J[Error: coba lagi atau kembali]
 J --> F
 I -->|Ya| K[Ringkasan, jadwal, peta dan analisis]
 K --> L{Ada pilihan belum terjadwal?}
 L -->|Ya| M[Review alasan dan pilih penyesuaian]
 M --> F
 M --> N[Terima hasil parsial dengan sadar]
 L -->|Tidak| O[Review dan edit]
 N --> O
 O --> P[Simpan, bagikan, visual, atau navigasi]
```
Contoh: Bali → Tanah Lot, Pura Uluwatu, Tari Kecak → 3 hari → sistem mengelompokkan Uluwatu dan Kecak. Hari kosong tampil fleksibel. Rekomendasi penambahannya tidak dimasukkan tanpa tindakan pengguna.

## 6. User flow B — Plan for Me
```mermaid
flowchart TD
 A[Home: pilih daerah] --> B[Pilih metode: Plan for Me]
 B --> C[Trip setup: durasi, titik awal dan pace]
 C --> D[Minat opsional / default terlihat]
 D --> E[Tempat wajib opsional]
 E --> F{Input valid?}
 F -->|Tidak| C
 F -->|Ya| G[Rekomendasi dan generate jadwal]
 G --> H{Kandidat dan jadwal tersedia?}
 H -->|Tidak| I[Tampilkan kendala dan pilihan retry/ubah preferensi]
 I --> C
 H -->|Ya| J[Review draf dan alasan rekomendasi]
 J --> K{Pengguna ingin menyesuaikan?}
 K -->|Ya| L[Edit, kunci tempat, ganti preferensi]
 L --> M[Preview regenerasi dan perubahan]
 M --> N{Setujui hasil baru?}
 N -->|Tidak| J
 N -->|Ya| J
 K -->|Tidak| O[Konfirmasi hasil]
 O --> P[Simpan, bagikan, visual, atau navigasi]
```
Contoh: Bali, 3 hari, budaya & sunset, pace santai. Sistem memilih kandidat sesuai data dan kapasitas perjalanan; hasil tidak dijamin selalu sama. Pengguna dapat mengganti rekomendasi dan mengunci tempat yang disukai.

## 7. Shared flow: revisi, visual, simpan, share
- Edit: pilih hari/aktivitas → ubah → validasi → tampilkan konflik atau perbandingan → terapkan. Batal mempertahankan itinerary terakhir.
- Regenerate: pertahankan tempat wajib, lock, dan versi lama → tampilkan usulan perbedaan → setujui atau batal; jangan menimpa versi aktif saat gagal.
- Visual: buka Visual → pilih template → preview → unduh PNG; render ulang jika jadwal aktif berubah. Template tidak dianggap peta navigasi.
- Simpan: tamu dapat melanjutkan draf lokal. Untuk penyimpanan lintas perangkat, tawarkan login pada aksi simpan permanen, lalu migrasikan draf tanpa duplikasi.
- Bagikan: ketuk Bagikan → preview data publik → buat tautan read-only → salin. Kelola/cabut melalui akun. Untuk MVP, login sebelum membuat tautan server agar kepemilikan/pencabutan jelas (usulan; unduh PNG tetap tanpa login).
- Navigasi: pilih tujuan/segmen → buka Google Maps. Jika rute banyak stop tidak dapat dibuka, gunakan tautan per tujuan. Peta visual tidak menjanjikan instruksi turn-by-turn internal.

## 8. Trip setup — form hierarchy
| Input | Wajib/opsional | Aturan |
|---|---|---|
| Wilayah | Wajib | Dibawa dari pencarian; ubah dengan konfirmasi jika pilihan terdampak |
| Durasi/tanggal | Durasi wajib, tanggal opsional | Jika tanggal lengkap dipilih, hitung durasi agar tidak bertentangan |
| Titik mulai/akhir | Wajib untuk rute yang layak | Dapat berupa wilayah penginapan/titik sesuai kebutuhan; usulan titik harus ditunjukkan dan disetujui, tidak diam-diam mengambil lokasi pengguna |
| Transportasi | Wajib; default mobil terlihat | Moda yang belum didukung tidak ditawarkan |
| Pace | Default reguler terlihat | Santai, reguler, padat; batas waktu kunjungan tetap berlaku |
| Minat | Opsional, terutama otomatis | Bisa pilih multi kategori atau gunakan rekomendasi umum |
| Tempat wajib | Opsional pada otomatis | Kandidat terkunci; jika tidak layak tampilkan alasan |
| Jam aktif / makan | Usulan default transparan, dapat disesuaikan | Hindari jadwal yang tidak realistis; jangan mengunci pengguna ke default yang tidak diketahui |

Batas 1–7 hari dan maksimal 20 tempat mengikuti usulan PRD, bukan keputusan final. Tidak perlu data anggaran di MVP karena budget planner P1.

## 9. State, exception & recovery
| Kasus | UI behavior | Data behavior |
|---|---|---|
| Belum ada wilayah | CTA lanjut nonaktif; panduan cari | Tidak buat trip kosong sampai wilayah dipilih |
| Wilayah/hasil kosong | Empty state dan alternatif cari | Jangan mengarang tempat |
| Manual belum ada pilihan | Tampilkan CTA eksplorasi | Tidak generate tanpa tempat |
| Pindah metode | Jelaskan efek, pertahankan pilihan | Pilihan manual dapat tetap menjadi tempat wajib otomatis setelah disetujui |
| Ubah wilayah | Peringatkan bahwa tempat/rute lama mungkin tidak cocok | Jangan menimpa draf tanpa persetujuan |
| API lambat/gagal/limit | Status, retry dan kembali | Draf dan itinerary lama utuh; jangan gandakan permintaan |
| Offline | Status jaringan; buka draf lokal yang tersedia | Fitur yang membutuhkan API dijeda; rute baru tidak dijanjikan |
| Jam buka tidak diketahui | Penanda perlu konfirmasi | Tidak mengarang jam operasional |
| Destinasi tidak muat | Daftar belum terjadwal dan alasan; tambah hari/ubah preferensi/terima hasil parsial | Semua pilihan eksplisit tetap dapat dilacak |
| Hari kosong | Waktu bebas, CTA rekomendasi opsional | Tidak menambah tempat diam-diam pada manual |
| Edit jadwal bentrok | Tunjukkan lokasi/slot konflik; pilih penyesuaian | Tidak commit sebagai jadwal valid sebelum konflik terselesaikan |
| Rute tidak tersedia | Peta pin jika diizinkan, peringatan, coba ulang | ETA/jarak tidak direka |
| Login gagal/batal | Kembali ke trip, tetap sebagai tamu | Draf lokal dipertahankan |
| Share dicabut/tidak valid | Informasi tautan tidak aktif | Jangan tampilkan data privat |
| Export gagal | Pesan dan retry | Itinerary tidak berubah |

## 10. Traceability PRD v0.2
| Requirement | Screen / flow utama |
|---|---|
| FR-01 | IA-01, IA-02, IA-03 |
| FR-02–04 | IA-05, IA-06, IA-07 |
| FR-05 | IA-08 |
| FR-06–07 | IA-09–12, engine |
| FR-08 | IA-10–12 |
| FR-09 | IA-13 |
| FR-10 | IA-11, IA-12 |
| FR-11–12 | IA-14, IA-18, IA-19 |
| FR-13 | IA-15–17 dan restore draf |
| FR-14 | IA-10, IA-11, IA-13 |
| FR-19 | IA-04, flow A/B |
| FR-20 | IA-08–10, IA-13 |
| FR-21 | Seluruh core flow; usulan PWA install dan status offline |

FR-15–18 ditunda sesuai cakupan P1/P2. UI MVP tidak menyediakan halaman pembayaran, hotel/tiket, budget planner, Apple Maps, atau AI artwork.

## 11. Wireframe handoff
### Urutan desain
1. Beranda, hasil wilayah/detail wilayah, pemilihan metode.
2. Explore, detail destinasi, shortlist.
3. Trip setup bersama dan variannya pada otomatis.
4. Proses generate (loading/error/empty).
5. Hasil itinerary: ringkasan, jadwal, peta, review/konflik.
6. Editor & visual template.
7. Perjalanan Saya, akun, login dan share.

### Uji tugas prototype
- A: pengguna memilih 3 destinasi Bali, menentukan durasi 3 hari, menghasilkan dan mengedit hasil.
- B: pengguna belum memiliki tujuan wisata spesifik, memilih wilayah dan minat, menerima rekomendasi dan mengganti satu tempat.
- C: pengguna mendapat jadwal yang tidak layak, menyesuaikan preferensi tanpa kehilangan daftar pilihan.
- D: pengguna mengunduh poster, melanjutkan draf, menyimpan dan membagikan itinerary.
- E: pengguna mengalami kegagalan/offline dan dapat melanjutkan kembali.

Catat completion, waktu ke itinerary pertama, hambatan, error dan perbedaan kedua jalur. Target mengikuti PRD; belum ada hasil pengujian.

## 12. Keputusan terbuka
- Nama brand, nama final kedua metode dan label navigasi.
- Guest-first; login untuk penyimpanan lintas perangkat dan tautan berbagi (usulan).
- Titik awal/akhir, default jam aktif, batas tempat/durasi, moda awal.
- Design system, gaya/jumlah template, foto/aset yang diizinkan.
- Daftar daerah siap rilis di Indonesia; Bali sebagai usulan pilot.
- Route teknis, format penyimpanan, penyedia layanan, dan biaya belum dikunci oleh IA.
- Struktur ini belum diuji melalui usability testing.

**Next:** low-fidelity wireframe responsive untuk core flow, lalu prototype dan uji pengguna sebelum high-fidelity design.
