# Panduan review MVP Tasta

Gunakan akun TA dan asisten TA yang terpisah. Review PR ini mencakup login, profil, kode nomor surat per akun, dan isolasi akses. Gunakan data fiktif untuk semua skenario.

## Matriks akses

| Tindakan | TA | Asisten TA | Tanpa sesi |
| --- | --- | --- | --- |
| Melihat dan memperbarui profil serta kode TOP | Milik sendiri | Milik sendiri | Ditolak |
| Membuka data akun lain | Ditolak | Ditolak | Ditolak |

## Checklist review

- [ ] Buat dua akun fiktif dengan kode TOP berbeda. Ubah kode TOP satu akun dan pastikan kode akun lain tetap sama.
- [ ] Buka aplikasi tanpa sesi, masuk, lalu keluar. Setelah keluar, API profil harus menolak akses dan antarmuka harus kembali ke halaman masuk.
- [ ] Muat ulang halaman saat masuk. Profil masih tampil dan kode terakhir tetap tersimpan.
- [ ] Buka profil akun A di dua tab. Pindah ke akun B dari tab kedua, lalu coba simpan kode dari tab pertama. Permintaan ditolak dan kode akun B tetap sama. Lakukan pemeriksaan yang sama untuk tombol keluar.

## Pemeriksaan untuk fitur arsip berikutnya

- [ ] Isi register dan checklist dari kedua akun. Verifikasi pembatasan kepemilikan pada daftar, pencarian, halaman detail, dan setiap operasi tulis. Pastikan pemeriksaan berlaku di sisi server, termasuk saat detail dibuka lewat tautan langsung.
- [ ] Masukkan nomor surat fiktif `001/TA-A/07/2026`. Pastikan nol awal, kapitalisasi, dan tanda baca tetap sama setelah disimpan, dicari, dan ditampilkan kembali. Periksa bahwa dua penerbit dapat menggunakan nomor yang sama.
- [ ] Catat asal dan tanggal penerimaan. Bila surat memuat beberapa nomor rujukan, pastikan setiap rujukan terlihat terpisah dari nomor surat utama dan dapat dilacak ke sumbernya.
- [ ] Masukkan nomor yang baru diterima lewat pesan. Simpan sumbernya, biarkan jenis dokumen kosong bila belum diketahui, dan periksa bahwa statusnya tetap **Perlu verifikasi** sampai bukti pendukung dikonfirmasi.
- [ ] Periksa bahwa checklist mengikuti periode yang dipilih. Tautkan dokumen fiktif yang datang belakangan ke bulan yang benar dan pastikan periode sebelumnya tetap dapat dibuka.

## Unggahan privat di tahap berikutnya

Simpan lampiran di penyimpanan privat. Tetapkan kepemilikan dari sesi pengguna dan periksa kepemilikan di server pada setiap unggah, unduh, dan hapus. Jika server menggunakan URL bertanda tangan, terbitkan URL berumur pendek setelah pemeriksaan akses. Batasi ukuran dan jenis file serta periksa isinya sebelum disajikan. Gunakan lampiran fiktif untuk pengujian dan review. Simpan dokumen asli dan data pribadi di luar repo, issue, dan pull request.
