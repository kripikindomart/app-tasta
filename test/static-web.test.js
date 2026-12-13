import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

test('the built web server serves the app and only its declared static files', async (t) => {
  const { serveBuiltWeb } = await import('../server/static-web.js');
  const folder = await mkdtemp(join(tmpdir(), 'tasta-web-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const dist = join(folder, 'dist');
  await mkdir(join(dist, 'assets'), { recursive: true });
  await writeFile(join(dist, 'index.html'), '<title>Tasta</title>');
  await writeFile(join(dist, 'tasta-documents.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  await writeFile(join(dist, 'assets', 'index-fictitious.js'), 'export {};');
  await writeFile(join(dist, 'assets', 'workspace.sqlite'), 'fake database fixture');
  await writeFile(join(folder, 'fixture.txt'), 'outside the build');

  const serve = serveBuiltWeb(dist);
  const server = createServer(async (request, response) => {
    if (!(await serve(request, response))) response.writeHead(404).end();
  });
  server.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}`;

  const home = await fetch(url);
  assert.equal(home.status, 200);
  assert.equal(await home.text(), '<title>Tasta</title>');
  const asset = await fetch(`${url}/assets/index-fictitious.js`, { method: 'HEAD' });
  assert.equal(asset.status, 200);
  assert.match(asset.headers.get('content-type'), /javascript/);
  assert.match(asset.headers.get('cache-control'), /immutable/);
  assert.equal(await asset.text(), '');
  const illustration = await fetch(url + '/tasta-documents.svg');
  assert.equal(illustration.status, 200);
  assert.equal(illustration.headers.get('content-type'), 'image/svg+xml');
  assert.equal((await fetch(`${url}/assets/workspace.sqlite`)).status, 404);
  assert.equal((await fetch(`${url}/fixture.txt`)).status, 404);
  assert.equal((await fetch(`${url}/`, { method: 'POST' })).status, 404);
});
