import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';
import { createPackageProfiles, isPackageSource } from './package-profile.js';
import { createPackageReview } from './package-review.js';
import { createRecords, maxAttachmentBodySize } from './records.js';

const deriveKey = promisify(scrypt);
const roles = new Set(['tenaga_ahli', 'asisten_ta']);
const sessionName = 'tasta_session';
const sessionLifetime = 7 * 24 * 60 * 60;
const maxBodySize = 16 * 1024;
const loginError = 'Email atau kata sandi salah.';
const sessionError = 'Silakan masuk terlebih dahulu.';

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function sendJson(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(body));
}

function requireSameOrigin(request, trustedOrigin, secureCookies) {
  const { origin, host, 'sec-fetch-site': fetchSite } = request.headers;
  const expected = trustedOrigin ?? `${secureCookies ? 'https' : 'http'}://${host}`;
  if (origin ? origin !== expected : fetchSite && fetchSite !== 'same-origin') {
    throw new RequestError(400, 'Asal permintaan tidak diizinkan.');
  }
}

async function readJson(request, limit = maxBodySize) {
  if (request.headers['content-type']?.split(';', 1)[0].trim().toLowerCase() !== 'application/json') {
    throw new RequestError(400, 'Gunakan format JSON.');
  }
  if (Number(request.headers['content-length']) > limit) {
    throw new RequestError(400, 'Ukuran permintaan terlalu besar.');
  }

  const chunks = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) {
      throw new RequestError(400, 'Ukuran permintaan terlalu besar.');
    }
    chunks.push(chunk);
  }

  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new RequestError(400, 'Isi JSON tidak valid.');
  }
  if (!body || Array.isArray(body) || typeof body !== 'object') {
    throw new RequestError(400, 'Isi JSON harus berupa objek.');
  }
  return body;
}

function requireFields(body, ...fields) {
  if (Object.keys(body).length !== fields.length || !fields.every((field) => Object.hasOwn(body, field))) {
    throw new RequestError(400, 'Isian permintaan tidak valid.');
  }
}

function cleanString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function readCredentials(body) {
  const email = cleanString(body.email).toLowerCase();
  const { password } = body;
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email)) {
    throw new RequestError(400, 'Masukkan alamat email yang valid.');
  }
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    throw new RequestError(400, 'Kata sandi harus terdiri dari 8 hingga 128 karakter.');
  }
  return { email, password };
}

function cookieValue(request) {
  const cookie = request.headers.cookie?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${sessionName}=`));
  const value = cookie?.slice(sessionName.length + 1);
  return /^[A-Za-z0-9_-]{43}$/.test(value ?? '') ? value : null;
}

function sessionDigest(value) {
  return createHash('sha256').update(value).digest('hex');
}

function setSessionCookie(response, value, maxAge, secureCookies) {
  response.setHeader('Set-Cookie', [
    `${sessionName}=${value}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAge}`,
    ...(secureCookies ? ['Secure'] : []),
  ].join('; '));
}

function publicUser(row) {
  const { id, name, email, role, numberCode } = row;
  return { id, name, email, role, numberCode };
}

function sendDownload(response, { name, content }, contentType = 'application/octet-stream', disposition = 'attachment') {
  const encodedName = encodeURIComponent(name).replace(/[!'()*]/g, (character) => (
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`
  ));
  const extension = /\.[a-z0-9]+$/i.exec(name)?.[0] ?? '';
  const fallback = `lampiran${extension}`;
  response.writeHead(200, {
    'Content-Type': contentType,
    'Content-Disposition': `${disposition}; filename="${fallback}"; filename*=UTF-8''${encodedName}`,
    'Content-Length': content.length,
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(content);
}

export function createApp({ databasePath = ':memory:', secureCookies = false, trustedOrigin, serveWeb } = {}) {
  const db = new DatabaseSync(databasePath);
  let records;
  let packageProfiles;
  let packageReview;
  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        role TEXT NOT NULL CHECK (role IN ('tenaga_ahli', 'asisten_ta')),
        number_code TEXT NOT NULL DEFAULT 'TOP',
        password_salt TEXT NOT NULL,
        password_hash TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS sessions (
        digest TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at INTEGER NOT NULL
      ) STRICT;
      CREATE INDEX IF NOT EXISTS sessions_by_expiry ON sessions(expires_at);
    `);
    records = createRecords(db, RequestError);
    packageProfiles = createPackageProfiles(db, RequestError);
    packageReview = createPackageReview(db, RequestError);
  } catch (error) {
    db.close();
    throw error;
  }

  const insertUser = db.prepare(`
    INSERT INTO users (id, name, email, role, password_salt, password_hash)
    VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(email) DO NOTHING
  `);
  const findCredentials = db.prepare(`
    SELECT id, name, email, role, number_code AS numberCode, password_salt, password_hash
    FROM users WHERE email = ?
  `);
  const findSessionUser = db.prepare(`
    SELECT users.id, users.name, users.email, users.role, users.number_code AS numberCode
    FROM sessions JOIN users ON users.id = sessions.user_id
    WHERE sessions.digest = ? AND sessions.expires_at > ?
  `);
  const updateCode = db.prepare('UPDATE users SET number_code = ? WHERE id = ?');
  const insertSession = db.prepare('INSERT INTO sessions (digest, user_id, expires_at) VALUES (?, ?, ?)');
  const deleteSession = db.prepare('DELETE FROM sessions WHERE digest = ?');
  const deleteExpired = db.prepare('DELETE FROM sessions WHERE expires_at <= ?');
  const dummySalt = randomBytes(16).toString('hex');
  const dummyHash = randomBytes(64);

  function issueSession(userId, previousToken) {
    const token = randomBytes(32).toString('base64url');
    const now = Date.now();
    deleteExpired.run(now);
    insertSession.run(sessionDigest(token), userId, now + sessionLifetime * 1000);
    if (previousToken) deleteSession.run(sessionDigest(previousToken));
    return token;
  }

  function requireAccount(token) {
    const account = token && findSessionUser.get(sessionDigest(token), Date.now());
    if (!account) throw new RequestError(401, sessionError);
    return account;
  }

  function requireDisplayedAccount(request, account, required = true) {
    const displayedAccount = request.headers['x-tasta-account'];
    if ((required || displayedAccount !== undefined) && displayedAccount !== account.id) {
      throw new RequestError(409, 'Akun aktif berubah. Periksa kembali sebelum melanjutkan.');
    }
  }

  async function handleRecords(request, response, path, token) {
    const { method } = request;
    if (path === '/api/records' && method === 'GET') {
      const user = requireAccount(token);
      requireDisplayedAccount(request, user, false);
      const params = new URLSearchParams(request.url.slice(path.length));
      sendJson(response, 200, { records: records.list(user.id, params.get('period'), params.get('q') ?? '') });
      return true;
    }

    const detail = /^\/api\/records\/([^/]+)(\/attachment)?$/.exec(path);
    const id = detail?.[1];
    const isAttachment = Boolean(detail?.[2]);
    if (isAttachment && method === 'GET') {
      const user = requireAccount(token);
      requireDisplayedAccount(request, user, false);
      sendDownload(response, records.getAttachment(user.id, id));
      return true;
    }

    const isCreate = path === '/api/records' && method === 'POST';
    const isUpdate = id && !isAttachment && method === 'PATCH';
    const isUpload = isAttachment && method === 'PUT';
    const isDelete = id && method === 'DELETE';
    if (!isCreate && !isUpdate && !isUpload && !isDelete) return false;

    requireSameOrigin(request, trustedOrigin, secureCookies);
    const user = requireAccount(token);
    requireDisplayedAccount(request, user);

    if (isDelete) {
      if (Number(request.headers['content-length']) > 0 || request.headers['transfer-encoding']) {
        requireFields(await readJson(request));
        requireAccount(token);
      }
      if (isAttachment) {
        sendJson(response, 200, { record: records.removeAttachment(user.id, id) });
      } else {
        records.remove(user.id, id);
        response.writeHead(204).end();
      }
      return true;
    }

    const body = await readJson(request, isUpload ? maxAttachmentBodySize : maxBodySize);
    requireAccount(token);
    if (isUpload) {
      requireFields(body, 'name', 'base64');
      sendJson(response, 200, { record: records.saveAttachment(user.id, id, body) });
    } else if (isCreate) {
      sendJson(response, 201, { record: records.create(user.id, body) });
    } else {
      sendJson(response, 200, { record: records.update(user.id, id, body) });
    }
    return true;
  }

  async function handlePackages(request, response, path, token) {
    const { method } = request;
    const isProfile = path === '/api/package-profile';
    const sourceKey = /^\/api\/package-profile\/source\/([a-z_]+)$/.exec(path)?.[1];
    const source = isPackageSource(sourceKey) ? sourceKey : '';
    const isTemplates = path === '/api/package-templates';
    const params = new URLSearchParams(request.url.slice(path.length));
    const flow = params.get('flow');
    const month = params.get('month');
    const isGenerate = path === '/api/packages/generate' && method === 'POST';
    const isReview = path === '/api/packages/review' && method === 'POST';
    const document = method === 'POST' ? /^\/api\/packages\/documents\/([a-z_]+)\/(pdf|docx)$/.exec(path) : null;

    if (method === 'GET' && (isProfile || source || isTemplates)) {
      const user = requireAccount(token);
      requireDisplayedAccount(request, user, false);
      if (isTemplates) {
        sendJson(response, 200, { templates: packageReview.list(user.id, flow) });
      } else if (source) {
        sendDownload(response, packageProfiles.download(user, source, month));
      } else {
        sendJson(response, 200, packageProfiles.view(user, month));
      }
      return true;
    }

    const isSaveProfile = isProfile && method === 'PUT';
    const isSaveTemplates = isTemplates && method === 'PUT';
    const isUpload = source && method === 'PUT';
    const isDelete = source && method === 'DELETE';
    if (!isSaveProfile && !isSaveTemplates && !isUpload && !isDelete && !isGenerate && !isReview && !document) return false;

    requireSameOrigin(request, trustedOrigin, secureCookies);
    const user = requireAccount(token);
    requireDisplayedAccount(request, user);
    if (isDelete) {
      if (Number(request.headers['content-length']) > 0 || request.headers['transfer-encoding']) {
        requireFields(await readJson(request));
        requireAccount(token);
      }
      sendJson(response, 200, packageProfiles.remove(user, source, month));
      return true;
    }

    const body = await readJson(request, isUpload ? maxAttachmentBodySize : maxBodySize);
    const currentUser = requireAccount(token);
    if (isSaveProfile) {
      sendJson(response, 200, packageProfiles.save(currentUser, body, month));
    } else if (isUpload) {
      requireFields(body, 'name', 'base64');
      sendJson(response, 200, packageProfiles.upload(currentUser, source, body, month));
    } else if (isSaveTemplates) {
      requireFields(body, 'templates');
      sendJson(response, 200, { templates: packageReview.save(currentUser.id, flow, body.templates) });
    } else {
      const { buildMonthlyPackage, buildPackageContext, buildPackageDocument } = await import('./monthly-package.js');
      const account = requireAccount(token);
      const demo = body.demo === true;
      const templates = packageReview.list(account.id, body.flow, demo);
      packageReview.validateReviewSelection(body, templates);
      const { profile, sources } = isReview && !demo
        ? packageProfiles.view(account, body.month)
        : packageProfiles.inputs(account, body.month, demo);
      const inputs = { profile, sources, request: body, user: publicUser(account), templates };
      try {
        if (document) {
          const [, key, format] = document;
          if (!templates.some((template) => template.key === key && template.enabled)) {
            throw new RequestError(404, 'Draf dokumen tidak tersedia.');
          }
          const artifact = await buildPackageDocument({ ...inputs, key, format });
          requireAccount(token);
          const pdf = format === 'pdf';
          if (pdf) {
            const snapshot = packageReview.previewSnapshot(inputs.user, sessionDigest(token), body, profile, templates, sources);
            response.setHeader('X-Tasta-Preview', packageReview.issueReceipt(snapshot, key));
          }
          sendDownload(response, artifact, pdf
            ? 'application/pdf'
            : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', pdf ? 'inline' : 'attachment');
        } else {
          const context = await buildPackageContext(inputs);
          if (isReview) {
            requireAccount(token);
            sendJson(response, 200, packageReview.review(account.id, context, context.templates, sources, body));
          } else {
            const snapshot = packageReview.previewSnapshot(inputs.user, sessionDigest(token), body, profile, templates, sources);
            packageReview.requireReceipts(body, templates, snapshot);
            const archive = await buildMonthlyPackage(inputs);
            requireAccount(token);
            if (!demo) packageReview.record(account.id, context);
            sendDownload(response, archive, 'application/zip');
          }
        }
      } catch (error) {
        if (error instanceof RequestError) throw error;
        if (error?.status === 400) throw new RequestError(400, error.message);
        throw error;
      }
    }
    return true;
  }

  async function handle(request, response) {
    const path = request.url.split('?', 1)[0];
    if (path !== '/api' && !path.startsWith('/api/') && serveWeb && await serveWeb(request, response)) return;

    const route = `${request.method} ${path}`;
    const token = cookieValue(request);
    if ((path === '/api/records' || path.startsWith('/api/records/'))
      && await handleRecords(request, response, path, token)) return;
    if ((path === '/api/package-profile' || path.startsWith('/api/package-profile/') || path === '/api/package-templates'
      || path.startsWith('/api/packages/'))
      && await handlePackages(request, response, path, token)) return;

    if (route === 'GET /api/me') {
      sendJson(response, 200, { user: publicUser(requireAccount(token)) });
      return;
    }
    if (!['POST /api/register', 'POST /api/login', 'POST /api/logout', 'PATCH /api/me'].includes(route)) {
      throw new RequestError(404, 'Halaman tidak ditemukan.');
    }

    requireSameOrigin(request, trustedOrigin, secureCookies);
    const body = await readJson(request);

    if (route === 'POST /api/register') {
      requireFields(body, 'name', 'email', 'password', 'role');
      const { email, password } = readCredentials(body);
      const name = cleanString(body.name);
      const { role } = body;
      if (!name || name.length > 120) throw new RequestError(400, 'Masukkan nama yang valid.');
      if (!roles.has(role)) throw new RequestError(400, 'Pilih peran yang valid.');
      const salt = randomBytes(16).toString('hex');
      const hash = (await deriveKey(password, salt, 64)).toString('hex');
      const id = randomUUID();

      let sessionToken;
      db.exec('BEGIN');
      try {
        if (!insertUser.run(id, name, email, role, salt, hash).changes) {
          throw new RequestError(409, 'Email sudah terdaftar.');
        }
        sessionToken = issueSession(id, token);
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      setSessionCookie(response, sessionToken, sessionLifetime, secureCookies);
      sendJson(response, 201, { user: { id, name, email, role, numberCode: 'TOP' } });
      return;
    }

    if (route === 'POST /api/login') {
      requireFields(body, 'email', 'password');
      const { email, password } = readCredentials(body);
      const user = findCredentials.get(email);
      const storedHash = user ? Buffer.from(user.password_hash, 'hex') : dummyHash;
      const hash = await deriveKey(password, user?.password_salt ?? dummySalt, 64);
      if (!timingSafeEqual(hash, storedHash) || !user) throw new RequestError(401, loginError);

      setSessionCookie(response, issueSession(user.id, token), sessionLifetime, secureCookies);
      sendJson(response, 200, { user: publicUser(user) });
      return;
    }

    const user = requireAccount(token);
    if (route === 'POST /api/logout') {
      requireFields(body);
    } else {
      requireFields(body, 'numberCode');
    }
    requireDisplayedAccount(request, user);
    if (route === 'POST /api/logout') {
      deleteSession.run(sessionDigest(token));
      setSessionCookie(response, '', 0, secureCookies);
      response.writeHead(204).end();
      return;
    }

    const numberCode = cleanString(body.numberCode);
    if (!/^[A-Za-z0-9_-]{1,32}$/.test(numberCode)) {
      throw new RequestError(400, 'Gunakan 1 sampai 32 huruf, angka, tanda hubung, atau garis bawah untuk kode nomor.');
    }
    updateCode.run(numberCode, user.id);
    sendJson(response, 200, { user: publicUser({ ...user, numberCode }) });
  }

  const pending = new Set();
  const server = createServer((request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    const task = handle(request, response).catch((error) => {
      request.resume();
      if (response.destroyed) return;
      if (error instanceof RequestError) {
        sendJson(response, error.status, { error: error.message });
        return;
      }
      console.error('Permintaan Tasta gagal.', error);
      sendJson(response, 500, { error: 'Terjadi kesalahan pada server.' });
    });
    pending.add(task);
    task.finally(() => pending.delete(task));
  });
  server.once('close', () => {
    if (pending.size) {
      void Promise.allSettled(pending).then(() => db.close());
    } else {
      db.close();
    }
  });
  return server;
}
