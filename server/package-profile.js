import { PACKAGE_SOURCES } from '../shared/package-output.js';
import { isValidDate, validateAttachment } from './records.js';

const profileFields = [
  'name', 'position', 'organization', 'contractNumber', 'contractDate', 'contractStart',
  'contractEnd', 'project', 'ppk', 'kpa',
];
const optionalProfileFields = new Set([
  'address', 'bankName', 'bankAccount', 'taxNumber', 'contractValue', 'contractPaymentTerms',
  'budgetAccount', 'workVolume', 'terms',
]);
const allowedProfileFields = new Set([...profileFields, ...optionalProfileFields]);
const dateFields = ['contractDate', 'contractStart', 'contractEnd'];
const sourceFileTypes = new Set(['pdf', 'png', 'jpg', 'jpeg']);
const reportFileTypes = new Set([...sourceFileTypes, 'docx']);
const emptyProfile = Object.fromEntries(profileFields.map((field) => [field, '']));

const sourceKeys = new Set(PACKAGE_SOURCES.map(({ key }) => key));
const monthlySources = new Set(['laporan_bulanan', 'spby_scan', 'spp_ls_scan']);
export const isPackageSource = (key) => sourceKeys.has(key);

function emptySources() {
  return { spk: null, kak: null };
}

export function createPackageProfiles(db, RequestError) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS package_profiles (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      profile TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS package_sources (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      source TEXT NOT NULL CHECK (source IN ('spk', 'kak')),
      name TEXT NOT NULL,
      content BLOB NOT NULL,
      PRIMARY KEY (user_id, source)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS package_additional_sources (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      source TEXT NOT NULL,
      month TEXT NOT NULL,
      name TEXT NOT NULL,
      content BLOB NOT NULL,
      CHECK (
        (source IN ('summary_report', 'rekening_npwp') AND month = '')
        OR (source IN ('laporan_bulanan', 'spby_scan', 'spp_ls_scan') AND month <> '')
      ),
      PRIMARY KEY (user_id, source, month)
    ) STRICT;
  `);

  const find = db.prepare('SELECT profile FROM package_profiles WHERE user_id = ?');
  const upsert = db.prepare(`
    INSERT INTO package_profiles (user_id, profile) VALUES (?, ?)
    ON CONFLICT (user_id) DO UPDATE SET profile = excluded.profile
  `);
  const core = {
    findMetadata: db.prepare('SELECT source, name, length(content) AS size FROM package_sources WHERE user_id = ?'),
    findSources: db.prepare('SELECT source, name, content FROM package_sources WHERE user_id = ?'),
    findSource: db.prepare('SELECT name, content FROM package_sources WHERE user_id = ? AND source = ?'),
    upsertSource: db.prepare(`
      INSERT INTO package_sources (user_id, source, name, content) VALUES (?, ?, ?, ?)
      ON CONFLICT (user_id, source) DO UPDATE SET name = excluded.name, content = excluded.content
    `),
    deleteSource: db.prepare('DELETE FROM package_sources WHERE user_id = ? AND source = ?'),
  };
  const additional = {
    findMetadata: db.prepare(`
      SELECT source, name, length(content) AS size FROM package_additional_sources WHERE user_id = ? AND month IN ('', ?)
    `),
    findSources: db.prepare(`
      SELECT source, name, content FROM package_additional_sources WHERE user_id = ? AND month IN ('', ?)
    `),
    findSource: db.prepare('SELECT name, content FROM package_additional_sources WHERE user_id = ? AND source = ? AND month = ?'),
    upsertSource: db.prepare(`
      INSERT INTO package_additional_sources (user_id, source, name, content, month) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (user_id, source, month) DO UPDATE SET name = excluded.name, content = excluded.content
    `),
    deleteSource: db.prepare('DELETE FROM package_additional_sources WHERE user_id = ? AND source = ? AND month = ?'),
  };

  function requireMonth(month) {
    if (typeof month !== 'string' || !/^(?!0000)\d{4}-(?:0[1-9]|1[0-2])$/.test(month)) {
      throw new RequestError(400, 'Pilih bulan laporan yang valid.');
    }
  }

  function scopeFor(source, month) {
    if (month != null || monthlySources.has(source)) requireMonth(month);
    if (source === 'spk' || source === 'kak') return { store: core, params: [] };
    return { store: additional, params: [monthlySources.has(source) ? month : ''] };
  }

  function profileFor(user) {
    const row = find.get(user.id);
    return row ? JSON.parse(row.profile) : { ...emptyProfile, name: user.name };
  }

  function view(user, month) {
    if (month != null) requireMonth(month);
    const sources = emptySources();
    for (const { source, name, size } of [...core.findMetadata.all(user.id), ...additional.findMetadata.all(user.id, month ?? '')]) {
      sources[source] = { name, size };
    }
    return { profile: profileFor(user), sources };
  }

  return {
    view,

    save(user, body, month) {
      if (month != null) requireMonth(month);
      if (!profileFields.every((field) => Object.hasOwn(body, field))
        || Object.keys(body).some((field) => !allowedProfileFields.has(field))) {
        throw new RequestError(400, 'Isian profil kontrak tidak valid.');
      }
      const fields = Object.keys(body);
      if (fields.some((field) => typeof body[field] !== 'string')) {
        throw new RequestError(400, 'Isian profil kontrak harus berupa teks.');
      }
      const next = Object.fromEntries(fields.map((field) => [
        field, (optionalProfileFields.has(field) ? body[field].replace(/[\r\n\t]+/g, ' ') : body[field]).trim(),
      ]));
      const profile = { ...profileFor(user), ...next };
      for (const field of optionalProfileFields) {
        if (profile[field] === '') delete profile[field];
      }
      if (Object.entries(profile).some(([field, value]) => value.length > (optionalProfileFields.has(field) ? 600 : 250) || !value.isWellFormed()
        || /[\u0000-\u001f\u007f\ufffe\uffff]/u.test(value))) {
        throw new RequestError(400, 'Isian profil kontrak tidak valid.');
      }
      if (dateFields.some((field) => !isValidDate(profile[field]))) {
        throw new RequestError(400, 'Masukkan tanggal kontrak yang valid.');
      }
      if (profile.contractStart && profile.contractEnd && profile.contractStart > profile.contractEnd) {
        throw new RequestError(400, 'Tanggal akhir kontrak harus sama atau setelah tanggal mulai.');
      }
      upsert.run(user.id, JSON.stringify(profile));
      return view(user, month);
    },

    download(user, source, month) {
      const { store, params } = scopeFor(source, month);
      const attachment = store.findSource.get(user.id, source, ...params);
      if (!attachment) throw new RequestError(404, 'Berkas sumber tidak ditemukan.');
      return attachment;
    },

    upload(user, source, body, month) {
      const { store, params } = scopeFor(source, month);
      const allowedTypes = source === 'summary_report' || source === 'laporan_bulanan' ? reportFileTypes : sourceFileTypes;
      const { name, content } = validateAttachment(body, RequestError, allowedTypes);
      store.upsertSource.run(user.id, source, name, content, ...params);
      return view(user, month);
    },

    remove(user, source, month) {
      const { store, params } = scopeFor(source, month);
      store.deleteSource.run(user.id, source, ...params);
      return view(user, month);
    },

    inputs(user, month, demo = false) {
      if (demo) return { profile: {}, sources: {} };
      requireMonth(month);
      const sources = emptySources();
      for (const { source, name, content } of [...core.findSources.all(user.id), ...additional.findSources.all(user.id, month)]) {
        sources[source] = { name, content: Buffer.from(content.buffer, content.byteOffset, content.byteLength) };
      }
      return { profile: profileFor(user), sources };
    },
  };
}
