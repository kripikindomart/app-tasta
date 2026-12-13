import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { packageOutputsForFlow, packageSourcesForFlow, PAPER_SIZES } from '../shared/package-output.js';

const paperSizes = new Set(['', ...PAPER_SIZES]);
const formats = new Set(['pdf', 'docx', 'both']);
const templateFields = new Set(['key', 'title', 'enabled', 'paper', 'openingText', 'numberSeries']);
const editableSeries = new Set(['surat_penyerahan', 'kwitansi']);
const requiredNumberOwners = new Set(['sendiri', 'resmi', 'referensi']);
const previewLifetime = 15 * 60 * 1000;

function normalizeNumber(number) {
  return number.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
}

function numberEntries(context) {
  return context.documents.flatMap(({ key, label, owner }) => {
    const number = context.numbers[key];
    if (!number?.trim()) return [];
    return [{
      key, label, owner, number, normalized: normalizeNumber(number),
      namespace: owner === 'sendiri' ? owner : `${owner}:${key}`,
    }];
  });
}

function defaultsFor(flow) {
  return packageOutputsForFlow(flow).map(({ key, title }) => ({
    key, title, enabled: true, paper: '', openingText: '', numberSeries: '',
  }));
}

function isSafeText(value, maxLength) {
  return typeof value === 'string' && value.length <= maxLength && value.isWellFormed()
    && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ufffe\uffff]/u.test(value);
}

function canonicalJson(value, depth = 0) {
  if (depth > 24) throw new RangeError('Preview request nesting is too deep.');
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map((item) => canonicalJson(item, depth + 1)).join(',') + ']';
  return '{' + Object.keys(value).sort().map((key) => (
    JSON.stringify(key) + ':' + canonicalJson(value[key], depth + 1)
  )).join(',') + '}';
}

function hash(value) {
  return createHash('sha256').update(value).digest('base64url');
}

export function createPackageReview(db, RequestError) {
  const previewSecret = randomBytes(32);
  db.exec(`
    CREATE TABLE IF NOT EXISTS package_templates (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      flow TEXT NOT NULL CHECK (flow IN ('LS', 'UP')),
      key TEXT NOT NULL,
      title TEXT NOT NULL,
      enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
      paper TEXT NOT NULL,
      opening_text TEXT NOT NULL,
      number_series TEXT NOT NULL,
      PRIMARY KEY (user_id, flow, key)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS package_number_ledger (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      month TEXT NOT NULL,
      document_key TEXT NOT NULL,
      issuer_namespace TEXT NOT NULL,
      normalized_number TEXT NOT NULL,
      number TEXT NOT NULL,
      recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id, month, document_key, issuer_namespace, normalized_number)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS package_ledger_by_number
      ON package_number_ledger(user_id, issuer_namespace, normalized_number, month);
  `);

  const findTemplates = db.prepare(`
    SELECT key, title, enabled, paper, opening_text AS openingText, number_series AS numberSeries FROM package_templates
    WHERE user_id = ? AND flow = ?
  `);
  const upsertTemplate = db.prepare(`
    INSERT INTO package_templates(user_id, flow, key, title, enabled, paper, opening_text, number_series)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, flow, key) DO UPDATE SET
      title = excluded.title, enabled = excluded.enabled, paper = excluded.paper,
      opening_text = excluded.opening_text, number_series = excluded.number_series
  `);
  const findHistory = db.prepare(`
    SELECT DISTINCT month FROM package_number_ledger
    WHERE user_id = ? AND issuer_namespace = ? AND normalized_number = ? AND month <> ?
    ORDER BY month DESC
  `);
  const insertHistory = db.prepare(`
    INSERT INTO package_number_ledger(user_id, month, document_key, issuer_namespace, normalized_number, number)
    VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING
  `);

  function transaction(run) {
    db.exec('BEGIN');
    try {
      run();
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function requireFlow(flow) {
    if (flow !== 'LS' && flow !== 'UP') throw new RequestError(400, 'Pilih jalur LS atau UP.');
  }

  function list(userId, flow, demo = false) {
    requireFlow(flow);
    const defaults = defaultsFor(flow);
    if (demo) return defaults;
    const saved = new Map(findTemplates.all(userId, flow).map(({ enabled, ...template }) => (
      [template.key, { ...template, enabled: Boolean(enabled) }]
    )));
    return defaults.map((template) => saved.get(template.key) ?? template);
  }

  function save(userId, flow, templates) {
    requireFlow(flow);
    const known = new Map(defaultsFor(flow).map((template) => [template.key, template]));
    if (!Array.isArray(templates) || templates.length > known.size) {
      throw new RequestError(400, 'Templat dokumen tidak valid.');
    }
    const seen = new Set();
    const updates = templates.map((template) => {
      if (!template || typeof template !== 'object' || Array.isArray(template)
        || Object.keys(template).some((key) => !templateFields.has(key))) {
        throw new RequestError(400, 'Templat dokumen tidak valid.');
      }
      const { key, enabled, paper = '', openingText = '', numberSeries = '' } = template;
      const standard = known.get(key);
      const title = template.title ?? standard?.title;
      if (!standard || seen.has(key) || typeof enabled !== 'boolean' || !paperSizes.has(paper)
        || !isSafeText(title, 120) || !title.trim() || /[\t\r\n]/u.test(title) || !isSafeText(openingText, 1200)
        || typeof numberSeries !== 'string'
        || (numberSeries !== '' && (!editableSeries.has(key) || !/^[A-Z0-9]{1,12}$/.test(numberSeries)))) {
        throw new RequestError(400, 'Isian templat dokumen tidak valid.');
      }
      seen.add(key);
      return { key, title: title.trim(), enabled, paper, openingText: openingText.trim().replace(/\r\n?/g, '\n'), numberSeries };
    });
    transaction(() => {
      for (const { key, title, enabled, paper, openingText, numberSeries } of updates) {
        upsertTemplate.run(userId, flow, key, title, Number(enabled), paper, openingText, numberSeries);
      }
    });
    return list(userId, flow);
  }

  function validateReviewSelection(body, templates) {
    if (body.format !== undefined && !formats.has(body.format)) {
      throw new RequestError(400, 'Pilih format PDF, Word, atau keduanya.');
    }
    if (body.paper !== undefined && !paperSizes.has(body.paper)) {
      throw new RequestError(400, 'Pilih ukuran kertas yang tersedia.');
    }
    if (body.reviewed !== undefined) {
      const known = new Set(templates.map(({ key }) => key));
      if (!Array.isArray(body.reviewed) || body.reviewed.length > known.size
        || body.reviewed.some((key) => !known.has(key))) {
        throw new RequestError(400, 'Daftar dokumen yang diperiksa tidak valid.');
      }
      if (new Set(body.reviewed).size !== body.reviewed.length) {
        throw new RequestError(400, 'Daftar dokumen yang diperiksa memuat duplikat.');
      }
    }
  }

  function previewSnapshot(user, session, body, profile, templates, sources) {
    const { reviewed, previewReceipts, format, ...request } = body;
    const sourceFingerprints = Object.fromEntries(Object.entries(sources).map(([key, source]) => [
      key, source ? { name: source.name, contentHash: hash(source.content) } : null,
    ]));
    try {
      return hash(canonicalJson({ user, session, request, profile, templates, sourceFingerprints }));
    } catch (error) {
      if (error instanceof RangeError) throw new RequestError(400, 'Struktur permintaan pratinjau tidak valid.');
      throw error;
    }
  }

  function signature(snapshot, key, expires) {
    return createHmac('sha256', previewSecret).update(`${snapshot}.${key}.${expires}`).digest();
  }

  function issueReceipt(snapshot, key) {
    const expires = Date.now() + previewLifetime;
    return `${expires}.${signature(snapshot, key, expires).toString('base64url')}`;
  }

  function requireReceipts(body, templates, snapshot) {
    const receipts = body.previewReceipts;
    const reviewed = new Set(body.reviewed);
    const active = templates.filter(({ enabled }) => enabled);
    if (!Array.isArray(body.reviewed) || active.some(({ key }) => !reviewed.has(key))
      || !receipts || typeof receipts !== 'object' || Array.isArray(receipts)) {
      throw new RequestError(400, 'Buka semua dokumen aktif dalam pratinjau sebelum mengunduh ZIP.');
    }
    const known = new Set(templates.map(({ key }) => key));
    if (Object.keys(receipts).some((key) => !known.has(key))) {
      throw new RequestError(400, 'Daftar bukti pratinjau tidak valid.');
    }
    for (const { key, title } of active) {
      const receipt = receipts[key];
      const parts = typeof receipt === 'string' && /^(\d{13})\.([A-Za-z0-9_-]{43})$/u.exec(receipt);
      if (!parts || Number(parts[1]) <= Date.now()
        || !timingSafeEqual(Buffer.from(signature(snapshot, key, parts[1]).toString('base64url')), Buffer.from(parts[2]))) {
        throw new RequestError(400, `Buka kembali pratinjau ${title} sebelum mengunduh ZIP.`);
      }
    }
  }

  function review(userId, context, templates, sources, request) {
    const demo = request.demo === true;
    const issues = new Set(context.missing ?? []);
    const byKey = new Map();
    const groups = new Map();
    function flag(key, issue) {
      issues.add(issue);
      if (!byKey.has(key)) byKey.set(key, []);
      byKey.get(key).push(issue);
    }

    for (const entry of numberEntries(context)) {
      const groupKey = JSON.stringify([entry.namespace, entry.normalized]);
      if (!groups.has(groupKey)) groups.set(groupKey, []);
      groups.get(groupKey).push(entry);
      for (const warning of context.numberChecks?.[entry.key] ?? []) flag(entry.key, warning);
      if (demo) continue;
      const months = findHistory.all(userId, entry.namespace, entry.normalized, context.month).map(({ month }) => month);
      if (months.length) {
        const issuer = entry.owner === 'sendiri' ? 'nomor sendiri' : entry.label;
        flag(entry.key, `${entry.label}: ${entry.number} pernah dipakai pada ${months.join(', ')} dalam kelompok ${issuer}. Periksa sebelum digunakan ulang.`);
      }
    }
    for (const entries of groups.values()) {
      if (entries.length < 2) continue;
      const [{ number, owner }] = entries;
      const issuer = owner === 'sendiri' ? 'nomor sendiri' : 'dokumen dari penerbit yang sama';
      const issue = `Nomor ${number} terulang pada ${entries.map(({ label }) => label).join(', ')} dalam kelompok ${issuer}.`;
      for (const { key } of entries) flag(key, issue);
    }

    const resumeFields = [
      ['alamat', context.resume?.address],
      ['nama bank', context.resume?.bankName],
      ['nomor rekening', context.resume?.bankAccount],
      ['NPWP', context.resume?.taxNumber],
      ['nilai kontrak', context.resume?.contractValue],
      ['kode kegiatan/output/akun', context.resume?.budgetAccount],
      ['cara dan termin pembayaran', context.resume?.contractPaymentTerms],
      ['nomor dan tanggal DIPA', context.numbers.dipa && context.documentDates.dipa],
      ['nomor dan tanggal SPK', context.profile.contractNumber && context.profile.contractDate],
    ];
    const resumeTemplate = templates.find(({ key }) => key === 'resume_kontrak');
    const missingResume = resumeFields.filter(([, value]) => !value?.trim()).map(([label]) => label);
    if (resumeTemplate?.enabled && missingResume.length) {
      flag('resume_kontrak', 'Lengkapi isian Resume Kontrak: ' + missingResume.join(', ') + '.');
    }
    const documents = new Map(context.documents.map((document) => [document.key, document]));
    const rows = templates.map(({ key, title, enabled }) => {
      const number = context.numbers[key] ?? '';
      const date = context.documentDates[key] ?? '';
      if (!enabled) return { key, title, status: 'disabled', issues: [], number, date, availableFormats: [] };
      const missing = requiredNumberOwners.has(documents.get(key)?.owner) && !number.trim();
      if (missing) flag(key, `Nomor belum diisi: ${title}.`);
      const rowIssues = byKey.get(key) ?? [];
      const status = missing ? 'missing' : rowIssues.length ? 'needs_review' : 'ready';
      return { key, title, status, issues: rowIssues, number, date, availableFormats: ['pdf', 'docx'] };
    });

    for (const { key, title } of packageSourcesForFlow(context.flow)) {
      const source = demo ? null : sources[key];
      const rowKey = key === 'spk' || key === 'kak' ? `${key}_scan` : key;
      const rowIssues = source ? [] : [
        demo ? `Contoh ${title} tidak memuat berkas unggahan akun.` : `Berkas sumber belum diunggah: ${title}.`,
      ];
      for (const issue of rowIssues) issues.add(issue);
      rows.push({ key: rowKey, title, status: source ? 'ready' : 'missing', issues: rowIssues, number: '', date: '', availableFormats: [] });
    }
    return { rows, issues: [...issues] };
  }

  function record(userId, context) {
    transaction(() => {
      for (const { key, namespace, normalized, number } of numberEntries(context)) {
        insertHistory.run(userId, context.month, key, namespace, normalized, number);
      }
    });
  }

  return { list, save, review, record, validateReviewSelection, previewSnapshot, issueReceipt, requireReceipts };
}
