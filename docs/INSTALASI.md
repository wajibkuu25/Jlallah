# Instalasi dan deployment

## Docker di VPS

```bash
cp .env.example .env     # isi JWT_SECRET, SUPER_ADMIN_EMAIL, SUPER_ADMIN_PASSWORD, dan APP_URL
echo 'POSTGRES_PASSWORD=ganti-dengan-huruf-dan-angka-acak' >> .env
docker compose up -d --build
```

Pasang reverse proxy dengan HTTPS (Caddy atau Nginx) di depan port 3000. Server memercayai satu lapis proxy untuk membaca alamat IP pengunjung.

## Cloud Run

Bisa lewat tombol publikasi AI Studio atau `gcloud run deploy jlallah --source .` dengan `Dockerfile` yang tersedia. Isi environment dari `.env.example`; `DATABASE_URL` dan `JWT_SECRET` wajib. Tanpa `DATABASE_URL`, data hilang setiap kali instance diganti dan setiap instance punya datanya sendiri.

Cloud Run bisa tidur saat sepi, jadi jadwal internal ikut berhenti. Ujian yang waktunya habis tetap ditutup dengan benar saat dibuka kembali. Untuk backup terjadwal yang pasti berjalan, isi `CRON_SECRET` lalu buat tugas di Cloud Scheduler setiap 30 menit:

```
POST https://alamat-aplikasi/api/v1/cron/run
Header: x-cron-secret: <isi CRON_SECRET>
```

## Super Admin pertama

- **Lewat environment**: isi `SUPER_ADMIN_EMAIL` dan `SUPER_ADMIN_PASSWORD`, lalu jalankan server. Setelah berhasil masuk, ganti kata sandi di menu Profil dan hapus `SUPER_ADMIN_PASSWORD` dari environment.
- **Lewat halaman /setup**: di mode pengembangan langsung terbuka; di produksi memerlukan `SETUP_KEY`. Halaman ini terkunci begitu ada satu Super Admin.

## Backup dan pemulihan

Unduh dari **Pengaturan > Unduh backup** atau kirim ke Google Drive. Memulihkan akan **mengganti seluruh isi** database tujuan:

```bash
DATABASE_URL="..." npm run db:restore -- jlallah-backup-2026-12-22-10-00.json.gz --ya
```

Setelah memulihkan ke server baru, pakai `JWT_SECRET` yang sama atau hubungkan ulang Google Drive. Semua pengguna perlu masuk ulang.

## Batas yang perlu diketahui

- Pembatasan laju permintaan dihitung per instance server.
- Gambar disimpan di PostgreSQL dan disalin ke Drive. Pantau kuota database bila gambarnya ribuan.
- Tidak ada email lupa kata sandi. Super Admin mengatur ulang lewat menu Pengguna.
- Koneksi ke database jarak jauh selalu terenkripsi. Untuk ikut memverifikasi sertifikatnya, isi `DATABASE_SSL_CA` dengan sertifikat CA dari penyedia database.
