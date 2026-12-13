# Review register dokumen Tasta

Gunakan akun TA dan asisten TA yang terpisah, dengan email, kode TOP, nomor surat, dan lampiran fiktif. Setiap pengguna mengelola arsipnya sendiri.

## Matriks akses

| Tindakan | TA | Asisten TA | Tanpa sesi |
| --- | --- | --- | --- |
| Buka dan ubah kode TOP | Milik sendiri | Milik sendiri | Ditolak |
| Cari, buat, ubah, dan hapus entri bulanan | Milik sendiri | Milik sendiri | Ditolak |
| Unggah, unduh, dan hapus lampiran | Milik sendiri | Milik sendiri | Ditolak |
| Akses data akun lain melalui tautan langsung | Ditolak | Ditolak | Ditolak |

## Checklist review browser

- [x] Buat akun TA dan asisten TA, lalu ubah kode TOP masing-masing. Keluar dan masuk kembali untuk memeriksa kode yang tersimpan.
- [x] Simpan nomor surat fiktif sebagai entri Juli, beserta penerbit dan nomor rujukan yang berbeda. Cari memakai nomor asli dan nomor rujukan.
- [x] Simpan entri dengan jenis kosong dan status **Perlu verifikasi**. Perbarui ke jenis BAST dan status **Terverifikasi**, lalu periksa hitungannya di checklist.
- [x] Unduh CSV Juli dan periksa bahwa nomor asli serta nomor rujukan tercantum. Beralih ke Agustus dan periksa daftar serta tombol ekspor.
- [x] Unggah PDF fiktif, unduh kembali, lalu hapus. Buka akun kedua dan periksa bahwa daftar Juli akun tersebut kosong.
- [x] Periksa register dan form pada lebar 390 px. Buka form dengan Enter, tutup dengan Escape, dan periksa bahwa fokus kembali ke tombol pemicu.

## Hasil verifikasi

- `npm test` lulus 16 uji. Uji HTTP mencakup akses dengan akun lain dan tanpa sesi, penolakan pembacaan dari tab dengan akun lama, lampiran 8 MiB dan penolakan satu byte di atasnya, serta pembukaan kembali database dengan lampiran yang tersimpan.
- `npm run build` berhasil. Checklist di atas dijalankan di Chromium headless pada build produksi dengan dua profil browser terisolasi dan database sementara di memori.

## Lampiran privat

Gunakan repositori, issue, dan pull request hanya untuk data fiktif. Pada penerapan dengan dokumen asli, lindungi database beserta cadangannya dan gunakan HTTPS. Jika penyimpanan lampiran dipindah ke object storage, pertahankan penyimpanan privat dan verifikasi kepemilikan saat menerbitkan tautan unduhan berumur pendek.
