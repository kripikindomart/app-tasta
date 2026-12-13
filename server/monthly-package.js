import { basename, extname } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { packageDocumentsForFlow } from '../shared/package-spec.js';
import { packageOutputsForFlow, packageSourcesForFlow, PAPER_SIZES } from '../shared/package-output.js';
import { buildWordFiles, wordPathForKey } from './monthly-word.js';
import { renderMonthlyPdf } from './monthly-pdf.js';
import { buildWorkbook } from './monthly-workbook.js';

const romanMonths = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
const dateFormat = new Intl.DateTimeFormat('id-ID', {
  dateStyle: 'long',
  timeZone: 'UTC',
});
const monthFormat = new Intl.DateTimeFormat('id-ID', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

function invalid(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

function textValue(value, max, label) {
  if (value === undefined) return '';
  if (typeof value !== 'string' || value.length > max || !value.isWellFormed()
    || /[\u0000-\u001f\u007f\ufffe\uffff]/u.test(value)) {
    throw invalid(label + ' tidak valid.');
  }
  return value;
}

function dateValue(value, label) {
  if (typeof value !== 'string' || !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw invalid('Isi ' + label + ' dengan tanggal yang valid.');
  }
  const date = new Date(value + 'T00:00:00Z');
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw invalid('Isi ' + label + ' dengan tanggal yang valid.');
  }
  return value;
}

function valueMap(value, allowedKeys) {
  if (value === undefined) return {};
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || Object.keys(value).some((key) => !allowedKeys.has(key))) {
    throw invalid('Isian nomor atau tanggal dokumen tidak sesuai dengan jalur pembayaran.');
  }
  return value;
}

function formatDate(value) {
  return value ? dateFormat.format(new Date(value + 'T00:00:00Z')) : '—';
}

const demoProfile = {
  name: 'Personel Simulasi', position: 'Tenaga Ahli', organization: 'Instansi Simulasi',
  contractNumber: '001/SPK/SIMULASI/2026', contractDate: '2026-05-04',
  contractStart: '2026-05-05', contractEnd: '2026-11-30',
  project: 'Jasa Konsultan Simulasi Bidang Perizinan', ppk: 'PPK Simulasi', kpa: 'KPA Simulasi',
};
const resumeKeys = [
  'contractValue', 'contractPaymentTerms', 'budgetAccount', 'address', 'bankName',
  'bankAccount', 'taxNumber', 'workVolume', 'terms',
];

function checkOwnNumber(value, sequence, series, code, roman, year) {
  if (!value) return [];
  const segments = value.trim().split('/').map((segment) => segment.trim().toUpperCase());
  if (segments.length !== 5 || !/^\d+$/.test(segments[0])) {
    return ['Susunan nomor sendiri berbeda dari format urut/kode surat/kode pribadi/bulan/tahun.'];
  }
  const errors = [];
  if (sequence && segments[0] !== sequence) errors.push('Nomor urut dalam nomor sendiri berbeda dengan isian urut.');
  if (segments[1] !== series.toUpperCase()) errors.push('Kode surat berbeda dari pola template aktif (' + series + ').');
  if (code && segments[2] !== code.toUpperCase()) errors.push('Kode pribadi pada nomor berbeda dari kode akun (' + code + ').');
  if (segments[3] !== roman || segments[4] !== year) errors.push('Bulan Romawi atau tahun berbeda dari tanggal dokumen.');
  return errors;
}

export function buildPackageContext({ profile = {}, user, request, templates = [] }) {
  const { month, flow } = request;
  if (typeof month !== 'string' || !/^(?!0000)\d{4}-(?:0[1-9]|1[0-2])$/.test(month)) {
    throw invalid('Pilih bulan laporan yang valid.');
  }
  if (flow !== 'LS' && flow !== 'UP') throw invalid('Pilih jalur LS atau UP.');
  const paper = request.paper ?? 'A4';
  if (!PAPER_SIZES.includes(paper)) throw invalid('Pilih ukuran kertas yang tersedia.');
  const format = request.format ?? 'docx';
  if (!['docx', 'pdf', 'both'].includes(format)) throw invalid('Pilih format Word, PDF, atau keduanya.');
  if (request.demo === true) profile = demoProfile;
  const periodStart = dateValue(request.periodStart, 'awal periode');
  const periodEnd = dateValue(request.periodEnd, 'akhir periode');
  const documentDate = dateValue(request.documentDate, 'tanggal surat');
  if (periodStart > periodEnd) throw invalid('Awal periode harus sebelum atau sama dengan akhir periode.');

  const templatesByKey = new Map(templates.map((item) => [item.key, item]));
  const outputs = packageOutputsForFlow(flow).map((output) => {
    const selected = templatesByKey.get(output.key);
    return {
      ...output,
      title: selected?.title || output.title,
      titleOverride: Boolean(selected?.title && selected.title !== output.title),
      enabled: selected?.enabled !== false,
      paper: selected?.paper || paper,
      openingText: selected?.openingText || '',
      numberSeries: selected?.numberSeries || '',
    };
  });
  const paperByKey = Object.fromEntries(outputs.map((output) => [output.key, output.paper]));
  const documents = packageDocumentsForFlow(flow).map((document) => {
    const configured = templatesByKey.get(document.key);
    const demoSeries = request.demo === true && { surat_penyerahan: 'SPPK', kwitansi: 'KW' }[document.key];
    return {
      ...document,
      label: configured?.title || document.label,
      series: demoSeries || configured?.numberSeries || document.series,
    };
  });
  const keys = new Set(documents.map(({ key }) => key));
  const seriesKeys = new Set(documents.filter(({ series }) => series).map(({ key }) => key));
  const entries = valueMap(request.numbers, keys);
  const dates = valueMap(request.documentDates, keys);
  const sequences = valueMap(request.sequences, seriesKeys);
  const numbers = {};
  const documentDates = {};
  const numberChecks = {};
  const numberCode = request.demo === true ? 'TOP' : user.numberCode;
  for (const { key, label, owner, series } of documents) {
    const customDate = dates[key] === undefined || dates[key] === ''
      ? ''
      : dateValue(dates[key], 'tanggal ' + label);
    const signingDate = customDate || documentDate;
    documentDates[key] = customDate || (owner === 'referensi' ? '' : documentDate);
    let number = textValue(entries[key], 160, 'Nomor ' + label);
    const sequence = textValue(sequences[key], 16, 'Nomor urut ' + label);
    if (sequence && !/^\d{1,16}$/.test(sequence)) throw invalid('Nomor urut harus berupa angka.');
    const monthRoman = romanMonths[Number(signingDate.slice(5, 7)) - 1];
    const year = signingDate.slice(0, 4);
    if (!number.trim() && series && sequence && numberCode) {
      number = [sequence, series, numberCode, monthRoman, year].join('/');
    }
    numbers[key] = number.trim() ? number : '';
    if (series) numberChecks[key] = checkOwnNumber(numbers[key], sequence, series, numberCode, monthRoman, year);
    if (key === 'invoice') {
      const invoice = /^\d+\s*\/\s*INV\s*\/\s*([IVX]+)\s*\/\s*(\d{4})$/i.exec(number.trim());
      if (invoice && (invoice[1].toUpperCase() !== monthRoman || invoice[2] !== year)) {
        numberChecks.invoice = ['Bulan Romawi atau tahun pada pola invoice berbeda dari tanggal dokumen.'];
      }
    }
  }

  const cleanProfile = Object.fromEntries(
    ['name', 'position', 'organization', 'contractNumber', 'contractDate', 'contractStart', 'contractEnd', 'project', 'ppk', 'kpa']
      .map((key) => [key, textValue(profile[key], 250, 'Data profil')]),
  );
  const resumeInput = valueMap(request.resume, new Set(resumeKeys));
  const resume = Object.fromEntries(resumeKeys.map((key) => {
    const value = request.demo === true ? undefined : resumeInput[key] ?? profile[key];
    const normalized = typeof value === 'string' ? value.replace(/[\r\n\t]+/g, ' ') : value;
    return [key, textValue(normalized, 600, 'Isian Resume Kontrak')];
  }));
  const missing = [];
  for (const [key, label] of Object.entries({
    name: 'nama', position: 'jabatan', organization: 'instansi', contractNumber: 'nomor SPK',
    contractDate: 'tanggal SPK', contractStart: 'awal kontrak', contractEnd: 'akhir kontrak',
    project: 'pekerjaan', ppk: 'nama PPK', kpa: 'nama KPA',
  })) {
    if (!cleanProfile[key].trim()) missing.push('Lengkapi ' + label + ' di Data Kontrak.');
  }
  if (cleanProfile.contractStart && periodStart < cleanProfile.contractStart
    || cleanProfile.contractEnd && periodEnd > cleanProfile.contractEnd) {
    missing.push('Rentang laporan berada di luar rentang kontrak. Periksa kedua tanggal.');
  }
  for (const { key, label } of documents) {
    if (!numbers[key]) missing.push('Nomor belum diisi: ' + label + '.');
  }
  const paymentAmount = textValue(request.paymentAmount, 100, 'Nominal tagihan');
  if (!paymentAmount.trim()) missing.push('Isi nominal tagihan bila digunakan.');
  return {
    profile: cleanProfile, month, monthLabel: monthFormat.format(new Date(month + '-01T00:00:00Z')),
    flow, periodStart, periodEnd, documentDate, numbers, documentDates, documents,
    paymentAmount, numberCode, numberChecks, missing, formatDate, resume,
    paper, format, templates: outputs, paperByKey, demo: request.demo === true,
  };
}

const sourceNames = {
  spk: 'SPK', kak: 'KAK', summary_report: 'Summary-Report', laporan_bulanan: 'Laporan-Bulanan',
  rekening_npwp: 'Rekening-NPWP', spby_scan: 'SPBy', spp_ls_scan: 'SPP-LS',
};

export async function buildPackageDocument({ profile, user, request, templates, key, format }) {
  const context = buildPackageContext({ profile, user, request, templates });
  const document = context.templates.find((item) => item.key === key && item.enabled);
  if (!document || !['docx', 'pdf'].includes(format)) throw invalid('Dokumen atau format unduhan tidak tersedia.');
  const name = wordPathForKey(key);
  const docx = (await buildWordFiles(context, [key]))[name];
  return format === 'docx'
    ? { name: basename(name), content: docx }
    : { name: basename(name, '.docx') + '.pdf', content: await renderMonthlyPdf(docx, document.paper, document.title) };
}

export async function buildMonthlyPackage({ profile, sources = {}, user, request, templates }) {
  const context = buildPackageContext({ profile, user, request, templates });
  if (context.demo) sources = {};
  const scans = {};
  for (const { key, title } of packageSourcesForFlow(context.flow)) {
    const label = sourceNames[key];
    const source = sources[key];
    if (!source) {
      context.missing.push('Lampiran belum diunggah: ' + title + '.');
      continue;
    }
    const suffix = extname(source.name).toLowerCase();
    const reportDocx = suffix === '.docx' && ['summary_report', 'laporan_bulanan'].includes(key);
    if (!reportDocx && !['.pdf', '.png', '.jpg', '.jpeg'].includes(suffix)) throw invalid('Jenis lampiran ' + label + ' tidak didukung.');
    scans[label + suffix] = [source.content, { level: 0 }];
  }
  const enabled = context.templates.filter(({ enabled }) => enabled);
  const [wordFiles, workbook] = await Promise.all([
    buildWordFiles(context, enabled.map(({ key }) => key)),
    buildWorkbook(context, sources),
  ]);
  const documentFiles = context.format === 'pdf' ? {} : wordFiles;
  if (context.format !== 'docx') {
    for (const output of enabled) {
      const path = wordPathForKey(output.key);
      const pdf = await renderMonthlyPdf(wordFiles[path], output.paper, output.title);
      documentFiles['PDF/' + basename(path, '.docx') + '.pdf'] = [pdf, { level: 0 }];
    }
  }
  const notes = [
    'DRAF BERKAS TASTA • ' + context.monthLabel + ' • ' + context.flow,
    'Periode layanan: ' + formatDate(context.periodStart) + ' sampai ' + formatDate(context.periodEnd),
    '',
    'Dokumen Word dan Excel mengikuti jenis dan hubungan berkas pada contoh. Periksa format instansi, nomor resmi, isian yang kosong, dan tanda tangan sebelum diajukan.',
    'Dokumen sumber SPK dan KAK disertakan sebagaimana diunggah. Nomor resmi tetap berasal dari penerbitnya.',
    '',
    ...context.missing.map((message) => '- ' + message),
    '',
    'Lihat lembar Checklist ' + context.flow + ' untuk berkas tambahan dan kondisi termin.',
    '',
  ].join('\r\n');
  const files = {
    ...documentFiles,
    ['Excel/Pemberkasan-' + context.flow + '.xlsx']: [workbook, { level: 0 }],
    'Periksa-sebelum-diajukan.txt': strToU8(notes),
  };
  if (Object.keys(scans).length) files.Lampiran = scans;
  return {
    name: 'Tasta-' + context.month + '-' + context.flow + '.zip',
    content: Buffer.from(zipSync(files, { level: 0 })),
  };
}
