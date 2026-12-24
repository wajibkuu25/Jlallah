# Jlallah

Latihan soal dan simulasi CAT CPNS. Tampilan berjalan di GitHub Pages, data di Google Sheets, gambar di Google Drive. Penghubungnya Google Apps Script.

## Mengubah tampilan

Berkas di repo ini adalah hasil jadi. Kode sumbernya ada di paket `jlallah-sumber.zip`.

1. `npm install`
2. `npm run dev` untuk melihat di komputer, `npm run build` untuk membuat folder `dist`
3. Unggah isi folder `dist` ke repo.

Alamat Apps Script ada di `src/config.ts`. Bila nama repo berubah, ganti `base` di `vite.config.ts`.

## Mengubah mesin

Sumbernya `google-apps-script/bagian-*.js` dan `isi-awal.json`. Jalankan `npm run gabung`, lalu `npm test`.

Tempel `Code.gs` ke Apps Script dan isi `SHEET_ID` serta `FOLDER_ID` di bagian atas. Setelah itu Deploy > Manage deployments > Edit > New version.

Jangan menulis ID Sheet, ID folder, kode setup, atau kata sandi di repo publik.
