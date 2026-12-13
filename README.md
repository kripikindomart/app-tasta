# Tasta

Ruang kerja pemberkasan penggajian pribadi bagi tenaga ahli dan asisten tenaga ahli. Setiap akun memiliki profil, kode nomor surat, register bulanan, dan lampiran sendiri.

## Menjalankan secara lokal

Gunakan Node.js 24 atau lebih baru. Dari folder proyek, jalankan `npm ci`, `npm run build`, lalu `npm start`. Buka `http://127.0.0.1:3001`.

Untuk pengembangan dengan pembaruan langsung, buka dua terminal:

1. `npm run dev:api` untuk API di `127.0.0.1:3001`.
2. `npm run dev` untuk antarmuka. Buka alamat lokal yang ditampilkan Vite.

Daftarkan akun dengan peran tenaga ahli atau asisten tenaga ahli. Kode awal `TOP` dapat diubah dari profil dan berlaku untuk akun yang sedang masuk.

## Pemberkasan bulanan

1. Pilih periode, lalu tambahkan berkas. Isi nomor utama dan nomor rujukan di kolom terpisah. Entri bisa disimpan sebelum nomor atau jenis dokumen diketahui.
2. Lampirkan satu file per entri jika diperlukan. Ukuran maksimal 8 MiB. Format yang diterima mencakup PDF, Word, Excel, PNG, dan JPEG.
3. Gunakan pencarian nomor dan checklist panduan untuk melihat berkas yang sudah dicatat atau masih perlu verifikasi. Ekspor CSV berisi rekap periode yang dipilih.

Saat mengimpor CSV ke Excel, pilih tipe **Teks** untuk kolom nomor agar nol di awal tetap terbaca.

## Review

Jalankan `npm test` dan `npm run build`. Lihat [panduan review MVP](docs/review-mvp.md) untuk cakupan dan pemeriksaan manual.

Folder `Bulan 7` berisi sumber lokal dan dikecualikan dari Git. Database lokal juga dikecualikan.
