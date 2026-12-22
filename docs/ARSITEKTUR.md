# Arsitektur Jlallah

## Sistem

```mermaid
flowchart LR
  W[Web React] --> A
  M[Android / iOS nantinya] --> A
  A[REST API Express /api/v1] --> P[(PostgreSQL)]
  A --> Q[Antrean unggah] --> G[Google Drive]
```

Satu server melayani API dan berkas web. API berdiri sendiri, sehingga aplikasi mobile memakai database, akun, dan aturan nilai yang sama. Vite dipilih, bukan Next.js, karena itulah susunan yang dijalankan AI Studio dan halaman ujian tidak memerlukan render di server.

## Alur pengguna

```mermaid
flowchart TD
  L[Landing] --> D[Daftar / Masuk] --> B[Dashboard]
  B --> T[Latihan per kategori] --> U
  B --> S[Simulasi] --> U[Layar ujian]
  U -->|simpan otomatis| U
  U -->|akhiri atau waktu habis| N[Nilai dan analisis] --> R[Pembahasan]
  N --> T
```

```mermaid
flowchart TD
  F[Unggah xlsx / docx] --> V[Baca dan validasi] --> P[Preview]
  P -->|perbaiki| V
  P -->|konfirmasi| K[(Bank soal)] --> E[Susun ujian] --> X[Terbit]
```

## ERD

```mermaid
erDiagram
  roles ||--o{ users : memiliki
  users ||--o{ exam_attempts : mengerjakan
  categories ||--o{ subcategories : berisi
  categories ||--o{ questions : mengelompokkan
  subcategories |o--o{ questions : mengelompokkan
  questions ||--|{ question_options : punya
  questions ||--o{ question_media : punya
  questions ||--|| question_explanations : punya
  exams ||--|{ exam_sections : menilai
  exams ||--o{ exam_questions : memilih
  questions ||--o{ exam_questions : dipilih
  exams |o--o{ exam_attempts : dikerjakan
  exam_attempts ||--|{ user_answers : berisi
  exam_attempts ||--o{ question_time_logs : mencatat
  exam_attempts ||--o| exam_results : menghasilkan
  import_jobs |o--o{ questions : mengimpor
  question_media |o--o{ google_drive_files : disalin
  users |o--o{ audit_logs : tercatat
  users ||--o{ subscription_requests : meminta
  users ||--o{ subscriptions : berlangganan
  subscription_requests |o--o| subscriptions : mengaktifkan
```

Semua 18 tabel dari PRD ada, ditambah `exam_sections` (bobot dan ambang batas per kategori) dan `refresh_tokens`. Tahap 2 menambah `plans`, `subscriptions`, dan `subscription_requests`. DDL lengkap, indeks, dan migrasi: `server/migrations.ts`.

## Struktur folder

```
server.ts              titik masuk
server/routes/         endpoint: auth, learn (peserta), admin
server/lib/engine.ts   mulai, simpan, tutup ujian, dan hitung nilai
server/lib/importer.ts pembaca Excel dan Word
server/lib/drive.ts    Google Drive dan backup
server/migrations.ts   skema database
src/pages/             halaman peserta; src/pages/admin untuk Super Admin
src/components/        komponen bersama
tests/                 tes otomatis
```

Daftar API: `server/openapi.ts`, tampil di `/api/v1/docs`.

## Rancangan UI

Navy untuk struktur, putih untuk isi, oranye hanya untuk aksi utama dan ambang batas. Hijau, kuning, biru, dan abu-abu dipakai untuk status nomor soal. Plus Jakarta Sans untuk antarmuka; Atkinson Hyperlegible untuk teks soal karena huruf dan angkanya mudah dibedakan. Layar ujian hanya memuat soal, waktu, dan nomor soal.

## Keputusan dan risiko

| Risiko | Penanganan |
| --- | --- |
| Kunci jawaban bocor | API ujian tidak memuat kunci, bobot, atau pembahasan; ada tesnya |
| Jam perangkat diubah | Batas waktu dan penutupan ditentukan server |
| Internet putus | Jawaban disimpan di perangkat lalu dikirim ulang |
| Nilai ganda karena klik ganda | Penilaian dalam satu transaksi dengan penguncian baris |
| Soal diubah saat ujian berjalan | Bobot dan ambang batas disalin saat ujian dimulai. Isi soal tidak disalin, jadi pembahasan menampilkan isi terbaru |
| Rumus Equation Word | Tidak terbaca; sistem memberi peringatan dan menyarankan LaTeX atau gambar |
| Waktu per soal dari browser | Dibatasi agar totalnya tidak melebihi durasi menurut server |
| Drive gagal | Antrean dengan pengulangan; aplikasi utama tidak terganggu |
| CSRF | Token dikirim lewat header, tanpa cookie |
| Tabel Supabase terbuka lewat REST | Row Level Security aktif di semua tabel |
