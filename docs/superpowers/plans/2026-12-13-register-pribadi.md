# Register Pribadi Tasta Implementation Plan

**Tujuan** — Tenaga ahli dan asisten memakai akun sendiri untuk mencatat, mencari, melampirkan, dan mengekspor berkas tiap bulan.

**Arsitektur** — API membatasi daftar, perubahan, dan lampiran berdasarkan sesi. React mengelola periode, register, dan checklist. SQLite menyimpan metadata serta satu lampiran privat per entri.

## Pekerjaan

- [x] Backend mencakup register, pencarian nomor utama dan rujukan, serta lampiran privat.
- [x] Frontend mencakup pemilihan periode, formulir, pencarian, checklist, dan ekspor CSV bulanan.
- [x] QA mengunci isolasi dua akun, alur berkas, dan kecocokan UI dengan API.
- [x] Integrasi memastikan hasil build bisa dijalankan dari satu server lokal dan pekerjaan bisa direview di GitHub.

## Keputusan produk

- Tipe dokumen membantu pengguna mengingat fungsi masing-masing berkas. Checklist adalah panduan, dengan kelengkapan berdasarkan data yang dicatat pengguna.
- Nomor dokumen dan nomor rujukan adalah teks. Kode akun membantu penomoran manual dan tidak mengganti nomor yang sudah tercatat.
- Pengguna dapat menyimpan entri walau jenis atau nomor belum tersedia. Status verifikasi ditentukan pengguna.
- Ekspor awal berupa rekap CSV. Template asli Word dan Excel tetap menjadi bahan referensi.
- File contoh dan database nyata tetap di luar Git dan build.
