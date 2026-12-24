# Menghubungkan Google Drive

Drive bersifat opsional. Fungsinya menyimpan salinan dokumen soal, gambar, template, dan backup. Data utama tetap di PostgreSQL.

## Cara 1: OAuth (akun Gmail biasa)

1. Buka [console.cloud.google.com](https://console.cloud.google.com), buat proyek, lalu aktifkan **Google Drive API** di APIs & Services > Library.
2. Atur layar persetujuan OAuth: jenis **External**, isi nama aplikasi dan email Anda. Tambahkan scope `.../auth/drive.file` dan `.../auth/userinfo.email`.
3. Ubah status aplikasi menjadi **In production**. Selama masih *Testing*, izin Google kedaluwarsa setelah 7 hari dan sinkronisasi berhenti.
4. Buat **OAuth client ID** jenis **Web application**. Di *Authorized redirect URIs*, tempel alamat callback yang tampil di menu **Google Drive** pada panel admin. Bentuknya `https://alamat-aplikasi/api/v1/drive/callback`.
5. Isi environment: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `JWT_SECRET`, dan `APP_URL` (alamat publik aplikasi). Jalankan ulang.
6. Di panel admin, buka **Google Drive > Hubungkan Google Drive**, setujui izinnya, lalu tekan **Sinkronkan**.

Alamat preview AI Studio dan alamat Cloud Run berbeda. Daftarkan alamat yang benar-benar dipakai.

## Cara 2: Service account (Google Workspace)

Service account memerlukan **shared drive** karena tidak punya kuota penyimpanan sendiri.

1. Buat service account di Google Cloud dan unduh kunci JSON-nya.
2. Tambahkan email service account sebagai **Content manager** di shared drive.
3. Isi `GOOGLE_SERVICE_ACCOUNT_JSON` dengan seluruh isi JSON dan `GOOGLE_DRIVE_ROOT_FOLDER_ID` dengan ID shared drive atau folder di dalamnya.

## Cara 3: Google Apps Script Web App (Spreadsheet + Google Drive tanpa OAuth)

Cocok bila ingin langsung menyimpan seluruh tabel data ke **Google Spreadsheet** (`Jlallah_Database`) dan semua gambar soal, **gambar pilihan jawaban** (`Jlallah/Gambar_Jawaban/...`), gambar pembahasan, dokumen, template, serta backup database ke satu folder Google Drive pribadi tanpa OAuth.

1. Buka proyek Apps Script Anda di Google Drive.
2. Salin seluruh isi `google-apps-script/Code.gs` (bisa dilihat dan disalin langsung dari menu **Admin > Google Drive**).
3. Opsional: di **Project Settings > Script Properties**, tambahkan `SCRIPT_TOKEN` dengan kode rahasia acak.
4. Klik **Deploy > Manage deployments / New deployment > Web app**:
   - **Execute as**: `Me`
   - **Who has access**: `Anyone`
5. Di panel admin Jlallah, buka **Admin > Google Drive**, masukkan URL Web App berakhiran `/exec` (dan `SCRIPT_TOKEN` bila dipakai), lalu tekan **Simpan & Hubungkan**.
6. Jlallah akan otomatis membuat Spreadsheet `Jlallah_Database` di dalam folder Drive tujuan dan menyinkronkan seluruh data (serta mengunggah gambar soal & gambar jawaban ke folder Drive). Gunakan **Sinkronkan Spreadsheet**, **Sinkronkan Drive**, **Backup sekarang**, atau **Pulihkan dari Drive** kapan saja.

## Keamanan dan perilaku

- Token disimpan terenkripsi (AES-256-GCM) dan tidak pernah dikirim ke browser atau ikut backup.
- Dengan OAuth, Jlallah hanya bisa melihat berkas yang dibuatnya sendiri.
- File ID, folder, ukuran, dan status setiap berkas tercatat di tabel `google_drive_files`.
- Unggahan yang gagal dicoba sampai 3 kali, lalu tampil sebagai **Gagal** beserta alasannya. Tekan **Sinkronkan** untuk mengulang.
