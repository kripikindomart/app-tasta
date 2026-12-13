import React, { useEffect, useRef, useState } from 'react';
import { DOCUMENT_TYPES } from '../shared/document-types.js';
import { archiveRequest, readAttachment, saveDownload } from './archive-api.js';

export default function RecordEditor({ accountId, initialRecord, period, onDismiss, onSave, onRefresh, onSessionError }) {
  const dialog = useRef(null);
  const [record, setRecord] = useState(initialRecord);
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    const modal = dialog.current;
    modal.showModal();
    return () => modal.close();
  }, []);

  async function save(event) {
    event.preventDefault();
    if (pending) return;
    const fields = new FormData(event.currentTarget);
    const file = fields.get('attachment');
    fields.delete('attachment');
    const payload = Object.fromEntries(fields);
    payload.references = payload.references.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);

    setPending('save');
    setError('');
    setFeedback('');
    let saved;
    try {
      const attachment = file?.name ? await readAttachment(file) : null;
      const path = record ? `/api/records/${encodeURIComponent(record.id)}` : '/api/records';
      const result = await archiveRequest(accountId, path, { method: record ? 'PATCH' : 'POST', data: payload });
      saved = result.record;
      setRecord(saved);
      if (attachment) {
        const resultWithFile = await archiveRequest(accountId, `/api/records/${encodeURIComponent(saved.id)}/attachment`, { method: 'PUT', data: attachment });
        saved = resultWithFile.record;
      }
      onSave(saved);
    } catch (requestError) {
      if (onSessionError(requestError)) return;
      if (saved) {
        onRefresh();
        setError(`Dokumen tersimpan. Lampiran belum tersimpan. ${requestError.message}`);
      } else {
        setError(requestError.message);
      }
    } finally {
      setPending('');
    }
  }

  async function changeAttachment(action) {
    if (pending) return;
    if (action === 'delete' && !window.confirm(`Hapus lampiran “${record.attachment.name}”?`)) return;
    setPending(action);
    setError('');
    setFeedback('');
    try {
      const path = `/api/records/${encodeURIComponent(record.id)}/attachment`;
      if (action === 'download') {
        const { blob, name } = await archiveRequest(accountId, path, { download: true });
        saveDownload(blob, name || record.attachment.name);
      } else {
        const result = await archiveRequest(accountId, path, { method: 'DELETE' });
        setRecord(result.record);
        onRefresh();
        setFeedback('Lampiran dihapus.');
      }
    } catch (requestError) {
      if (!onSessionError(requestError)) setError(requestError.message);
    } finally {
      setPending('');
    }
  }

  return (
    <dialog ref={dialog} className="record-dialog" aria-labelledby="record-editor-title" onCancel={(event) => { event.preventDefault(); if (!pending) onDismiss(); }}>
      <div className="record-editor-heading">
        <h2 id="record-editor-title">{record ? 'Sunting dokumen' : 'Tambah dokumen'}</h2>
        <button className="button button-outline" type="button" onClick={onDismiss} disabled={Boolean(pending)}>Tutup</button>
      </div>
      <form className="record-editor-form" onSubmit={save}>
        <fieldset disabled={Boolean(pending)} className="editor-fields">
          <label className="field">Bulan arsip
            <input name="period" type="month" min="0001-01" max="9999-12" defaultValue={record?.period ?? period} required />
          </label>
          <label className="field">Jenis dokumen
            <select name="type" defaultValue={record?.type ?? ''}>
              <option value="">Belum diklasifikasi</option>
              {DOCUMENT_TYPES.map((type) => <option value={type.id} key={type.id}>{type.label}</option>)}
            </select>
          </label>
          <label className="field editor-wide">Nomor dokumen sendiri
            <input className="code-input" name="number" defaultValue={record?.number} placeholder="Isi jika nomor sudah diterima" spellCheck={false} />
          </label>
          <label className="field">Instansi atau penerbit
            <input name="issuer" defaultValue={record?.issuer} />
          </label>
          <label className="field">Tanggal dokumen
            <input name="documentDate" type="date" defaultValue={record?.documentDate} />
          </label>
          <label className="field editor-wide">Nomor referensi
            <textarea className="code-input" name="references" rows={3} defaultValue={record?.references.join('\n')} aria-describedby="references-hint" spellCheck={false} />
            <span className="field-hint" id="references-hint">Tulis satu nomor dokumen rujukan per baris.</span>
          </label>
          <label className="field editor-wide">Status
            <select name="status" defaultValue={record?.status ?? 'perlu_verifikasi'}>
              <option value="perlu_verifikasi">Perlu verifikasi</option>
              <option value="terverifikasi">Terverifikasi</option>
            </select>
          </label>
          <label className="field editor-wide">Catatan
            <textarea name="notes" rows={3} defaultValue={record?.notes} />
          </label>
          <div className="attachment-editor editor-wide">
            {record?.attachment && (
              <div className="attachment-current">
                <p>{record.attachment.name}</p>
                <button className="text-action" type="button" onClick={() => changeAttachment('download')}>{pending === 'download' ? 'Mengunduh…' : 'Unduh'}</button>
                <button className="text-action danger-text" type="button" onClick={() => changeAttachment('delete')}>{pending === 'delete' ? 'Menghapus…' : 'Hapus lampiran'}</button>
              </div>
            )}
            <label className="field">{record?.attachment ? 'Ganti lampiran (opsional)' : 'Lampiran (opsional)'}
              <input name="attachment" type="file" aria-describedby="attachment-hint" accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg" />
              <span className="field-hint" id="attachment-hint">PDF, DOC, DOCX, XLS, XLSX, PNG, JPG, atau JPEG. Maksimal 8 MiB.</span>
            </label>
          </div>
        </fieldset>
        {error && <p className="feedback error" role="alert">{error}</p>}
        {feedback && <p className="feedback success" role="status">{feedback}</p>}
        <button className="button button-primary" type="submit" disabled={Boolean(pending)}>{pending === 'save' ? 'Menyimpan…' : 'Simpan dokumen'}</button>
      </form>
    </dialog>
  );
}
