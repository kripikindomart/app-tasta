import { isValidDate, validateAttachment } from './records.js';

export const profileFields = [
  'name', 'position', 'organization', 'contractNumber', 'contractDate', 'contractStart',
  'contractEnd', 'project', 'ppk', 'kpa',
];
const dateFields = ['contractDate', 'contractStart', 'contractEnd'];
const sourceFileTypes = new Set(['pdf', 'png', 'jpg', 'jpeg']);
const emptyProfile = Object.fromEntries(profileFields.map((field) => [field, '']));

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
  `);

  const find = db.prepare('SELECT profile FROM package_profiles WHERE user_id = ?');
  const upsert = db.prepare(`
    INSERT INTO package_profiles (user_id, profile) VALUES (?, ?)
    ON CONFLICT (user_id) DO UPDATE SET profile = excluded.profile
  `);
  const findMetadata = db.prepare('SELECT source, name, length(content) AS size FROM package_sources WHERE user_id = ?');
  const findSource = db.prepare('SELECT name, content FROM package_sources WHERE user_id = ? AND source = ?');
  const findSources = db.prepare('SELECT source, name, content FROM package_sources WHERE user_id = ?');
  const upsertSource = db.prepare(`
    INSERT INTO package_sources (user_id, source, name, content) VALUES (?, ?, ?, ?)
    ON CONFLICT (user_id, source) DO UPDATE SET name = excluded.name, content = excluded.content
  `);
  const deleteSource = db.prepare('DELETE FROM package_sources WHERE user_id = ? AND source = ?');

  function profileFor(user) {
    const row = find.get(user.id);
    return row ? JSON.parse(row.profile) : { ...emptyProfile, name: user.name };
  }

  function view(user) {
    const sources = emptySources();
    for (const { source, name, size } of findMetadata.all(user.id)) {
      sources[source] = { name, size };
    }
    return { profile: profileFor(user), sources };
  }

  return {
    view,

    save(user, body) {
      if (profileFields.some((field) => typeof body[field] !== 'string')) {
        throw new RequestError(400, 'Isian profil kontrak harus berupa teks.');
      }
      const profile = Object.fromEntries(profileFields.map((field) => [field, body[field].trim()]));
      if (Object.values(profile).some((value) => value.length > 250 || !value.isWellFormed()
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
      return view(user);
    },

    download(user, source) {
      const attachment = findSource.get(user.id, source);
      if (!attachment) throw new RequestError(404, 'Berkas sumber tidak ditemukan.');
      return attachment;
    },

    upload(user, source, body) {
      const { name, content } = validateAttachment(body, RequestError, sourceFileTypes);
      upsertSource.run(user.id, source, name, content);
      return view(user);
    },

    remove(user, source) {
      deleteSource.run(user.id, source);
      return view(user);
    },

    inputs(user) {
      const sources = emptySources();
      for (const { source, name, content } of findSources.all(user.id)) {
        sources[source] = { name, content: Buffer.from(content.buffer, content.byteOffset, content.byteLength) };
      }
      return { profile: profileFor(user), sources };
    },
  };
}
