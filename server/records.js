import { randomUUID } from 'node:crypto';
import { DOCUMENT_TYPES } from '../shared/document-types.js';

const recordFields = ['period', 'type', 'number', 'issuer', 'documentDate', 'notes', 'references', 'status'];
const documentTypes = new Set(DOCUMENT_TYPES.map(({ id }) => id));
const statuses = new Set(['perlu_verifikasi', 'terverifikasi']);
const maxAttachmentSize = 8 * 1024 * 1024;
const maxBase64Size = 4 * Math.ceil(maxAttachmentSize / 3);
export const maxAttachmentBodySize = maxBase64Size + 4096;

const oleHeader = Buffer.from('d0cf11e0a1b11ae1', 'hex');
const zipHeader = Buffer.from('504b0304', 'hex');
const jpegHeader = Buffer.from('ffd8ff', 'hex');
const fileHeaders = new Map([
  ['pdf', Buffer.from('%PDF-')],
  ['doc', oleHeader],
  ['docx', zipHeader],
  ['xls', oleHeader],
  ['xlsx', zipHeader],
  ['png', Buffer.from('89504e470d0a1a0a', 'hex')],
  ['jpg', jpegHeader],
  ['jpeg', jpegHeader],
]);

function isPeriod(value) {
  return typeof value === 'string' && /^(?!0000)\d{4}-(?:0[1-9]|1[0-2])$/.test(value);
}

export function isValidDate(value) {
  if (value === '') return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !isPeriod(value.slice(0, 7))) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function toRecord(row) {
  const { attachmentName, attachmentSize, ...record } = row;
  return {
    ...record,
    references: JSON.parse(record.references),
    attachment: attachmentName === null ? null : { name: attachmentName, size: attachmentSize },
  };
}

function recordValues(record) {
  return [
    record.period, record.type, record.number, record.issuer, record.documentDate,
    record.notes, JSON.stringify(record.references), record.status,
  ];
}

export function validateAttachment({ name, base64 }, RequestError, allowedTypes) {
  const extension = typeof name === 'string' && /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase();
  const signature = fileHeaders.get(extension);
  if (!signature || (allowedTypes && !allowedTypes.has(extension))
    || name.length > 255 || !name.isWellFormed() || /[\x00-\x1f\x7f\\/]/.test(name)) {
    throw new RequestError(400, 'Nama atau jenis file lampiran tidak didukung.');
  }
  if (typeof base64 !== 'string' || base64.length > maxBase64Size) {
    throw new RequestError(400, 'Ukuran lampiran melebihi 8 MiB atau isi file tidak valid.');
  }
  const content = Buffer.from(base64, 'base64');
  if (content.length > maxAttachmentSize || content.toString('base64') !== base64) {
    throw new RequestError(400, 'Ukuran lampiran melebihi 8 MiB atau isi file tidak valid.');
  }
  if (!content.subarray(0, signature.length).equals(signature)) {
    throw new RequestError(400, 'Isi lampiran tidak sesuai dengan jenis file.');
  }
  return { name, content };
}

export function createRecords(db, RequestError) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS records (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      id TEXT NOT NULL,
      period TEXT NOT NULL,
      type TEXT NOT NULL,
      number TEXT NOT NULL,
      issuer TEXT NOT NULL,
      document_date TEXT NOT NULL,
      notes TEXT NOT NULL,
      reference_numbers TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('perlu_verifikasi', 'terverifikasi')),
      PRIMARY KEY (user_id, id)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS records_by_period ON records(user_id, period);
    CREATE TABLE IF NOT EXISTS record_attachments (
      user_id TEXT NOT NULL,
      id TEXT NOT NULL,
      name TEXT NOT NULL,
      content BLOB NOT NULL,
      PRIMARY KEY (user_id, id),
      FOREIGN KEY (user_id, id) REFERENCES records(user_id, id) ON DELETE CASCADE
    ) STRICT;
  `);

  const selectRecords = `
    SELECT records.id, period, type, number, issuer, document_date AS documentDate,
      notes, reference_numbers AS "references", status, record_attachments.name AS attachmentName,
      length(record_attachments.content) AS attachmentSize
    FROM records LEFT JOIN record_attachments USING (user_id, id)
  `;
  const findRecords = db.prepare(`
    ${selectRecords} WHERE records.user_id = ? AND period = ? ORDER BY records.rowid DESC
  `);
  const findRecord = db.prepare(`${selectRecords} WHERE records.user_id = ? AND records.id = ?`);
  const insertRecord = db.prepare(`
    INSERT INTO records (user_id, id, period, type, number, issuer, document_date, notes, reference_numbers, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const updateRecord = db.prepare(`
    UPDATE records SET period = ?, type = ?, number = ?, issuer = ?, document_date = ?,
      notes = ?, reference_numbers = ?, status = ?
    WHERE user_id = ? AND id = ?
  `);
  const removeRecord = db.prepare('DELETE FROM records WHERE user_id = ? AND id = ?');
  const findAttachment = db.prepare('SELECT name, content FROM record_attachments WHERE user_id = ? AND id = ?');
  const upsertAttachment = db.prepare(`
    INSERT INTO record_attachments (user_id, id, name, content) VALUES (?, ?, ?, ?)
    ON CONFLICT (user_id, id) DO UPDATE SET name = excluded.name, content = excluded.content
  `);
  const removeAttachment = db.prepare('DELETE FROM record_attachments WHERE user_id = ? AND id = ?');

  function notFound() {
    return new RequestError(404, 'Dokumen tidak ditemukan.');
  }

  function getRecord(userId, id) {
    const row = findRecord.get(userId, id);
    if (!row) throw notFound();
    return toRecord(row);
  }

  function validateRecord(body) {
    if (Object.keys(body).length !== recordFields.length || !recordFields.every((field) => Object.hasOwn(body, field))) {
      throw new RequestError(400, 'Isian dokumen tidak valid.');
    }
    const { period, type, number, issuer, documentDate, notes, references, status } = body;
    if (!isPeriod(period)) throw new RequestError(400, 'Masukkan periode yang valid.');
    if (type !== '' && !documentTypes.has(type)) throw new RequestError(400, 'Pilih jenis dokumen yang valid.');
    if (typeof documentDate !== 'string' || !isValidDate(documentDate)) {
      throw new RequestError(400, 'Masukkan tanggal dokumen yang valid.');
    }
    if (!statuses.has(status)) throw new RequestError(400, 'Pilih status dokumen yang valid.');
    if ([number, issuer, notes].some((value) => typeof value !== 'string')
      || !Array.isArray(references) || references.some((value) => typeof value !== 'string')) {
      throw new RequestError(400, 'Isian dokumen tidak valid.');
    }
  }

  return {
    list(userId, period, query) {
      if (!isPeriod(period)) throw new RequestError(400, 'Masukkan periode yang valid.');
      const records = findRecords.all(userId, period).map(toRecord);
      const search = query.trim().toLowerCase();
      if (!search) return records;
      return records.filter(({ number, issuer, references }) => (
        [number, issuer, ...references].some((value) => value.toLowerCase().includes(search))
      ));
    },

    create(userId, body) {
      validateRecord(body);
      const id = randomUUID();
      insertRecord.run(userId, id, ...recordValues(body));
      return getRecord(userId, id);
    },

    update(userId, id, body) {
      getRecord(userId, id);
      validateRecord(body);
      updateRecord.run(...recordValues(body), userId, id);
      return getRecord(userId, id);
    },

    remove(userId, id) {
      if (!removeRecord.run(userId, id).changes) throw notFound();
    },

    getAttachment(userId, id) {
      const attachment = findAttachment.get(userId, id);
      if (!attachment) throw new RequestError(404, 'Lampiran tidak ditemukan.');
      return attachment;
    },

    saveAttachment(userId, id, body) {
      getRecord(userId, id);
      const { name, content } = validateAttachment(body, RequestError);
      upsertAttachment.run(userId, id, name, content);
      return getRecord(userId, id);
    },

    removeAttachment(userId, id) {
      getRecord(userId, id);
      removeAttachment.run(userId, id);
      return getRecord(userId, id);
    },
  };
}
