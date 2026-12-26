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

Menyimpan seluruh tabel data aplikasi ke **Google Spreadsheet** (`Jlallah_Database`) dan semua gambar soal, gambar pilihan jawaban, gambar pembahasan, bukti transfer, serta backup ke folder Google Drive pribadi tanpa OAuth.

1. Buka proyek Apps Script Anda di Google Drive.
2. Hapus seluruh isi `Code.gs` / `Kode.gs` lama, salin seluruh isi `google-apps-script/Code.gs` terbaru dari repo ini, lalu klik **Simpan**. (`SHEET_ID` dan `FOLDER_ID` sudah terisi di bagian atas berkas.)
3. Di menu pilihan fungsi (sebelah tombol **Jalankan / Run**), pilih **`pasang`**, lalu klik **Jalankan** sekali untuk membuat semua tab Google Sheet, folder Drive, dan paket soal awal.
4. *(Opsional keamanan)* Pilih fungsi **`kunciAkses`** lalu klik **Jalankan** agar Spreadsheet dan Folder Drive hanya bisa dibuka oleh akun Anda.
5. Klik **Deploy > Manage deployments** > pilih deployment Web App aktif (`AKfycbzTGCf4QT7fzHxTqVdn6DofXGx8PDKRcFhUtPZcR7uKy7vfah2kMIyn_EZJjS1tdVk6`) > klik ikon pensil (**Edit**) > pilih **Version: New version** > klik **Deploy**:
   - **Execute as**: `Me`
   - **Who has access**: `Anyone`
6. Kembali ke halaman web Jlallah lalu klik **Periksa lagi**. Setelah ketiga langkah hijau, buat akun **Super Admin** pertama di halaman `/setup`.

## Keamanan dan perilaku

- Token disimpan terenkripsi (AES-256-GCM) dan tidak pernah dikirim ke browser atau ikut backup.
- Dengan OAuth, Jlallah hanya bisa melihat berkas yang dibuatnya sendiri.
- File ID, folder, ukuran, dan status setiap berkas tercatat di tabel `google_drive_files`.
- Unggahan yang gagal dicoba sampai 3 kali, lalu tampil sebagai **Gagal** beserta alasannya. Tekan **Sinkronkan** untuk mengulang.
