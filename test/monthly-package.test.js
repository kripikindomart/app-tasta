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
  assert.match(word('09-Surat-Penyerahan.docx'), /Pekerja Fiktif/);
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

test('the TOP simulation uses July series and never archives real account scans', async () => {
  const { buildMonthlyPackage, buildPackageContext } = await import('../server/monthly-package.js');
  const scan = Buffer.from('%PDF-1.4\nactual-account-scan-never-in-demo\n');
  const request = {
    month: '2026-07', flow: 'UP', periodStart: '2026-06-28', periodEnd: '2026-07-27',
    documentDate: '2026-07-27', demo: true,
    sequences: { surat_penyerahan: '007', kwitansi: '008' },
  };
  const context = buildPackageContext({ ...basic, request });
  assert.equal(context.profile.name, 'Personel Simulasi');
  assert.equal(context.numberCode, 'TOP');
  assert.equal(context.numbers.surat_penyerahan, '007/SPPK/TOP/VII/2026');
  assert.equal(context.numbers.kwitansi, '008/KW/TOP/VII/2026');
  const result = await buildMonthlyPackage({ ...basic, request, sources: { spk: { name: 'shared.pdf', content: scan } } });
  const files = unzipSync(result.content);
  assert.ok(!files['Lampiran/SPK.pdf']);
  const word = strFromU8(unzipSync(files['Word/09-Surat-Penyerahan.docx'])['word/document.xml']);
  assert.match(word, /007\/SPPK\/TOP\/VII\/2026/);
  assert.doesNotMatch(word, /Pekerja Fiktif/);
});

test('template settings apply to isolated Word and preview PDF, with profile data merged into Resume', async () => {
  const { buildPackageDocument, buildPackageContext } = await import('../server/monthly-package.js');
  const profile = { ...basic.profile, bankName: 'Bank Simulasi', contractValue: 'Rp 123.000', budgetAccount: '0002-AKUN' };
  const request = {
    ...basic.request, paper: 'Letter',
    numbers: { ...basic.request.numbers, surat_penyerahan: '001/SPPK/KODE-B/VI/2025', invoice: '003/INV/VII/2026' },
  };
  const templates = [
    { key: 'resume_kontrak', enabled: true, title: 'Resume pekerjaan pilihan', openingText: 'Paragraf sesuai format unit.', paper: 'F4' },
    { key: 'surat_penyerahan', enabled: true, numberSeries: 'SPPK' },
  ];
  const options = { ...basic, profile, request, templates };
  const context = buildPackageContext(options);
  assert.equal(context.numberChecks.surat_penyerahan.length, 2);
  assert.match(context.numberChecks.invoice[0], /Bulan Romawi/);
  const docx = await buildPackageDocument({ ...options, key: 'resume_kontrak', format: 'docx' });
  const word = strFromU8(unzipSync(docx.content)['word/document.xml']);
  assert.match(word, /Resume pekerjaan pilihan/);
  assert.match(word, /Paragraf sesuai format unit/);
  assert.match(word, /Bank Simulasi/);
  assert.match(word, /0002-AKUN/);
  assert.match(word, /w:w="12240"/);
  assert.match(word, /w:h="18720"/);
  const pdf = await buildPackageDocument({ ...options, key: 'resume_kontrak', format: 'pdf' });
  assert.match(pdf.content.toString('latin1'), /^%PDF-/);
  assert.match(pdf.content.toString('latin1'), /\/MediaBox \[0 0 612 936\]/);
});
