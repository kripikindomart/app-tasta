import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { createServer } from 'vite';
import { createApp } from '../server/app.js';

test('same-origin registration and session work through the Vite proxy', async (t) => {
  const api = createApp();
  api.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => api.close(resolve)));
  await once(api, 'listening');

  const web = await createServer({
    optimizeDeps: { noDiscovery: true },
    server: { port: 0, proxy: { '/api': { target: `http://127.0.0.1:${api.address().port}` } } },
  });
  t.after(() => web.close());
  await web.listen();
  const origin = `http://127.0.0.1:${web.httpServer.address().port}`;

  const home = await fetch(origin);
  assert.equal(home.status, 200);
  assert.match(await home.text(), /Tasta/);
  const registration = await fetch(`${origin}/api/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify({
      name: 'Pengguna Fiktif', email: 'smoke@example.test',
      password: 'smoke-password-123', role: 'asisten_ta',
    }),
  });
  assert.equal(registration.status, 201);
  const cookie = registration.headers.get('set-cookie').split(';')[0];
  const profile = await fetch(`${origin}/api/me`, { headers: { Cookie: cookie } });
  assert.equal(profile.status, 200);
  assert.equal((await profile.json()).user.numberCode, 'TOP');
});
