# Tasta

Ruang kerja pemberkasan penggajian pribadi bagi tenaga ahli dan asisten tenaga ahli. Setiap akun memiliki profil, kode nomor surat, dan batas akses sendiri.

## Menjalankan secara lokal

Gunakan Node.js 24 atau lebih baru. Jalankan `npm ci` dari folder proyek. Buka dua terminal:

1. `npm run dev:api` untuk API di `127.0.0.1:3001`.
2. `npm run dev` untuk antarmuka. Buka alamat lokal yang ditampilkan Vite.

Daftarkan akun dengan peran tenaga ahli atau asisten tenaga ahli. Kode awal `TOP` dapat diubah dari profil dan berlaku untuk akun yang sedang masuk.

## Review

Jalankan `npm test` dan `npm run build`. Lihat [panduan review](docs/review.md) untuk cakupan dan pemeriksaan manual.

Folder `Bulan 7` berisi sumber lokal dan dikecualikan dari Git. Database lokal juga dikecualikan.
