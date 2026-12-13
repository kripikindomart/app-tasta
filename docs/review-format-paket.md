# Review format paket administrasi bulanan

## Status dan ruang lingkup

Dokumen ini merangkum hal yang perlu diverifikasi sebelum generator paket dinyatakan sesuai. Referensi terlampir berisi data nyata, sedangkan implementasi dan pengujian harus memakai profil, nomor, tanggal, rekening, identitas pajak, dan nominal sintetis. Catatan ini bukan sertifikasi BPK dan tidak menyatakan bahwa isi scan asli telah tervalidasi.

## Perbedaan pola nomor

Referensi Juli menggunakan kode dokumen Surat Penyerahan `SPPK` dan Kwitansi `KW`, disertai kode personel yang disamarkan. Referensi lama menggunakan `P1` untuk Surat Penyerahan dan `BM` untuk Kwitansi. Generator tidak boleh menganggap salah satu pola berlaku universal.

Pola nomor harus disimpan sebagai konfigurasi per jenis dokumen dan profil/personel, dengan komponen terpisah untuk urutan, kode dokumen, kode personel atau unit, bulan Romawi, dan tahun. Nomor resmi organisasi, nomor milik personel, dan nomor dokumen yang hanya dirujuk tidak boleh diperlakukan sebagai satu sumber nomor.

Invoice pada referensi juga menunjukkan potensi ketidaksesuaian antara bulan pada nomor dan tanggal dokumen. Sistem harus menampilkan peringatan, bukan memperbaikinya secara diam-diam.

## Peringatan duplikasi BAPEM

Dua salinan BAPEM terlampir memakai nomor yang sama dan menggambarkan peristiwa yang sama, tetapi mencantumkan bulan tanggal SPK yang berbeda. Kondisi ini harus diperlakukan sebagai konflik referensi yang memerlukan rekonsiliasi manusia.

Pemeriksaan otomatis dapat mendeteksi nomor duplikat dan perbedaan metadata rujukan. Sistem tidak boleh memilih salah satu salinan sebagai benar hanya berdasarkan nama file, urutan nomor, atau waktu modifikasi.

## Dokumen dasar dan dokumen bulanan

KAK dan SPK merupakan dokumen dasar yang dipakai kembali selama masa kontrak. Nomor, tanggal, periode, dan data pihak pada dokumen bulanan harus merujuk snapshot dokumen dasar yang telah dipilih pengguna. Dokumen dasar tidak dibuat ulang sebagai nomor bulanan.

Paket bulanan sekurang-kurangnya dapat memuat:

- laporan pekerjaan bulanan;
- Surat Penyerahan dan Permohonan Pemeriksaan;
- BAPEM;
- BAST atau BASER;
- Invoice;
- Kwitansi;
- Berita Acara Pembayaran;
- Resume Kontrak;
- SPTJM;
- Nota Dinas laporan dan verifikasi;
- bukti rekening dan identitas pajak sebagai unggahan terbatas;
- dokumen persetujuan atau perpajakan yang berlaku pada kasus tersebut.

Cabang UP dan LS harus dibedakan. Paket UP menggunakan SPBy dan dapat memerlukan berita acara penyerahan hasil pekerjaan. Paket LS menggunakan SPP-LS. Kehadiran dokumen pada satu cabang tidak membuktikan bahwa dokumen tersebut wajib pada cabang lain. Dokumen termin, laporan awal/antara/akhir, pajak, dan persetujuan tertentu tetap bersifat kondisional.

## Ukuran halaman

Referensi memakai beberapa ukuran halaman. Generator harus menetapkan ukuran per dokumen dan mempertahankannya saat preview serta ekspor:

- A4 sekitar `210 × 297 mm`;
- F4/Folio sekitar `216 × 330 mm`;
- Legal sekitar `216 × 356 mm`;
- Letter sekitar `216 × 279 mm`.

Satu paket dapat berisi halaman portrait dan landscape. Ukuran global untuk seluruh ZIP tidak memadai.

## Preview dan pemeriksaan sebelum ZIP

Pengguna harus dapat melihat preview setiap dokumen sebelum ZIP dibuat. Preview perlu menampilkan nama dokumen, ukuran halaman, nomor sendiri, nomor rujukan, tanggal dokumen, periode layanan, periode kontrak, pihak penandatangan, serta status data yang belum lengkap atau berkonflik.

Pemeriksaan otomatis sebelum ekspor setidaknya mencakup:

- kelengkapan dokumen wajib sesuai cabang UP atau LS;
- field wajib yang kosong;
- nomor sendiri yang hilang atau duplikat;
- konsistensi kode bulan dengan tanggal, tanpa koreksi otomatis;
- konsistensi nomor dan tanggal SPK, BAST/BASER, BAPEM, dan dokumen pendahulu;
- pemisahan periode layanan dari periode kontrak;
- dokumen kondisional yang belum diberi alasan penyertaan atau pengecualian;
- konflik antarsalinan yang memerlukan keputusan pengguna.

Pemeriksaan tersebut hanya memvalidasi data terstruktur dan relasi yang dimasukkan ke sistem. Pemeriksaan tidak membuktikan bahwa isi scan asli benar, lengkap, autentik, telah disetujui, atau sesuai hasil pemeriksaan pejabat. Scan tanpa teks yang dapat diekstrak tetap memerlukan review visual manusia.

## Simulasi TOP sintetis

Simulasi memakai identitas, kode TOP, nomor urut, tahun, nilai, rekening, dan identitas pajak buatan. Kode dokumen umum seperti `SPPK`, `KW`, `INV`, `BAPEM`, `BASER`, dan `BAP` boleh dipakai untuk menguji format, tetapi tidak boleh digabungkan dengan kode personel, urutan, atau data pribadi dari PDF terlampir.

Simulasi akan dipakai untuk memverifikasi:

- pembentukan pola nomor yang dapat dikonfigurasi;
- perbedaan cabang UP dan LS;
- penggunaan ulang KAK dan SPK sebagai rujukan;
- rantai nomor dokumen bulanan;
- deteksi duplikat dan konflik tanggal rujukan;
- ukuran halaman dan preview per dokumen;
- blokir ekspor saat data wajib belum lengkap;
- pembuatan ZIP hanya setelah review pengguna.

Butir di atas adalah rencana dan kriteria verifikasi. Catatan ini tidak menyatakan bahwa generator, preview, validasi, atau ZIP telah selesai atau telah lulus pengujian.
