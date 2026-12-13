import React, { useEffect, useState } from 'react';
import { DOCUMENT_TYPES } from '../shared/document-types.js';
import { archiveCsv, archiveRequest, recordsPath, saveDownload } from './archive-api.js';
import RecordEditor from './RecordEditor.jsx';
import './archive.css';

const typesById = new Map(DOCUMENT_TYPES.map((type) => [type.id, type]));
const checklistGroups = new Map();
for (const type of DOCUMENT_TYPES) {
  const group = checklistGroups.get(type.group) ?? [];
  group.push(type);
  checklistGroups.set(type.group, group);
}

const typeLabel = (id) => typesById.get(id)?.label ?? 'Belum diklasifikasi';
const statusLabel = (status) => status === 'terverifikasi' ? 'Terverifikasi' : 'Perlu verifikasi';
const dateFormat = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeZone: 'UTC' });
const monthFormat = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' });

function currentPeriod() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function Checklist({ records }) {
  const counts = new Map();
  for (const { type, status } of records) {
    const count = counts.get(type) ?? { verified: 0, pending: 0 };
    if (status === 'terverifikasi') count.verified += 1;
    else count.pending += 1;
    counts.set(type, count);
  }

  return (
    <section className="sheet month-checklist" aria-labelledby="checklist-title">
      <header className="sheet-header"><h2 id="checklist-title">Checklist bulanan</h2></header>
      <div className="checklist-main">
        <p className="field-hint">Catatan ketersediaan dokumen bulan ini menurut jenisnya.</p>
        {Array.from(checklistGroups, ([group, types], index) => (
          <details key={group} open={index === 0}>
            <summary>{group} <span className="checklist-count" aria-label={`${types.filter(({ id }) => counts.has(id)).length} dari ${types.length} jenis tercatat`}>{types.filter(({ id }) => counts.has(id)).length}/{types.length}</span></summary>
            <ul className="checklist-types">
              {types.map(({ id, label }) => {
                const count = counts.get(id);
                return (
                  <li key={id}>
                    <span className="checklist-type-label">{label}</span>
                    <span className="checklist-state">
                      {!count && <span className="status-tag absent">Belum ada</span>}
                      {Boolean(count?.verified) && <span className="status-tag verified">{count.verified} terverifikasi</span>}
                      {Boolean(count?.pending) && <span className="status-tag pending">{count.pending} perlu verifikasi</span>}
                    </span>
                  </li>
                );
              })}
            </ul>
          </details>
        ))}
        {counts.has('') && <p className="field-hint">{counts.get('').verified + counts.get('').pending} dokumen belum diklasifikasi.</p>}
      </div>
    </section>
  );
}

function DocumentTable({ records, onEdit, onDelete, pendingDelete }) {
  return (
    <div className="archive-table-wrap">
      <table className="archive-table" role="table">
        <thead role="rowgroup"><tr role="row"><th scope="col">Dokumen</th><th scope="col">Referensi</th><th scope="col">Status</th><th scope="col">Tindakan</th></tr></thead>
        <tbody role="rowgroup">
          {records.map((record) => (
            <tr key={record.id} role="row">
              <td className="document-cell" role="cell">
                <span className="document-type">{typeLabel(record.type)}</span>
                <span className={record.number ? 'document-number' : 'muted-line'}>{record.number || 'Belum bernomor'}</span>
                {record.issuer && <span className="muted-line">{record.issuer}</span>}
                {record.documentDate && <time className="muted-line" dateTime={record.documentDate}>{dateFormat.format(new Date(`${record.documentDate}T00:00:00Z`))}</time>}
                {record.attachment && <span className="muted-line">Lampiran: {record.attachment.name}</span>}
              </td>
              <td className="reference-cell" role="cell">
                <span className="mobile-reference-label" aria-hidden="true">Referensi</span>
                {record.references.length > 0
                  ? <ul className="reference-list">{record.references.map((reference, index) => <li key={`${index}-${reference}`}>{reference}</li>)}</ul>
                  : <span className="muted-line">—</span>}
              </td>
              <td role="cell"><span className={`status-tag ${record.status === 'terverifikasi' ? 'verified' : 'pending'}`}>{statusLabel(record.status)}</span></td>
              <td role="cell"><div className="row-actions">
                <button className="text-action" type="button" onClick={(event) => onEdit(record, event.currentTarget)} disabled={Boolean(pendingDelete)}>Sunting</button>
                <button className="text-action danger-text" type="button" onClick={() => onDelete(record)} disabled={Boolean(pendingDelete)}>{pendingDelete === record.id ? 'Menghapus…' : 'Hapus'}</button>
              </div></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Archive({ accountId, onSessionError }) {
  const [period, setPeriod] = useState(currentPeriod);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState(null);
  const [editor, setEditor] = useState(null);
  const [pendingDelete, setPendingDelete] = useState('');
  const [exporting, setExporting] = useState(false);
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    async function getRecords() {
      try {
        const all = archiveRequest(accountId, recordsPath(period), options);
        const filtered = query ? archiveRequest(accountId, recordsPath(period, query), options) : all;
        const [month, matches] = await Promise.all([all, filtered]);
        if (!controller.signal.aborted) setResult({ period, query, revision, all: month.records, matches: matches.records });
      } catch (error) {
        if (controller.signal.aborted) return;
        if (!onSessionError(error)) setResult({ period, query, revision, error: error.message });
        controller.abort();
      }
    }
    getRecords();
    return () => controller.abort();
  }, [accountId, onSessionError, period, query, revision]);

  const listing = result?.period === period && result.query === query && result.revision === revision ? result : null;
  const monthLabel = monthFormat.format(new Date(`${period}-01T00:00:00Z`));

  function refresh() {
    setRevision((value) => value + 1);
  }

  function clearSearch() {
    setSearch('');
    setQuery('');
  }

  function openEditor(record, trigger) {
    setFeedback(null);
    setEditor({ record, trigger });
  }

  function closeEditor() {
    const trigger = editor.trigger;
    setEditor(null);
    window.requestAnimationFrame(() => {
      (trigger.isConnected ? trigger : document.getElementById('add-document'))?.focus();
    });
  }

  function afterSave(record) {
    closeEditor();
    if (record.period !== period) {
      clearSearch();
      setPeriod(record.period);
    }
    setFeedback({ type: 'success', message: 'Dokumen disimpan.' });
    refresh();
  }

  async function deleteRecord(record) {
    if (pendingDelete || !window.confirm(`Hapus dokumen “${record.number || typeLabel(record.type)}”? Lampiran ikut dihapus.`)) return;
    setPendingDelete(record.id);
    setFeedback(null);
    try {
      await archiveRequest(accountId, `/api/records/${encodeURIComponent(record.id)}`, { method: 'DELETE' });
      setFeedback({ type: 'success', message: 'Dokumen dihapus.' });
      document.getElementById('add-document').focus();
      refresh();
    } catch (error) {
      if (!onSessionError(error)) setFeedback({ type: 'error', message: error.message });
    } finally {
      setPendingDelete('');
    }
  }

  async function exportMonth() {
    if (exporting) return;
    setExporting(true);
    setFeedback(null);
    try {
      const { records } = await archiveRequest(accountId, recordsPath(period));
      const csv = archiveCsv(records, typeLabel, statusLabel);
      saveDownload(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `arsip-tasta-${period}.csv`);
    } catch (error) {
      if (!onSessionError(error)) setFeedback({ type: 'error', message: error.message });
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="archive-layout">
      <section className="sheet archive-register" aria-labelledby="archive-title">
        <header className="sheet-header register-heading">
          <h2 id="archive-title">Arsip penggajian</h2>
          <button id="add-document" type="button" className="button button-primary" onClick={(event) => openEditor(null, event.currentTarget)}>Tambah dokumen</button>
        </header>
        <div className="archive-toolbar">
          <label className="field archive-period">Bulan arsip
            <input type="month" value={period} min="0001-01" max="9999-12" onChange={(event) => { if (/^(?!0000)\d{4}-\d{2}$/.test(event.target.value)) { setPeriod(event.target.value); setFeedback(null); } }} required />
          </label>
          <button type="button" className="button button-outline export-button" disabled={!listing?.all || exporting} onClick={exportMonth}>{exporting ? 'Menyiapkan CSV…' : 'Ekspor CSV bulan ini'}</button>
          <form className="archive-search" onSubmit={(event) => { event.preventDefault(); setQuery(search.trim()); setFeedback(null); }}>
            <label className="field">Cari nomor dokumen
              <input type="search" placeholder="Nomor sendiri atau referensi" value={search} onChange={(event) => setSearch(event.target.value)} />
            </label>
            <button type="submit" className="button button-primary">Cari</button>
            {(query || search) && <button type="button" className="button button-outline" onClick={clearSearch}>Bersihkan</button>}
          </form>
        </div>
        {feedback && <p className={`feedback archive-feedback ${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>{feedback.message}</p>}
        {!listing ? <p className="archive-message" role="status">Memuat dokumen…</p> : listing.error ? (
          <div className="archive-message"><p role="alert">{listing.error}</p><button type="button" className="button button-outline" onClick={refresh}>Coba lagi</button></div>
        ) : (
          <>
            <p className="archive-result" aria-live="polite">{listing.matches.length} dokumen{query ? ` cocok dengan “${query}”` : ` · ${monthLabel}`}</p>
            {listing.matches.length ? <DocumentTable records={listing.matches} onEdit={openEditor} onDelete={deleteRecord} pendingDelete={pendingDelete} /> : (
              <div className="archive-message archive-zero">
                <h3>{query ? 'Nomor belum ditemukan' : 'Belum ada dokumen'}</h3>
                <p>{query ? 'Periksa nomor dokumen sendiri atau nomor referensi.' : `Tambahkan dokumen untuk ${monthLabel}.`}</p>
              </div>
            )}
          </>
        )}
      </section>
      {listing?.all && <Checklist records={listing.all} />}
      {editor && <RecordEditor accountId={accountId} initialRecord={editor.record} period={period} onDismiss={closeEditor} onSave={afterSave} onRefresh={refresh} onSessionError={onSessionError} />}
    </div>
  );
}
