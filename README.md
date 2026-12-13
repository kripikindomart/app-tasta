# Tasta

Ruang kerja pemberkasan penggajian pribadi bagi tenaga ahli dan asisten tenaga ahli. Setiap akun memiliki profil, kode nomor surat, register bulanan, dan lampiran sendiri.

## Menjalankan secara lokal

Gunakan Node.js 24 atau lebih baru. Dari folder proyek, jalankan `npm ci`, `npm run build`, lalu `npm start`. Buka `http://127.0.0.1:3001`.

Untuk pengembangan dengan pembaruan langsung, buka dua terminal:

1. `npm run dev:api` untuk API di `127.0.0.1:3001`.
2. `npm run dev` untuk antarmuka. Buka alamat lokal yang ditampilkan Vite.

Daftarkan akun dengan peran tenaga ahli atau asisten tenaga ahli. Kode awal `TOP` dapat diubah dari profil dan berlaku untuk akun yang sedang masuk.

## Pemberkasan bulanan

1. Setelah daftar, isi **Data Kontrak** dengan profil pribadi, masa kontrak, dan data Resume. Isian ini dipakai ulang pada dokumen sesuai perannya. Unggah SPK dan KAK untuk disertakan di setiap paket.
2. Di **Paket Bulanan**, pilih LS atau UP, bulan laporan, rentang layanan, dan ukuran kertas. Isi nomor resmi sekali untuk seluruh paket. Surat Penyerahan dan Kwitansi dapat memakai nomor urut, pola template, kode pribadi, dan tanggal surat.
3. Tambahkan lampiran yang berlaku untuk bulan tersebut, seperti laporan bulanan, SPBy atau SPP-LS. Lihat tabel untuk menemukan isian yang kosong, nomor yang perlu dicocokkan, dan lampiran yang tersedia.
4. Buka preview PDF untuk tiap dokumen aktif dan tandai sudah diperiksa. Unduh dokumen satu per satu dalam Word atau PDF, atau unduh ZIP lengkap dengan lembar Excel dan lampiran yang tersimpan.
5. Di **Template Berkas**, simpan pilihan dokumen, judul, paragraf pembuka, ukuran kertas per dokumen, dan seri nomor sendiri untuk LS atau UP. Gunakan **Simulasi TOP** untuk mencoba pola Juli dengan data fiktif.

[Panduan review format](docs/review-format-paket.md) menjelaskan batas pemeriksaan nomor, perbedaan berkas LS dan UP, serta temuan dari contoh Juli. Cocokkan draf dengan rujukan resmi sebelum diajukan.

### Arsip Dokumen

1. Pilih periode, lalu tambahkan berkas. Isi nomor utama dan nomor rujukan di kolom terpisah. Entri bisa disimpan sebelum nomor atau jenis dokumen diketahui.
2. Lampirkan satu file per entri jika diperlukan. Ukuran maksimal 8 MiB. Format yang diterima mencakup PDF, Word, Excel, PNG, dan JPEG.
3. Gunakan pencarian nomor dan checklist panduan untuk melihat berkas yang sudah dicatat atau masih perlu verifikasi. Ekspor CSV berisi rekap periode yang dipilih.

Saat mengimpor CSV ke Excel, pilih tipe **Teks** untuk kolom nomor agar nol di awal tetap terbaca.

## Review

Jalankan `npm test` dan `npm run build`. Lihat [panduan review MVP](docs/review-mvp.md) untuk cakupan dan pemeriksaan manual.

Folder `Bulan 7` berisi sumber lokal dan dikecualikan dari Git. Database lokal juga dikecualikan.

[Acuan antarmuka](docs/standar-antarmuka.md) dan [lisensi aset](THIRD_PARTY_NOTICES.md) tersedia untuk review.
