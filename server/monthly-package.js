import { extname } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { packageDocumentsForFlow } from '../shared/package-spec.js';
import { buildWordFiles } from './monthly-word.js';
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

function packageContext(profile, user, request) {
  const { month, flow } = request;
  if (typeof month !== 'string' || !/^(?!0000)\d{4}-(?:0[1-9]|1[0-2])$/.test(month)) {
    throw invalid('Pilih bulan laporan yang valid.');
  }
  if (flow !== 'LS' && flow !== 'UP') throw invalid('Pilih jalur LS atau UP.');
  const periodStart = dateValue(request.periodStart, 'awal periode');
  const periodEnd = dateValue(request.periodEnd, 'akhir periode');
  const documentDate = dateValue(request.documentDate, 'tanggal surat');
  if (periodStart > periodEnd) throw invalid('Awal periode harus sebelum atau sama dengan akhir periode.');

  const documents = packageDocumentsForFlow(flow);
  const keys = new Set(documents.map(({ key }) => key));
  const seriesKeys = new Set(documents.filter(({ series }) => series).map(({ key }) => key));
  const entries = valueMap(request.numbers, keys);
  const dates = valueMap(request.documentDates, keys);
  const sequences = valueMap(request.sequences, seriesKeys);
  const numbers = {};
  const documentDates = {};
  const numberCode = user.numberCode;
  for (const { key, label, owner, series } of documents) {
    const customDate = dates[key] === undefined || dates[key] === ''
      ? ''
      : dateValue(dates[key], 'tanggal ' + label);
    const signingDate = customDate || documentDate;
    documentDates[key] = customDate || (owner === 'referensi' ? '' : documentDate);
    let number = textValue(entries[key], 160, 'Nomor ' + label);
    const sequence = textValue(sequences[key], 16, 'Nomor urut ' + label);
    if (sequence && !/^\d{1,16}$/.test(sequence)) throw invalid('Nomor urut harus berupa angka.');
    if (!number.trim() && series && sequence && numberCode) {
      const monthRoman = romanMonths[Number(signingDate.slice(5, 7)) - 1];
      number = [sequence, series, numberCode, monthRoman, signingDate.slice(0, 4)].join('/');
    }
    numbers[key] = number.trim() ? number : '';
  }

  const cleanProfile = Object.fromEntries(
    ['name', 'position', 'organization', 'contractNumber', 'contractDate', 'contractStart', 'contractEnd', 'project', 'ppk', 'kpa']
      .map((key) => [key, textValue(profile[key], 250, 'Data profil')]),
  );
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
    paymentAmount, numberCode, missing, formatDate,
  };
}

export async function buildMonthlyPackage({ profile, sources = {}, user, request }) {
  const context = packageContext(profile, user, request);
  const scans = {};
  for (const [key, label] of [['spk', 'SPK'], ['kak', 'KAK']]) {
    const source = sources[key];
    if (!source) {
      context.missing.push('Lampiran scan belum diunggah: ' + label + '.');
      continue;
    }
    const suffix = extname(source.name).toLowerCase();
    if (!['.pdf', '.png', '.jpg', '.jpeg'].includes(suffix)) throw invalid('Jenis scan ' + label + ' tidak didukung.');
    scans[label + suffix] = [source.content, { level: 0 }];
  }
  const [wordFiles, workbook] = await Promise.all([
    buildWordFiles(context),
    buildWorkbook(context, sources),
  ]);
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
    ...wordFiles,
    ['Excel/Pemberkasan-' + context.flow + '.xlsx']: [workbook, { level: 0 }],
    'Periksa-sebelum-diajukan.txt': strToU8(notes),
  };
  if (Object.keys(scans).length) files.Lampiran = scans;
  return {
    name: 'Tasta-' + context.month + '-' + context.flow + '.zip',
    content: Buffer.from(zipSync(files, { level: 0 })),
  };
}
