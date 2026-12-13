import { writeWorkbook } from './workbook-xlsx.js';

const contractChecklist = [
  'Nota Dinas KAPK ke PPK', 'Nota Dinas PPK ke Pejabat Pengadaan',
  'HPS', 'KAK', 'Summary Report', 'BA Evaluasi Penawaran', 'BA Hasil Pemilihan',
  'Nota Dinas Proses Pengadaan', 'SPPBJ', 'SPK',
];
const paymentChecklist = [
  ['surat_penyerahan', 'Surat Penyerahan Pekerjaan'],
  ['bast', 'Berita Acara Serah Terima'],
  ['invoice', 'Invoice'],
  ['kwitansi', 'Kwitansi'],
  ['bap', 'Berita Acara Pembayaran'],
  ['', 'Resume Kontrak'],
  ['', 'Salinan rekening'],
  ['', 'Salinan NPWP'],
  ['sptjm', 'SPTJM tenaga ahli'],
  ['nd_verifikasi', 'Nota Dinas Permohonan Verifikasi'],
  ['nd_pengantar', 'Nota Dinas Pengantar Persetujuan'],
  ['nota_persetujuan', 'Nota Persetujuan Penandatanganan SPM'],
];
const reviewItems = [
  ['SSP', 'Periksa bila berlaku'],
  ['Faktur pajak', 'Periksa bila berlaku'],
  ['Laporan Pendahuluan / Antara / Akhir', 'Ikuti termin kontrak dan tanda * pada lembar asli'],
  ['Pagu DIPA', 'Cocokkan referensi dan pagu dengan dokumen resmi'],
];

export function buildWorkbook(context, sources) {
  const { profile, numbers, documentDates, formatDate, month, monthLabel, flow } = context;
  const sheets = [];
  function makeSheet(name, columns, rows) {
    sheets.push({ name, columns, rows });
  }
  const range = formatDate(context.periodStart) + ' sampai ' + formatDate(context.periodEnd);
  makeSheet('Data paket', [['Isian', 35], ['Nilai', 78]], [
    ['Status dokumen', 'Draf untuk diperiksa'],
    ['Bulan laporan', monthLabel], ['Periode layanan', range], ['Jalur', flow],
    ['Nama', profile.name], ['Jabatan', profile.position], ['Instansi', profile.organization],
    ['Pekerjaan', profile.project], ['Nomor SPK', profile.contractNumber],
    ['Tanggal SPK', formatDate(profile.contractDate)],
    ['Periode kontrak', formatDate(profile.contractStart) + ' sampai ' + formatDate(profile.contractEnd)],
    ['Kode nomor sendiri', context.numberCode], ['Nominal tagihan', context.paymentAmount],
  ]);

  makeSheet('Jadwal', [['Dokumen', 56], ['Tanggal', 26], ['Nomor', 42], ['Sumber', 28]], [
    ['Surat Perintah Kerja', formatDate(profile.contractDate), profile.contractNumber, 'Kontrak awal'],
    ...context.documents.map(({ key, label, owner }) => [
      label, documentDates[key] ? formatDate(documentDates[key]) : '', numbers[key],
      { sendiri: 'Nomor sendiri', resmi: 'Nomor dari penerbit', referensi: 'Dokumen rujukan' }[owner],
    ]),
  ]);

  const checklistRows = contractChecklist.map((label) => {
    const key = label === 'SPK' ? 'spk' : label === 'KAK' ? 'kak' : '';
    return ['Kontrak dan pengadaan', label, label === 'SPK' ? profile.contractNumber : '',
      key ? (sources[key] ? 'Scan terlampir' : 'Scan belum diunggah') : 'Periksa sesuai kontrak', ''];
  });
  const paymentRows = flow === 'UP'
    ? [...paymentChecklist, ['ba_penyerahan', 'BA Penyerahan Hasil Pekerjaan PPK–KPA (BAPP)']]
    : paymentChecklist;
  for (const [key, label] of paymentRows) {
    checklistRows.push(['Pembayaran', label, numbers[key] || '',
      key && numbers[key] ? 'Nomor terisi, periksa berkas' : 'Periksa berkas atau draf', '']);
  }
  for (const [label, condition] of reviewItems) {
    checklistRows.push(['Keabsahan', label, label === 'Pagu DIPA' ? numbers.dipa : '', condition, '']);
  }
  checklistRows.push(flow === 'LS'
    ? ['Keabsahan', 'SPP-LS', numbers.spp_ls, 'Cocokkan dengan dokumen resmi', '']
    : ['Keabsahan', 'Surat Perintah Bayar (SPBy)', numbers.spby, 'Cocokkan dengan SPBy asli', '']);
  makeSheet('Checklist ' + flow, [
    ['Kelompok', 22], ['Berkas yang diperiksa', 64], ['Nomor', 36],
    ['Panduan pemeriksaan', 57], ['Hasil verifikasi', 24],
  ], checklistRows);

  makeSheet('Lembar Pengujian ' + flow, [['Isian', 40], ['Nilai', 78]], [
    ['Nomor Lembar Pengujian', numbers.lembar_pengujian],
    ['Tanggal', documentDates.lembar_pengujian ? formatDate(documentDates.lembar_pengujian) : ''],
    ['Nomor ND Permohonan Verifikasi', numbers.nd_verifikasi],
    ['Nomor ND Pengantar Persetujuan', numbers.nd_pengantar],
    ['Nomor DIPA', numbers.dipa],
    flow === 'LS' ? ['Nomor SPP-LS', numbers.spp_ls] : ['Nomor SPBy', numbers.spby],
    ['Pekerjaan', profile.project], ['Nama', profile.name], ['Periode layanan', range],
    ['Daftar berkas', 'Checklist ' + flow],
  ]);

  const noteColumns = [['Isian', 36], ['Nilai', 78]];
  const noteRows = [
    ['Periode layanan', range], ['Pekerjaan', profile.project], ['Nama', profile.name],
    ['Nomor SPK', profile.contractNumber], ['Nomor DIPA', numbers.dipa],
    ['Jalur', flow], ['Nomor ' + (flow === 'LS' ? 'SPP-LS' : 'SPBy'), flow === 'LS' ? numbers.spp_ls : numbers.spby],
    ['Nominal tagihan', context.paymentAmount],
  ];
  makeSheet('ND Pengantar', noteColumns, [
    ['Nomor nota dinas', numbers.nd_pengantar], ['Tanggal', formatDate(documentDates.nd_pengantar)],
    ['Dari PPK', profile.ppk], ['Kepada KPA', profile.kpa],
    ['Nomor nota persetujuan', numbers.nota_persetujuan], ...noteRows,
    ['Tanda tangan', ''],
  ]);
  makeSheet('Nota Persetujuan', noteColumns, [
    ['Nomor nota persetujuan', numbers.nota_persetujuan],
    ['Tanggal', formatDate(documentDates.nota_persetujuan)],
    ['Nomor ND pengantar', numbers.nd_pengantar], ['KPA', profile.kpa],
    ...noteRows, ['Persetujuan / tanda tangan', ''],
  ]);
  const year = Number(month.slice(0, 4));
  const monthNumber = Number(month.slice(5, 7));
  const start = new Date(month + '-01T00:00:00Z');
  const last = new Date(start);
  last.setUTCFullYear(year, monthNumber, 0);
  const attendance = Array.from({ length: last.getUTCDate() }, (_, index) => (
    month + '-' + String(index + 1).padStart(2, '0')
  )).filter((date) => date >= context.periodStart && date <= context.periodEnd)
    .map((date) => [formatDate(date), profile.name, '', '', '']);
  makeSheet('Absensi', [
    ['Tanggal', 28], ['Nama', 35], ['Kehadiran', 20], ['Catatan', 52], ['Paraf', 22],
  ], attendance);
  return writeWorkbook({ title: 'Draf Pemberkasan ' + flow + ' ' + monthLabel, sheets });
}
