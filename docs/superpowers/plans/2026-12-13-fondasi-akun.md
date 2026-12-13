# Fondasi Akun Tasta Implementation Plan

> **For agentic workers:** Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Tenaga ahli dan asisten memiliki ruang kerja pribadi serta kode nomor surat per akun.

**Architecture:** React memakai API satu origin. API menetapkan identitas dari sesi server dan membatasi operasi profil ke akun sesi itu. SQLite menyimpan akun dan sesi.

**Tech Stack:** JavaScript, React, Vite, Node.js 24, SQLite.

## Batas pekerjaan

- Role `tenaga_ahli` dan `asisten_ta` sama-sama mendapat izin atas profil sendiri.
- `TOP` adalah nilai awal kode per akun. Perubahan kode tidak menulis ulang arsip surat ketika modul arsip tersedia.
- Contoh dokumen asli dan database lokal dikecualikan dari Git.

## Implementasi dan review

- [x] Backend. Tulis pengujian API untuk akses tanpa sesi, dua akun terpisah, perubahan kode, dan logout. Implementasikan register, login, logout, serta baca dan ubah profil pribadi.
- [x] Frontend. Hubungkan formulir register, login, dan pengaturan kode ke API. Verifikasi status loading, error, dan logout.
- [x] QA. Uji dengan dua akun dan pastikan perubahan kode satu akun tidak muncul pada akun lain. Jalankan `npm test` dan `npm run build`, lalu gunakan `docs/review.md` untuk review PR.
