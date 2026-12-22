# Tahap 2: paket dan pembatasan belajar

## Pilihan teknis

Tahap 2 melanjutkan Jlallah yang sudah ada, jadi tidak memakai Next.js, Auth.js, atau Prisma. Padanannya:

| Diminta | Dipakai |
| --- | --- |
| Auth.js | JWT Bearer, refresh token berputar, bcrypt (`server/lib/auth.ts`) |
| Middleware proteksi | `requireAuth` dan `requireAdmin` di server, `Guard` di web |
| Skema Prisma | SQL di `server/migrations.ts` |
| Migration | `002_paket_belajar`, berjalan otomatis saat server mulai |
| Seeding Super Admin | `SUPER_ADMIN_EMAIL` dan `SUPER_ADMIN_PASSWORD`, atau halaman `/setup` |

## Cara kerja aturan

- Aturan tersimpan di tabel `plans` dan `system_settings` (kunci `learning`). Perubahan dicatat di audit log dengan nilai lama dan baru.
- Kunci akses **dihitung** dari riwayat dan aturan terbaru setiap kali dibutuhkan, jadi menaikkan batas langsung membuka akun.
- Batas salah dan sisa jatah langsung mengikuti aturan baru. Jumlah soal dan batas waktu sesi yang sedang berjalan tidak berubah.
- Jawaban salah dihitung dari **latihan** kategori benar/salah (TWK, TIU). TKP memakai bobot, dan simulasi tidak memotong jatah salah.
- Saat jatah salah habis di tengah latihan, sesi ditutup begitu peserta pindah soal. Soal yang sedang dibuka belum dihitung karena jawabannya masih bisa diganti.
- Waktu belajar berjalan sejak sesi dimulai sampai diakhiri, termasuk bila halaman ditutup lalu dilanjutkan. Sesi yang ditinggal sampai habis dihitung sampai peserta terakhir terlihat.
- Paket yang punya batas hanya boleh punya satu sesi berjalan.
- "Per hari" berganti pukul 00.00 WIB.
- Setelah PREMIUM berakhir, hitungan FREE mulai dari nol.
- Akun terkunci tetap bisa melihat riwayat, nilai, dan pembahasan lama.
- Super Admin tidak terkena batas.

## Berkas

**Baru:** `server/lib/access.ts`, `server/lib/plans.ts`, `server/routes/plans.ts`, `src/components/Access.tsx`, `src/pages/Premium.tsx`, `src/pages/admin/LearningConfig.tsx`, `src/pages/admin/Subscriptions.tsx`, `docs/TAHAP_2.md`.

**Diperbarui:** `server/migrations.ts`, `server/app.ts`, `server/openapi.ts`, `server/lib/engine.ts`, `server/lib/drive.ts`, `server/routes/admin.ts`, `server/routes/auth.ts`, `server/routes/learn.ts`, `src/App.tsx`, `src/lib/api.ts`, `src/components/Rich.tsx`, `src/components/shells.tsx`, `src/pages/Dashboard.tsx`, `src/pages/ExamRoom.tsx`, `src/pages/Exams.tsx`, `src/pages/Practice.tsx`, `src/pages/Result.tsx`, `src/pages/admin/Audit.tsx`, `src/pages/admin/Home.tsx`, `src/pages/admin/Users.tsx`, `tests/api.test.ts`, `README.md`, `AGENTS.md`, `docs/ARSITEKTUR.md`, `docs/API_MOBILE.md`.

## Cara menguji

Otomatis: `npm test`. Untuk PostgreSQL, pakai database **kosong khusus uji**: `TEST_DATABASE_URL=postgres://... npm test`.

Manual, dengan dua jendela browser (satu biasa untuk Super Admin, satu mode samaran untuk peserta):

| Yang diuji | Langkah | Hasil yang benar |
| --- | --- | --- |
| Autentikasi | Daftar, keluar, masuk lagi, lalu coba sandi salah | Sandi salah ditolak; setelah 10 kali salah dalam 15 menit, percobaan dibatasi |
| RBAC | Sebagai peserta, buka `/admin` dan `/admin/konfigurasi` | Dialihkan ke halaman belajar |
| RBAC API | Sebagai peserta, panggil `PUT /api/v1/admin/learning-config` lewat `/api/v1/docs` | 403; tanpa token 401 |
| Batas 7 soal | Sebagai peserta FREE, buka Latihan | Pilihan jumlah soal maksimal 7; meminta 100 lewat API tetap mendapat 7 |
| Batas 9 salah | Jawab salah 7 soal TIU, lalu mulai sesi baru dan salah 2 lagi, pindah soal | Sesi tertutup, muncul "Akses belajar dikunci" |
| Waktu belajar | Set durasi FREE 1 menit, mulai latihan dengan "Pakai batas waktu" dimatikan | Peringatan kuning, lalu sesi tertutup dan akses terkunci |
| Konfigurasi | Naikkan batas kesalahan FREE menjadi 20 | Akun yang terkunci karena salah langsung terbuka; perubahan muncul di Aktivitas |
| PREMIUM | Isi harga dan tujuan pembayaran, kirim permintaan sebagai peserta, setujui di Langganan | Kunci terbuka, Simulasi bisa dimulai |

## Batas yang diketahui

- Email tidak diverifikasi, jadi orang bisa membuat akun FREE baru untuk mendapat jatah baru. Tutup pendaftaran di Pengaturan bila perlu, sampai verifikasi email tersedia.
- Pembayaran diperiksa manual. Cocokkan dengan mutasi rekening, jangan hanya melihat gambar bukti.
- Peserta belum menerima email atau WhatsApp saat permintaan disetujui; statusnya terlihat di halaman PREMIUM.
