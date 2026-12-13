import assert from 'node:assert/strict';
import test from 'node:test';
import { archiveCsv } from '../src/archive-api.js';

test('the monthly CSV keeps literal numbers and prevents formula interpretation', () => {
  const csv = archiveCsv([{
    period: '2026-07', type: 'bast', number: '001/BAST/TA/07',
    issuer: 'Penerbit "Fiktif"', documentDate: '',
    references: ['0007/SPK', '0002/ND'], status: 'terverifikasi',
    notes: ' =1+1', attachment: null,
  }], () => 'Berita acara', () => 'Terverifikasi');

  assert.ok(csv.startsWith('\ufeff"Bulan"'));
  assert.ok(csv.includes('"001/BAST/TA/07"'));
  assert.ok(csv.includes('"Penerbit ""Fiktif"""'));
  assert.ok(csv.includes('"0007/SPK\n0002/ND"'));
  assert.ok(csv.includes('"\' =1+1"'));
  assert.ok(csv.endsWith('\r\n'));
});
