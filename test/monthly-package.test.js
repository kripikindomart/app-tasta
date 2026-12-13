import assert from 'node:assert/strict';
import test from 'node:test';
import { strFromU8, unzipSync } from 'fflate';

const basic = {
  profile: { name: 'Pekerja Fiktif', position: 'Tenaga Ahli', organization: 'Unit Fiktif', project: 'Pekerjaan Fiktif', contractNumber: '0007/SPK', contractDate: '2026-01-04', contractStart: '2026-01-05', contractEnd: '2026-12-31' },
  user: { numberCode: 'KODE-A' },
  request: {
    month: '2026-07', flow: 'LS', periodStart: '2026-07-01', periodEnd: '2026-07-31',
    documentDate: '2026-08-01', sequences: { surat_penyerahan: '001' },
    numbers: { bast: '002/BAST', spp_ls: '0001/SPP-LS', nd_laporan: '0003/ND', nd_verifikasi: '0004/ND' },
    documentDates: { nd_laporan: '2026-08-04', spp_ls: '2026-08-05' },
    paymentAmount: 'Rp 5.000',
  },
};

test('monthly ZIP contains generated Word, editable Excel, and the account source scans', async () => {
  const { buildMonthlyPackage } = await import('../server/monthly-package.js');
  const scan = Buffer.from('%PDF-1.4\nsynthetic scan\n');
  const result = await buildMonthlyPackage({ ...basic, sources: { spk: { name: 'source.pdf', content: scan } } });
  assert.match(result.name, /2026-07-LS\.zip$/);
  const files = unzipSync(result.content);
  assert.deepEqual(Buffer.from(files['Lampiran/SPK.pdf']), scan);
  assert.ok(!files['Lampiran/KAK.pdf']);
  assert.ok(Object.keys(files).filter((name) => name.endsWith('.docx')).length >= 8);
  const table = strFromU8(unzipSync(files['Word/00-Jadwal.docx'])['word/document.xml']);
  assert.match(table, /001\/P1\/KODE-A\/VIII\/2026/);
  assert.match(table, /002\/BAST/);
  assert.match(table, /31 Juli 2026/);
  assert.match(table, /5 Agustus 2026/);
  const word = (name) => strFromU8(unzipSync(files['Word/' + name])['word/document.xml']);
  assert.match(word('09-Surat-Penyerahan.docx'), /001\/P1\/KODE-A\/VIII\/2026/);
  assert.match(word('11-BA-Serah-Terima.docx'), /001\/P1\/KODE-A\/VIII\/2026/);
  assert.match(word('12-ND-Laporan-PPK-KPA.docx'), /0003\/ND/);
  assert.match(word('12-ND-Laporan-PPK-KPA.docx'), /4 Agustus 2026/);
  assert.match(word('19-ND-Verifikasi-PPK-PPSPM.docx'), /0004\/ND/);
  assert.match(word('16-Invoice.docx'), /Rp 5\.000/);
  const book = unzipSync(files['Excel/Pemberkasan-LS.xlsx']);
  const strings = strFromU8(book['xl/sharedStrings.xml']);
  assert.match(strings, /0001\/SPP-LS/);
  assert.match(strings, /0007\/SPK/);
  assert.doesNotMatch(strings, /Surat Perintah Bayar/);
  assert.match(strFromU8(files['Periksa-sebelum-diajukan.txt']), /KAK/);
});

test('UP uses SPBy and the PPK–KPA handover, while later months keep existing contract facts', async () => {
  const { buildMonthlyPackage } = await import('../server/monthly-package.js');
  const request = {
    ...basic.request, month: '2026-08', flow: 'UP', periodStart: '2026-08-04', periodEnd: '2026-08-12',
    numbers: { spby: '0008/SPBy', ba_penyerahan: '31/BAPP' },
    documentDates: { ba_penyerahan: '2026-08-15' },
  };
  const result = await buildMonthlyPackage({ ...basic, sources: {}, request });
  const files = unzipSync(result.content);
  const strings = strFromU8(unzipSync(files['Excel/Pemberkasan-UP.xlsx'])['xl/sharedStrings.xml']);
  assert.match(strings, /0008\/SPBy/);
  assert.match(strings, /31\/BAPP/);
  assert.match(strings, /0007\/SPK/);
  assert.doesNotMatch(strings, /0001\/SPP-LS/);
  assert.doesNotMatch(strings, /31 Agustus 2026/);
  const handover = strFromU8(unzipSync(files['Word/13-BA-Penyerahan-PPK-KPA.docx'])['word/document.xml']);
  assert.match(handover, /31\/BAPP/);
  assert.match(handover, /15 Agustus 2026/);
  await assert.rejects(async () => buildMonthlyPackage({ ...basic, request: { ...basic.request, periodEnd: '2026-06-30' } }), { status: 400 });
});
