import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createApp } from '../server/app.js';

const julyRecord = {
  period: '2026-07',
  type: '',
  number: '001/TA-A/07/2026',
  issuer: 'Penerbit Fiktif',
  documentDate: '2026-07-14',
  notes: 'Diterima lewat pesan fiktif',
  references: ['009/REF-A/VI/2026'],
  status: 'perlu_verifikasi',
};

const pdfBytes = Buffer.from('%PDF-1.4\n% Lampiran uji fiktif\n%%EOF\n');
const pdf = { name: 'lampiran-fiktif.pdf', base64: pdfBytes.toString('base64') };

async function startApp(t, options) {
  const server = createApp(options);
  const listening = once(server, 'listening');
  server.listen(0, '127.0.0.1');
  await listening;
  let closed;
  const close = () => {
    closed ??= new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    return closed;
  };
  t.after(close);

  const origin = `http://127.0.0.1:${server.address().port}`;
  function request(path, { method = 'GET', body, account, accountPrecondition } = {}) {
    return fetch(`${origin}${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(account ? { cookie: account.cookie } : {}),
        ...(account && method !== 'GET' ? { 'x-tasta-account': account.id } : {}),
        ...(accountPrecondition ? { 'x-tasta-account': accountPrecondition } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }
  return Object.assign(request, { close });
}

async function register(request, role = 'tenaga_ahli') {
  const response = await request('/api/register', {
    method: 'POST',
    body: { name: `Akun fiktif ${role}`, email: `${role}@example.test`, password: 'rahasia-fiktif', role },
  });
  assert.equal(response.status, 201);
  const { user } = await response.json();
  return { id: user.id, cookie: response.headers.get('set-cookie').split(';', 1)[0] };
}

async function createRecord(request, account, body = julyRecord) {
  const response = await request('/api/records', { method: 'POST', account, body });
  assert.equal(response.status, 201);
  return (await response.json()).record;
}

async function listRecords(request, account, period, query = '') {
  const params = new URLSearchParams({ period, ...(query ? { q: query } : {}) });
  const response = await request(`/api/records?${params}`, { account });
  assert.equal(response.status, 200);
  return (await response.json()).records;
}

test('keeps an original letter number and reference searchable in the filing month only', async (t) => {
  const request = await startApp(t);
  const owner = await register(request);
  const july = await createRecord(request, owner);
  const august = await createRecord(request, owner, { ...julyRecord, period: '2026-08' });

  assert.equal(july.number, '001/TA-A/07/2026');
  assert.deepEqual(july.references, ['009/REF-A/VI/2026']);
  assert.equal(july.issuer, 'Penerbit Fiktif');
  assert.equal(july.type, '');
  assert.equal(july.status, 'perlu_verifikasi');
  assert.deepEqual(await listRecords(request, owner, '2026-07', '001/TA-A/07/2026'), [july]);
  assert.deepEqual(await listRecords(request, owner, '2026-07', '009/REF-A/VI/2026'), [july]);
  assert.deepEqual(await listRecords(request, owner, '2026-07', 'nomor-asing'), []);
  assert.deepEqual(await listRecords(request, owner, '2026-08'), [august]);

  const update = await request(`/api/records/${july.id}`, {
    method: 'PATCH', account: owner, body: { ...julyRecord, type: 'bast', status: 'terverifikasi' },
  });
  assert.equal(update.status, 200);
  const { record } = await update.json();
  assert.equal(record.type, 'bast');
  assert.equal(record.status, 'terverifikasi');
  assert.equal(record.number, july.number);
});

test('rejects an invalid calendar month for listing and saving', async (t) => {
  const request = await startApp(t);
  const owner = await register(request);
  const list = await request('/api/records?period=2026-13', { account: owner });
  assert.equal(list.status, 400);
  const create = await request('/api/records', {
    method: 'POST', account: owner, body: { ...julyRecord, period: '2026-13' },
  });
  assert.equal(create.status, 400);
  assert.deepEqual(await listRecords(request, owner, '2026-07'), []);
});

test('keeps records and attachment operations within the owning account', async (t) => {
  const request = await startApp(t);
  const owner = await register(request);
  const other = await register(request, 'asisten_ta');
  const july = await createRecord(request, owner);
  const ownRecord = await createRecord(request, other, { ...julyRecord, issuer: 'Penerbit Lain' });
  const recordPath = `/api/records/${july.id}`;
  const attachmentPath = `${recordPath}/attachment`;
  const upload = await request(attachmentPath, { method: 'PUT', account: owner, body: pdf });
  assert.equal(upload.status, 200);

  assert.deepEqual(await listRecords(request, other, '2026-07', '001/TA-A/07/2026'), [ownRecord]);
  for (const [method, path, body] of [
    ['PATCH', recordPath, { ...julyRecord, issuer: 'Perubahan akun lain' }],
    ['DELETE', recordPath],
    ['GET', attachmentPath],
    ['PUT', attachmentPath, pdf],
    ['DELETE', attachmentPath],
  ]) {
    const denied = await request(path, { method, account: other, body });
    assert.equal(denied.status, 404, `${method} ${path}`);
  }

  assert.equal((await request('/api/records?period=2026-07')).status, 401);
  assert.equal((await request(attachmentPath)).status, 401);
  const [stored] = await listRecords(request, owner, '2026-07');
  assert.equal(stored.issuer, 'Penerbit Fiktif');
  const download = await request(attachmentPath, { account: owner });
  assert.equal(download.status, 200);
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), pdfBytes);
});

test('serves attachment bytes only through a private download and supports removal', async (t) => {
  const request = await startApp(t);
  const owner = await register(request);
  const july = await createRecord(request, owner);
  const recordPath = `/api/records/${july.id}`;
  const attachmentPath = `${recordPath}/attachment`;

  const upload = await request(attachmentPath, { method: 'PUT', account: owner, body: pdf });
  assert.equal(upload.status, 200);
  const list = await request('/api/records?period=2026-07', { account: owner });
  assert.equal(list.status, 200);
  const text = await list.text();
  assert.match(text, /lampiran-fiktif\.pdf/);
  assert.ok(!text.includes(pdf.base64));
  assert.ok(!text.includes('Lampiran uji fiktif'));

  const download = await request(attachmentPath, { account: owner });
  assert.equal(download.status, 200);
  assert.match(download.headers.get('content-disposition'), /^attachment\b/i);
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), pdfBytes);

  assert.equal((await request(attachmentPath, { method: 'DELETE', account: owner })).status, 200);
  assert.equal((await request(attachmentPath, { account: owner })).status, 404);
  assert.equal((await request(recordPath, { method: 'DELETE', account: owner })).status, 204);
  assert.deepEqual(await listRecords(request, owner, '2026-07'), []);
});

test('rejects HTML disguised as a PDF without creating attachment metadata', async (t) => {
  const request = await startApp(t);
  const owner = await register(request);
  const july = await createRecord(request, owner);
  const attachment = await request(`/api/records/${july.id}/attachment`, {
    method: 'PUT',
    account: owner,
    body: { name: 'salinan-fiktif.pdf', base64: Buffer.from('<html>Fiktif</html>').toString('base64') },
  });
  assert.equal(attachment.status, 400);
  assert.deepEqual(await listRecords(request, owner, '2026-07'), [july]);
});

test('accepts the 8 MiB attachment boundary and rejects a replacement one byte larger', async (t) => {
  const request = await startApp(t);
  const owner = await register(request);
  const july = await createRecord(request, owner);
  const attachmentPath = `/api/records/${july.id}/attachment`;
  const limit = 8 * 1024 * 1024;
  const contents = Buffer.alloc(limit + 1);
  pdfBytes.copy(contents);

  const boundary = await request(attachmentPath, {
    method: 'PUT', account: owner,
    body: { name: 'batas-fiktif.pdf', base64: contents.subarray(0, limit).toString('base64') },
  });
  assert.equal(boundary.status, 200);
  const oversized = await request(attachmentPath, {
    method: 'PUT', account: owner,
    body: { name: 'terlalu-besar.pdf', base64: contents.toString('base64') },
  });
  assert.equal(oversized.status, 400);
  const [stored] = await listRecords(request, owner, '2026-07');
  assert.deepEqual(stored.attachment, { name: 'batas-fiktif.pdf', size: limit });
});

test('rejects stale account preconditions for record and attachment reads', async (t) => {
  const request = await startApp(t);
  const owner = await register(request);
  const previous = await register(request, 'asisten_ta');
  const july = await createRecord(request, owner);
  const attachmentPath = `/api/records/${july.id}/attachment`;
  assert.equal((await request(attachmentPath, { method: 'PUT', account: owner, body: pdf })).status, 200);

  for (const path of ['/api/records?period=2026-07', attachmentPath]) {
    const stale = await request(path, { account: owner, accountPrecondition: previous.id });
    assert.equal(stale.status, 409, path);
    const current = await request(path, { account: owner, accountPrecondition: owner.id });
    assert.equal(current.status, 200, path);
  }
});

test('keeps attachment bytes available after reopening the database', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'tasta-records-'));
  const databasePath = join(directory, 'test.sqlite');
  let reopened;
  const request = await startApp(t, { databasePath });
  t.after(async () => {
    await reopened?.close();
    await rm(directory, { recursive: true, force: true });
  });
  const owner = await register(request);
  const july = await createRecord(request, owner);
  const attachmentPath = `/api/records/${july.id}/attachment`;
  assert.equal((await request(attachmentPath, { method: 'PUT', account: owner, body: pdf })).status, 200);
  await request.close();

  reopened = await startApp(t, { databasePath });
  const download = await reopened(attachmentPath, { account: owner });
  assert.equal(download.status, 200);
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), pdfBytes);
});
