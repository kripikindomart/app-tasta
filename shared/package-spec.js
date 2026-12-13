export const PACKAGE_DOCUMENTS = [
  { key: 'surat_penyerahan', label: 'Surat Penyerahan dan Permohonan Pemeriksaan', owner: 'sendiri', series: 'P1' },
  { key: 'bapem', label: 'Berita Acara Pemeriksaan Hasil Pekerjaan', owner: 'resmi' },
  { key: 'bast', label: 'Berita Acara Serah Terima', owner: 'resmi' },
  { key: 'nd_laporan', label: 'Nota Dinas Laporan Serah Terima PPK–KPA', owner: 'resmi' },
  { key: 'nd_pengantar', label: 'Nota Dinas Pengantar Persetujuan', owner: 'resmi' },
  { key: 'nd_kpa_pphp', label: 'Nota Dinas KPA ke PPHP', owner: 'referensi' },
  { key: 'ba_penyerahan', label: 'Berita Acara Penyerahan PPK–KPA', owner: 'resmi', flows: ['UP'] },
  { key: 'bap', label: 'Berita Acara Pembayaran', owner: 'resmi' },
  { key: 'sptjm', label: 'Surat Pernyataan Tanggung Jawab Mutlak', owner: 'resmi' },
  { key: 'kwitansi', label: 'Kwitansi', owner: 'sendiri', series: 'BM' },
  { key: 'invoice', label: 'Invoice', owner: 'sendiri' },
  { key: 'nd_verifikasi', label: 'Nota Dinas Permohonan Verifikasi', owner: 'resmi' },
  { key: 'lembar_pengujian', label: 'Lembar Pengujian Tenaga Ahli', owner: 'resmi' },
  { key: 'nota_persetujuan', label: 'Nota Persetujuan Penandatanganan SPM', owner: 'resmi' },
  { key: 'spp_ls', label: 'SPP-LS', owner: 'referensi', flows: ['LS'] },
  { key: 'spby', label: 'Surat Perintah Bayar', owner: 'referensi', flows: ['UP'] },
  { key: 'spm', label: 'SPM', owner: 'referensi', flows: ['LS'] },
  { key: 'dipa', label: 'DIPA', owner: 'referensi' },
  { key: 'spmk', label: 'Surat Perintah Mulai Kerja', owner: 'referensi' },
];

export function packageDocumentsForFlow(flow) {
  return PACKAGE_DOCUMENTS.filter(({ flows }) => !flows || flows.includes(flow));
}
