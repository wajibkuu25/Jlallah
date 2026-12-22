# Aturan untuk AI yang mengubah proyek ini

Jlallah adalah aplikasi yang sudah selesai dan teruji. Ubah hanya bagian yang diminta. Jangan menulis ulang proyek.

- Stack: React 19 + Vite + Tailwind 4 (`src/`), Express + TypeScript (`server.ts`, `server/`), PostgreSQL. Satu server di port 3000.
- Jangan mengganti database dengan Firebase, Firestore, atau localStorage. Jangan membuat data palsu.
- `DATABASE_URL` kosong berarti PostgreSQL tertanam (PGlite) dipakai. Itu disengaja agar preview langsung jalan.
- Perubahan tabel: tambahkan entri baru di akhir `server/migrations.ts`. Jangan mengubah migrasi lama.
- Di dalam `tx(async (q) => ...)`, selalu pakai `q`, bukan `sql`. Memakai `sql` di sana akan macet.
- Kunci jawaban, bobot, dan pembahasan tidak boleh ada di `attemptPayload` (server/lib/engine.ts).
- Paket dan batas belajar hanya dihitung di `server/lib/access.ts`. Jangan menulis angka batas (7 soal, 9 salah) di kode; semuanya ada di tabel `plans` dan diatur lewat Learning Configuration.
- Nilai dan waktu habis dihitung di server. Jangan memindahkannya ke browser.
- API memakai header `Authorization: Bearer`, bukan cookie, karena preview berjalan di dalam iframe.
- Jangan memakai `alert`, `confirm`, atau `prompt` bawaan browser. Pakai `useUi()` dari `src/components/ui.tsx`.
- Jangan menulis kunci rahasia di kode. Tambahkan ke `server/config.ts` dan `.env.example`.
- Teks antarmuka memakai Bahasa Indonesia. Warna diambil dari `src/index.css`.
- Setelah mengubah: `npm run lint`, `npm test`, `npm run build` harus lolos.
