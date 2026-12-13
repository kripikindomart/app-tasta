import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createApp } from './app.js';

const assistant = {
  name: 'Ayu',
  email: 'Ayu@example.com',
  password: 'kata-sandi-aman',
  role: 'asisten_ta',
};

async function startApp(options) {
  const server = createApp(options);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  return {
    origin,
    request(path, { method = 'GET', body, cookie, headers = {} } = {}) {
      return fetch(`${origin}${path}`, {
        method,
        headers: {
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          ...(cookie ? { cookie } : {}),
          ...headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    },
    close: () => new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    }),
  };
}

function register(app, account = assistant) {
  return app.request('/api/register', { method: 'POST', body: account });
}

function sessionCookie(response) {
  return response.headers.get('set-cookie').split(';', 1)[0];
}

test('registers only the workspace roles and assigns a personal default code', async (t) => {
  const app = await startApp({ secureCookies: true });
  t.after(app.close);
  assert.equal((await register(app, { ...assistant, role: 'admin' })).status, 400);
  const response = await register(app);
  assert.equal(response.status, 201);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const { user } = await response.json();
  assert.ok(user.id);
  assert.deepEqual(user, {
    id: user.id, name: 'Ayu', email: 'ayu@example.com', role: 'asisten_ta', numberCode: 'TOP',
  });
  assert.match(response.headers.get('set-cookie'), /; HttpOnly(?:;|$)/i);
  assert.match(response.headers.get('set-cookie'), /; SameSite=(?:Lax|Strict)(?:;|$)/i);
  assert.match(response.headers.get('set-cookie'), /; Max-Age=[1-9]\d*/i);
  assert.match(response.headers.get('set-cookie'), /; Secure(?:;|$)/i);
  assert.equal((await register(app, { ...assistant, email: 'ayu@EXAMPLE.com' })).status, 409);
});

test('reads and edits only the authenticated account derived from the session', async (t) => {
  const app = await startApp();
  t.after(app.close);
  assert.equal((await app.request('/api/me')).status, 401);
  assert.equal((await app.request('/api/me', { method: 'PATCH', body: { numberCode: 'AYU' } })).status, 401);
  const ayu = await register(app);
  const ayuUser = (await ayu.json()).user;
  const other = await register(app, { ...assistant, email: 'ta@example.com', role: 'tenaga_ahli' });
  const otherUser = (await other.json()).user;
  assert.equal((await app.request('/api/me', {
    method: 'PATCH',
    cookie: sessionCookie(ayu),
    body: { numberCode: 'AYU', userId: otherUser.id, role: 'tenaga_ahli' },
  })).status, 400);
  const updated = await app.request('/api/me', {
    method: 'PATCH', cookie: sessionCookie(ayu), body: { numberCode: 'AYU' },
    headers: { 'x-tasta-account': ayuUser.id },
  });
  assert.equal(updated.status, 200);
  assert.equal((await updated.json()).user.numberCode, 'AYU');
  const profile = await app.request('/api/me', { cookie: sessionCookie(other) });
  assert.deepEqual((await profile.json()).user, otherUser);

  const staleTab = { cookie: sessionCookie(other), headers: { 'x-tasta-account': ayuUser.id } };
  assert.equal((await app.request('/api/me', {
    ...staleTab, method: 'PATCH', body: { numberCode: 'STALE' },
  })).status, 409);
  assert.equal((await app.request('/api/logout', { ...staleTab, method: 'POST', body: {} })).status, 409);
  const currentUser = await app.request('/api/me', { cookie: sessionCookie(other) });
  assert.deepEqual((await currentUser.json()).user, otherUser);
});

test('logs in with correct credentials and revokes an opaque session on logout', async (t) => {
  const app = await startApp();
  t.after(app.close);
  await register(app);
  const login = (password) => app.request('/api/login', {
    method: 'POST', body: { email: 'AYU@example.com', password },
  });
  assert.equal((await login('incorrect-password')).status, 401);
  const signedIn = await login(assistant.password);
  assert.equal(signedIn.status, 200);
  const cookie = sessionCookie(signedIn);
  const { user } = await signedIn.json();
  assert.equal((await app.request('/api/me', { cookie })).status, 200);
  const logout = await app.request('/api/logout', {
    method: 'POST', cookie, body: {}, headers: { 'x-tasta-account': user.id },
  });
  assert.equal(logout.status, 204);
  assert.match(logout.headers.get('set-cookie'), /; Max-Age=0(?:;|$)/i);
  assert.equal((await app.request('/api/me', { cookie })).status, 401);
});

test('rejects foreign browser origins, non-JSON writes, oversized bodies, and unknown routes', async (t) => {
  const app = await startApp();
  t.after(app.close);
  const request = (body, headers) => app.request('/api/register', { method: 'POST', body, headers });
  const foreign = await request(assistant, { origin: 'https://foreign.example' });
  assert.equal(foreign.status, 400);
  assert.equal(typeof (await foreign.json()).error, 'string');
  assert.equal((await request(assistant, { 'content-type': 'text/plain' })).status, 400);
  assert.equal((await request({ ...assistant, name: 'A'.repeat(20_000) })).status, 400);
  assert.equal((await request(assistant, { origin: app.origin })).status, 201);
  assert.equal((await app.request('/api/unknown')).status, 404);
});

test('persists personal codes and active sessions across server restarts', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'tasta-api-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const options = { databasePath: join(directory, 'workspace.sqlite'), trustedOrigin: 'http://localhost:5173' };
  const app = await startApp(options);
  let cookie;
  try {
    const response = await app.request('/api/register', {
      method: 'POST', body: assistant, headers: { origin: 'http://localhost:5173' },
    });
    assert.equal(response.status, 201);
    cookie = sessionCookie(response);
    const { user } = await response.json();
    const patch = await app.request('/api/me', {
      method: 'PATCH', cookie, body: { numberCode: 'TA-9' }, headers: { 'x-tasta-account': user.id },
    });
    assert.equal(patch.status, 200);
  } finally {
    await app.close();
  }
  const reopened = await startApp(options);
  try {
    const response = await reopened.request('/api/me', { cookie });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).user.numberCode, 'TA-9');
  } finally {
    await reopened.close();
  }
});
