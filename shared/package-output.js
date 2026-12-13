export const PAPER_SIZES = ['A4', 'F4', 'Legal', 'Letter'];
export const PACKAGE_OUTPUTS = [
  { key: 'jadwal', title: 'Jadwal dokumen bulanan' },
  { key: 'surat_penyerahan', title: 'Surat Penyerahan dan Permohonan Pemeriksaan' },
  { key: 'bapem', title: 'Berita Acara Pemeriksaan Hasil Pekerjaan' },
  { key: 'bast', title: 'Berita Acara Serah Terima Pekerjaan' },
  { key: 'nd_laporan', title: 'Nota Dinas Laporan Serah Terima PPK–KPA' },
  { key: 'ba_penyerahan', title: 'Berita Acara Penyerahan PPK–KPA', flows: ['UP'] },
  { key: 'bap', title: 'Berita Acara Pembayaran' },
  { key: 'kwitansi', title: 'Kwitansi' },
  { key: 'invoice', title: 'Invoice' },
  { key: 'resume_kontrak', title: 'Resume Kontrak' },
  { key: 'sptjm', title: 'Surat Pernyataan Tanggung Jawab Mutlak' },
  { key: 'nd_verifikasi', title: 'Nota Dinas Permohonan Verifikasi' },
  { key: 'nd_pengantar', title: 'Nota Dinas Pengantar Persetujuan' },
  { key: 'nota_persetujuan', title: 'Nota Persetujuan Penandatanganan SPM' },
  { key: 'lembar_pengujian', title: 'Lembar Pengujian Tenaga Ahli' },
];

export const PACKAGE_SOURCES = [
  { key: 'spk', title: 'Scan SPK' },
  { key: 'kak', title: 'Scan KAK' },
  { key: 'summary_report', title: 'Summary Report' },
  { key: 'laporan_bulanan', title: 'Laporan bulanan' },
  { key: 'rekening_npwp', title: 'Salinan rekening dan NPWP' },
  { key: 'spby_scan', title: 'Scan SPBy', flows: ['UP'] },
  { key: 'spp_ls_scan', title: 'Scan SPP-LS', flows: ['LS'] },
];

export function packageOutputsForFlow(flow) {
  return PACKAGE_OUTPUTS.filter(({ flows }) => !flows || flows.includes(flow));
}

export function packageSourcesForFlow(flow) {
  return PACKAGE_SOURCES.filter(({ flows }) => !flows || flows.includes(flow));
}
