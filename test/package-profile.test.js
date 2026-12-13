import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import { createApp } from '../server/app.js';

const profilePath = '/api/package-profile';
const generatePath = '/api/packages/generate';
const contract = {
  name: 'Ayu',
  position: 'Asisten TA',
  organization: 'Unit Fiktif',
  contractNumber: '0007/SPK',
  contractDate: '2026-01-04',
  contractStart: '2026-01-05',
  contractEnd: '2026-12-31',
  project: 'Pekerjaan Fiktif',
  ppk: 'PPK Fiktif',
  kpa: 'KPA Fiktif',
};
const july = {
  month: '2026-07',
  flow: 'LS',
  periodStart: '2026-07-01',
  periodEnd: '2026-07-31',
  documentDate: '2026-08-01',
  sequences: { surat_penyerahan: '001' },
  numbers: { bast: '002/BAST' },
};

async function startClient(t) {
  const server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const origin = `http://127.0.0.1:${server.address().port}`;

  async function request(path, { account, method = 'GET', body, headers = {} } = {}) {
    return fetch(origin + path, {
      method,
      headers: {
        ...(account ? { cookie: account.cookie, 'X-Tasta-Account': account.id } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  async function register(name, role) {
    const response = await request('/api/register', {
      method: 'POST',
      body: { name, role, email: `${name.toLowerCase()}@example.com`, password: 'kata-sandi-uji' },
    });
    assert.equal(response.status, 201);
    const { user } = await response.json();
    return { id: user.id, cookie: response.headers.get('set-cookie').split(';', 1)[0] };
  }

  function upload(account, source, name, content) {
    return request(`${profilePath}/source/${source}`, {
      account, method: 'PUT', body: { name, base64: content.toString('base64') },
    });
  }

  return { request, register, upload };
}

async function readZip(response, period) {
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'application/zip');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.ok(response.headers.get('content-disposition').includes(`${period}-LS.zip`));
  return unzipSync(new Uint8Array(await response.arrayBuffer()));
}

async function previewDraft(request, account, draft) {
  const settings = await request(`/api/package-templates?flow=${draft.flow}`, { account });
  assert.equal(settings.status, 200);
  const { templates } = await settings.json();
  const reviewed = templates.filter(({ enabled }) => enabled).map(({ key }) => key);
  const previewReceipts = Object.fromEntries(await Promise.all(reviewed.map(async (key) => {
    const response = await request(`/api/packages/documents/${key}/pdf`, { method: 'POST', account, body: draft });
    assert.equal(response.status, 200);
    await response.arrayBuffer();
    return [key, response.headers.get('x-tasta-preview')];
  })));
  return { ...draft, reviewed, previewReceipts };
}

test('contract profiles and source scans are scoped to the current account', async (t) => {
  const { request, register, upload } = await startClient(t);
  const ayu = await register('Ayu', 'asisten_ta');
  const adi = await register('Adi', 'tenaga_ahli');
  const spk = Buffer.from('%PDF-1.4\nSynthetic SPK');
  const kak = Buffer.from('89504e470d0a1a0a', 'hex');

  assert.equal((await request(profilePath)).status, 401);
  const initial = await (await request(profilePath, { account: ayu })).json();
  assert.equal(initial.profile.name, 'Ayu');
  assert.equal(initial.profile.contractNumber, '');
  assert.deepEqual(initial.sources, { spk: null, kak: null });

  const saved = await request(profilePath, {
    account: ayu, method: 'PUT', body: { ...contract, organization: '  Unit Fiktif  ' },
  });
  assert.equal(saved.status, 200);
  assert.deepEqual((await saved.json()).profile, contract);
  assert.equal((await upload(ayu, 'spk', 'Kontrak.pdf', spk)).status, 200);
  const sources = await upload(ayu, 'kak', 'Kerangka.png', kak);
  assert.deepEqual((await sources.json()).sources, {
    spk: { name: 'Kontrak.pdf', size: spk.length },
    kak: { name: 'Kerangka.png', size: kak.length },
  });

  const other = await (await request(profilePath, { account: adi })).json();
  assert.equal(other.profile.name, 'Adi');
  assert.equal(other.profile.contractNumber, '');
  assert.deepEqual(other.sources, { spk: null, kak: null });
  assert.equal((await request(`${profilePath}/source/spk`, { account: adi })).status, 404);
  assert.equal((await request(`${profilePath}/source/kak`, {
    account: ayu, headers: { 'X-Tasta-Account': adi.id },
  })).status, 409);
  const download = await request(`${profilePath}/source/kak`, { account: ayu });
  assert.match(download.headers.get('content-disposition'), /attachment/);
  assert.equal(download.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), kak);
  const removed = await request(`${profilePath}/source/kak`, { account: ayu, method: 'DELETE' });
  assert.equal(removed.status, 200);
  assert.equal((await removed.json()).sources.kak, null);
});

test('the ZIP uses the active account scans and reuses contract data the following month', async (t) => {
  const { request, register, upload } = await startClient(t);
  const ayu = await register('Ayu', 'asisten_ta');
  const adi = await register('Adi', 'tenaga_ahli');
  const spk = Buffer.from('%PDF-1.4\nAyu synthetic SPK');
  const kak = Buffer.from('%PDF-1.4\nAyu synthetic KAK');
  const foreignKak = Buffer.from('%PDF-1.4\nAdi synthetic KAK');

  assert.equal((await request(profilePath, { account: ayu, method: 'PUT', body: contract })).status, 200);
  assert.equal((await upload(ayu, 'spk', 'Ayu-SPK.pdf', spk)).status, 200);
  assert.equal((await upload(adi, 'kak', 'Adi-KAK.pdf', foreignKak)).status, 200);

  const firstDraft = await previewDraft(request, ayu, july);
  const first = await readZip(await request(generatePath, { account: ayu, method: 'POST', body: firstDraft }), '2026-07');
  assert.deepEqual(Buffer.from(first['Lampiran/SPK.pdf']), spk);
  assert.equal(first['Lampiran/KAK.pdf'], undefined);
  assert.match(strFromU8(first['Periksa-sebelum-diajukan.txt']), /KAK/);
  assert.ok(first['Word/00-Jadwal.docx']);
  assert.ok(first['Excel/Pemberkasan-LS.xlsx']);

  assert.equal((await upload(ayu, 'kak', 'Ayu-KAK.pdf', kak)).status, 200);
  const august = { ...july, month: '2026-08', periodStart: '2026-08-01', periodEnd: '2026-08-31', documentDate: '2026-09-01' };
  const secondDraft = await previewDraft(request, ayu, august);
  const second = await readZip(await request(generatePath, { account: ayu, method: 'POST', body: secondDraft }), '2026-08');
  assert.deepEqual(Buffer.from(second['Lampiran/SPK.pdf']), spk);
  assert.deepEqual(Buffer.from(second['Lampiran/KAK.pdf']), kak);
  const workbook = unzipSync(second['Excel/Pemberkasan-LS.xlsx']);
  assert.match(strFromU8(workbook['xl/sharedStrings.xml']), /0007\/SPK/);
});

test('invalid profile and generation dates return safe validation errors', async (t) => {
  const { request, register } = await startClient(t);
  const account = await register('Ayu', 'asisten_ta');
  const invalidContract = await request(profilePath, {
    account, method: 'PUT', body: { ...contract, contractDate: '2026-02-30' },
  });
  assert.equal(invalidContract.status, 400);
  assert.deepEqual(await invalidContract.json(), { error: 'Masukkan tanggal kontrak yang valid.' });

  const reversedContract = await request(profilePath, {
    account, method: 'PUT', body: { ...contract, contractEnd: '2026-01-01' },
  });
  assert.equal(reversedContract.status, 400);
  assert.match((await reversedContract.json()).error, /tanggal akhir kontrak/i);
  const invalidDraft = await request(generatePath, {
    account, method: 'POST', body: { ...july, periodEnd: '2026-06-30' },
  });
  assert.equal(invalidDraft.status, 400);
  const body = await invalidDraft.json();
  assert.deepEqual(Object.keys(body), ['error']);
  assert.match(body.error, /periode/i);
});
