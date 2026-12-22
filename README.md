# Jlallah

Platform belajar dan simulasi ujian CPNS (CAT): bank soal, import Excel dan Word, ujian berbatas waktu, penilaian otomatis, pembahasan, analisis waktu, dan panel Super Admin.

## Memasukkan ke Google AI Studio

1. Ekstrak ZIP ini. Buat repositori baru di GitHub, sebaiknya **private**.
2. Di repositori itu, buka **Add file > Upload files**. Seret **semua isi** folder `jlallah` (bukan foldernya), lalu **Commit changes**. `package.json` harus terlihat di halaman utama repositori.
3. Buka AI Studio, masuk ke **Build**, tekan ikon **+** di kotak prompt, pilih **Import from GitHub**, lalu pilih repositori tadi.
4. Bila AI Studio meminta prompt, tempel isi `PROMPT_AI_STUDIO.txt`.
5. Saat preview muncul, tekan **Buat akun Super Admin sekarang** di bagian atas halaman.

Preview langsung berjalan tanpa konfigurasi, tetapi memakai **database sementara**. Lanjutkan ke bagian berikut sebelum dipakai peserta.

## Membuat data permanen (wajib sebelum dipakai)

1. Buat proyek di [supabase.com](https://supabase.com). Simpan kata sandi databasenya.
2. Tekan **Connect**, pilih **Session pooler**, lalu salin connection string. Ganti `[YOUR-PASSWORD]` dengan kata sandi database. Bila kata sandi memuat simbol seperti `@` atau `#`, buat kata sandi baru yang hanya berisi huruf dan angka.
3. Di AI Studio, buka **Settings > Secrets**, lalu isi:

| Nama | Isi |
| --- | --- |
| `DATABASE_URL` | connection string dari langkah 2 |
| `JWT_SECRET` | minimal 32 karakter acak, jangan diganti setelah dipakai |
| `SUPER_ADMIN_EMAIL` | email Super Admin |
| `SUPER_ADMIN_PASSWORD` | minimal 8 karakter, huruf dan angka |

4. Jalankan ulang aplikasi. Tabel, kategori, dan soal awal dibuat otomatis. Peringatan "Database masih sementara" di panel admin akan hilang.
5. Terbitkan ke Cloud Run lewat tombol publikasi di AI Studio, dan pastikan keempat nilai di atas juga ada di environment Cloud Run. Cloud Run bisa menimbulkan biaya.

GitHub Pages **tidak bisa** menjalankan aplikasi ini karena Jlallah memerlukan server.

## Isi awal

- 3 kategori dan 19 subkategori.
- 32 soal contoh buatan sendiri, **bukan soal resmi BKN**. Periksa atau ganti sesuai kebutuhan.
- **Simulasi Mini SKD** (32 soal, 30 menit), sudah terbit.
- **Simulasi SKD Lengkap** (110 soal, 100 menit, ambang TWK 65, TIU 80, TKP 166 untuk kebutuhan umum CPNS 2026), masih draf. Terbitkan setelah ada minimal 30 soal TWK, 35 TIU, dan 45 TKP.

## Paket FREE dan PREMIUM

Aturan awal FREE: 7 soal per sesi, 9 kali salah per hari, 30 menit belajar per hari, tanpa simulasi. PREMIUM: 100 soal per sesi, tanpa batas salah dan waktu. Semuanya diubah di **Learning Configuration**.

Peserta baru bisa meminta PREMIUM setelah Anda mengisi **harga** dan **tujuan pembayaran** di halaman itu. Permintaan disetujui di menu **Langganan**. Cara menguji setiap aturan ada di [docs/TAHAP_2.md](docs/TAHAP_2.md).

## Menjalankan di komputer sendiri

Perlu Node.js 20 atau lebih baru.

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # tes otomatis
npm run build && npm start
```

Dokumen lain: [Arsitektur](docs/ARSITEKTUR.md), [Instalasi dan deployment](docs/INSTALASI.md), [Google Drive](docs/GOOGLE_DRIVE.md), [API untuk aplikasi mobile](docs/API_MOBILE.md).
