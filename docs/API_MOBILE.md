# API untuk Android dan iOS

Alamat dasar: `https://alamat-aplikasi/api/v1`. Dokumentasi interaktif: `/api/v1/docs`. Berkas OpenAPI untuk membuat klien otomatis (Flutter, React Native): `/api/v1/openapi.json`.

## Autentikasi

`POST /auth/login` mengembalikan `accessToken` (30 menit) dan `refreshToken` (30 hari). Kirim `Authorization: Bearer <accessToken>`. Saat menerima 401, panggil `POST /auth/refresh` lalu simpan **kedua** token baru. Simpan token di Keystore (Android) atau Keychain (iOS).

Galat selalu berbentuk `{ "error": { "code": "...", "message": "..." } }`. `message` siap ditampilkan kepada pengguna.

## Paket belajar

`GET /me/access` berisi paket, sisa waktu, sisa kesempatan salah, dan `locked` beserta `message`. Saat memulai sesi, tangani kode 403 `locked`, `feature_off`, `study_time`, dan 409 `running` (`details.attemptId` berisi sesi yang belum selesai). Bila `PUT .../progress` mengembalikan `finished: true`, jatah salah sudah habis: buka halaman hasil. PREMIUM: `GET /subscription`, lalu `POST /subscription/requests` (multipart).

## Alur ujian

1. `GET /exams`, lalu `POST /exams/{id}/start`. Hasilnya `attemptId`. Bila masih ada sesi berjalan, sesi itu yang dikembalikan.
2. `GET /attempts/{attemptId}` berisi soal, jawaban tersimpan, `serverTime`, dan `expiresAt`. Hitung sisa waktu dari selisih keduanya, bukan dari jam perangkat.
3. Kirim `PUT /attempts/{attemptId}/progress` setiap jawaban berubah dan minimal setiap 10 detik:

```json
{
  "position": 3,
  "answers": [{ "questionId": "uuid", "optionId": "uuid", "flagged": false }],
  "visits": [{ "id": "uuid-buatan-aplikasi", "questionId": "uuid", "durationMs": 8200 }]
}
```

   Kirim hanya perubahan. Bila gagal, simpan di perangkat dan kirim ulang dengan `id` yang sama; server mengabaikan `visits` yang sudah diterima.
4. `POST /attempts/{attemptId}/finish` dengan isi yang sama seperti `progress`, aman dipanggil berulang.
5. `GET /attempts/{attemptId}/result` dan `/review`.

Kode 409 `finished` berarti ujian sudah ditutup; langsung buka halaman hasil. Gambar: `GET /media/{id}`, tanpa header. Teks soal bisa memuat LaTeX di antara `$...$` atau `$$...$$`; pakai `flutter_math_fork` atau KaTeX di WebView.
