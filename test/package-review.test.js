import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { unzipSync } from 'fflate';
import { createApp } from '../server/app.js';

const templatesPath = '/api/package-templates';
const profilePath = '/api/package-profile';
const reviewPath = '/api/packages/review';
const generatePath = '/api/packages/generate';
const sampleNumber = '001/SPPK/TOP/VII/2026';
const july = {
  month: '2026-07',
  flow: 'LS',
  periodStart: '2026-07-01',
  periodEnd: '2026-07-31',
  documentDate: '2026-07-31',
  numbers: { surat_penyerahan: sampleNumber },
};
const august = {
  ...july, month: '2026-08', periodStart: '2026-08-01', periodEnd: '2026-08-31', documentDate: '2026-08-31',
};

async function client(t) {
  const server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const origin = `http://127.0.0.1:${server.address().port}`;

  function request(path, { account, method = 'GET', body } = {}) {
    return fetch(origin + path, {
      method,
      headers: {
        ...(account ? { cookie: account.cookie, 'X-Tasta-Account': account.id } : {}),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  async function register(name) {
    const response = await request('/api/register', {
      method: 'POST',
      body: { name, role: 'tenaga_ahli', email: `${name.toLowerCase()}@example.test`, password: 'kata-sandi-uji' },
    });
    assert.equal(response.status, 201);
    const { user } = await response.json();
    return { id: user.id, cookie: response.headers.get('set-cookie').split(';', 1)[0] };
  }

  async function json(path, { account, method, body, status = 200 } = {}) {
    const response = await request(path, { account, method, body });
    assert.equal(response.status, status);
    return response.json();
  }

  return { request, register, json };
}

async function previewDraft(request, account, draft, reviewed) {
  if (!reviewed) {
    const settings = await request(`${templatesPath}?flow=${draft.flow}`, { account });
    assert.equal(settings.status, 200);
    const { templates } = await settings.json();
    reviewed = templates.filter(({ enabled }) => enabled).map(({ key }) => key);
  }
  const previewReceipts = Object.fromEntries(await Promise.all(reviewed.map(async (key) => {
    const response = await request(`/api/packages/documents/${key}/pdf`, { method: 'POST', account, body: draft });
    assert.equal(response.status, 200);
    const receipt = response.headers.get('x-tasta-preview');
    assert.ok(receipt);
    await response.arrayBuffer();
    return [key, receipt];
  })));
  return { ...draft, reviewed, previewReceipts };
}

test('catalog and stable profile fields stay private and templates are scoped to flow', async (t) => {
  const { register, json } = await client(t);
  const ayu = await register('Ayu');
  const adi = await register('Adi');
  await json(templatesPath + '?flow=LS', { status: 401 });
  const standard = await json(templatesPath + '?flow=LS', { account: ayu });
  assert.ok(standard.templates.some((template) => template.key === 'jadwal' && template.enabled));
  assert.ok(!standard.templates.some((template) => template.key === 'ba_penyerahan'));

  const custom = {
    key: 'surat_penyerahan', title: '  Surat Fiktif  ', enabled: true, paper: 'F4',
    openingText: ' Pembuka fiktif. ', numberSeries: 'SPPK',
  };
  const saved = await json(templatesPath + '?flow=LS', { account: ayu, method: 'PUT', body: { templates: [custom] } });
  assert.deepEqual(saved.templates.find(({ key }) => key === custom.key), {
    ...custom, title: 'Surat Fiktif', openingText: 'Pembuka fiktif.',
  });
  for (const [account, flow] of [[adi, 'LS'], [ayu, 'UP']]) {
    const { templates } = await json(templatesPath + '?flow=' + flow, { account });
    assert.notEqual(templates.find(({ key }) => key === custom.key).title, 'Surat Fiktif');
  }
  await json(templatesPath + '?flow=LS', {
    account: ayu, method: 'PUT', body: { templates: [{ ...custom, key: 'bapem' }] }, status: 400,
  });

  const baseline = await json(profilePath, { account: ayu });
  const profile = { ...baseline.profile, contractValue: '000123', bankAccount: '0007', address: 'Alamat Fiktif' };
  await json(profilePath, { account: ayu, method: 'PUT', body: profile });
  const oldClient = await json(profilePath, { account: ayu, method: 'PUT', body: baseline.profile });
  assert.equal(oldClient.profile.bankAccount, '0007');
  assert.equal(oldClient.profile.contractValue, '000123');
  assert.equal((await json(profilePath, { account: adi })).profile.bankAccount, undefined);
});

test('review flags duplicate own numbers and keeps an account-specific history of successful ZIPs', async (t) => {
  const { request, register, json } = await client(t);
  const ayu = await register('Ayu');
  const adi = await register('Adi');
  const duplicate = await json(reviewPath, {
    account: ayu, method: 'POST', body: { ...july, numbers: { ...july.numbers, invoice: sampleNumber.toLowerCase() } },
  });
  const letter = duplicate.rows.find(({ key }) => key === 'surat_penyerahan');
  assert.equal(letter.status, 'needs_review');
  assert.ok(letter.issues.some((issue) => /terulang.*nomor sendiri/i.test(issue)));
  assert.ok(duplicate.rows.some(({ key, status }) => key === 'spk_scan' && status === 'missing'));
  assert.ok(duplicate.rows.some(({ key }) => key === 'spp_ls_scan'));
  assert.ok(!duplicate.rows.some(({ key }) => key === 'spby_scan'));
  function priorMonth(review) {
    return review.rows.find(({ key }) => key === 'surat_penyerahan').issues.some((issue) => /pernah dipakai.*2026-07/i.test(issue));
  }
  assert.equal(priorMonth(await json(reviewPath, { account: ayu, method: 'POST', body: august })), false);

  const rejected = await json(generatePath, {
    account: ayu, method: 'POST', body: { ...july, format: 'docx', reviewed: ['jadwal'] }, status: 400,
  });
  assert.match(rejected.error, /semua dokumen/i);
  const reviewed = duplicate.rows.filter(({ availableFormats }) => availableFormats.includes('docx')).map(({ key }) => key);
  await json(generatePath, { account: ayu, method: 'POST', body: { ...july, reviewed }, status: 400 });
  const login = await request('/api/login', {
    method: 'POST', body: { email: 'ayu@example.test', password: 'kata-sandi-uji' },
  });
  assert.equal(login.status, 200);
  const anotherSession = { id: ayu.id, cookie: login.headers.get('set-cookie').split(';', 1)[0] };
  for (const numbers of [july.numbers, { surat_penyerahan: '002/SPPK/TOP/VII/2026' }]) {
    const draft = await previewDraft(request, ayu, { ...july, numbers, format: 'docx' }, reviewed);
    await json(generatePath, { account: adi, method: 'POST', body: draft, status: 400 });
    await json(generatePath, { account: anotherSession, method: 'POST', body: draft, status: 400 });
    await json(generatePath, {
      account: ayu, method: 'POST', body: { ...draft, documentDate: '2026-07-30' }, status: 400,
    });
    const response = await request(generatePath, {
      account: ayu, method: 'POST', body: draft,
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'application/zip');
    await response.arrayBuffer();
  }
  assert.equal(priorMonth(await json(reviewPath, { account: ayu, method: 'POST', body: august })), true);
  assert.equal(priorMonth(await json(reviewPath, { account: adi, method: 'POST', body: august })), false);
  assert.equal(priorMonth(await json(reviewPath, { account: ayu, method: 'POST', body: { ...august, demo: true } })), false);
});

test('individual documents use the expected dispositions, and source report DOCX stays private', async (t) => {
  const { request, register, json } = await client(t);
  const ayu = await register('Ayu');
  const adi = await register('Adi');
  const reportPath = `${profilePath}/source/laporan_bulanan`;
  const reportBytes = Buffer.concat([Buffer.from('504b0304', 'hex'), Buffer.from('Laporan sintetis bulan Juli')]);
  const body = { name: 'Laporan-fiktif.docx', base64: reportBytes.toString('base64') };
  await json(reportPath, { account: ayu, method: 'PUT', body, status: 400 });
  const julyReport = reportPath + '?month=2026-07';
  const uploaded = await json(julyReport, { account: ayu, method: 'PUT', body });
  assert.equal(uploaded.sources.laporan_bulanan.name, 'Laporan-fiktif.docx');
  assert.equal((await request(julyReport, { account: adi })).status, 404);
  assert.equal((await request(reportPath + '?month=2026-08', { account: ayu })).status, 404);
  assert.equal((await json(profilePath + '?month=2026-08', { account: ayu })).sources.laporan_bulanan, undefined);

  for (const format of ['pdf', 'docx']) {
    const response = await request(`/api/packages/documents/jadwal/${format}`, { account: ayu, method: 'POST', body: july });
    assert.equal(response.status, 200);
    const pdf = format === 'pdf';
    assert.ok(response.headers.get('content-disposition').startsWith(pdf ? 'inline;' : 'attachment;'));
    assert.match(response.headers.get('content-type'), pdf ? /^application\/pdf$/ : /wordprocessingml\.document$/);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(Boolean(response.headers.get('x-tasta-preview')), pdf);
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.equal(bytes.subarray(0, pdf ? 5 : 2).toString(), pdf ? '%PDF-' : 'PK');
  }
  const later = await json(reviewPath, { account: ayu, method: 'POST', body: august });
  assert.ok(!later.issues.some((issue) => /pernah dipakai/i.test(issue)));
  assert.equal(later.rows.find(({ key }) => key === 'laporan_bulanan').status, 'missing');
  const beforeReplacement = await previewDraft(request, ayu, july);
  const updatedBytes = Buffer.from(reportBytes);
  updatedBytes[updatedBytes.length - 1] += 1;
  await json(julyReport, { account: ayu, method: 'PUT', body: { ...body, base64: updatedBytes.toString('base64') } });
  await json(generatePath, { account: ayu, method: 'POST', body: beforeReplacement, status: 400 });
  for (const [monthRequest, expectReport] of [[july, true], [august, false]]) {
    const draft = await previewDraft(request, ayu, monthRequest);
    const response = await request(generatePath, { account: ayu, method: 'POST', body: draft });
    assert.equal(response.status, 200);
    const assets = Object.values(unzipSync(new Uint8Array(await response.arrayBuffer())));
    assert.equal(assets.some((content) => updatedBytes.equals(content)), expectReport);
  }
});
