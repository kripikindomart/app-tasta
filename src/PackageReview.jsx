import React, { useEffect, useRef, useState } from 'react';
import { archiveRequest, saveDownload } from './archive-api.js';
import './package-review.css';

const statuses = {
  ready: 'Siap diperiksa', needs_review: 'Perlu ditinjau',
  missing: 'Data belum lengkap', disabled: 'Nonaktif',
};
const outputLabels = { docx: 'Word', pdf: 'PDF' };

function PreviewDialog({ row, url, receipt, onDismiss, onAccept }) {
  const dialog = useRef(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);

  return (
    <dialog ref={dialog} className="package-preview" aria-labelledby="package-preview-title" onCancel={(event) => { event.preventDefault(); onDismiss(); }}>
      <header className="sheet-header preview-heading">
        <h2 id="package-preview-title">{row.title}</h2>
        <button type="button" className="button button-outline" onClick={onDismiss}>Tutup</button>
      </header>
      <iframe className="preview-frame" src={url} title={`Pratinjau PDF ${row.title}`} onLoad={() => setLoaded(true)} />
      <footer className="preview-actions">
        <a className="text-action" href={url} target="_blank" rel="noreferrer" onClick={() => setLoaded(true)}>Buka PDF di tab baru</a>
        {!receipt && <p className="field-hint" role="status">Bukti pratinjau belum tersedia. Tutup dan buka ulang PDF untuk mengonfirmasi.</p>}
        <button type="button" className="button button-primary" onClick={onAccept} disabled={!loaded || !receipt}>Tandai sudah diperiksa</button>
      </footer>
    </dialog>
  );
}

export default function PackageReview({ accountId, report, active, busy, dirty, reviewed, onReviewed, onSessionError, onPackageDownload, editableKeys, onOpenContract, monthlySourceKeys, controls }) {
  const [preview, setPreview] = useState(null);
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  const controller = useRef(null);
  const previewUrl = preview?.url;

  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);
  useEffect(() => {
    if (active) return;
    controller.current?.abort();
    setPending('');
    setPreview(null);
  }, [active]);

  const rows = report?.rows ?? [];
  const reviewable = rows.filter(({ availableFormats }) => availableFormats.length > 0);
  const reviewedCount = reviewable.filter(({ key }) => Boolean(reviewed[key])).length;
  const canDownload = active && reviewable.length > 0 && reviewedCount === reviewable.length;

  function closePreview() {
    const trigger = preview.trigger;
    setPreview(null);
    window.requestAnimationFrame(() => { if (trigger.isConnected) trigger.focus(); });
  }

  async function getDocument(row, format, trigger) {
    if (!active || pending || busy) return;
    const signalController = new AbortController();
    controller.current = signalController;
    const previewing = Boolean(trigger);
    setPending(`${row.key}-${previewing ? 'preview' : format}`);
    setError('');
    try {
      const uri = `/api/packages/documents/${encodeURIComponent(row.key)}/${format}`;
      const { blob, name, previewReceipt } = await archiveRequest(accountId, uri, { method: 'POST', data: report.data, download: true, signal: signalController.signal });
      if (signalController.signal.aborted) return;
      if (previewing) setPreview({ row, trigger, receipt: previewReceipt, url: URL.createObjectURL(blob) });
      else saveDownload(blob, name || `${row.key}.${format}`);
    } catch (requestError) {
      if (!signalController.signal.aborted && !onSessionError(requestError)) setError(requestError.message);
    } finally {
      if (!signalController.signal.aborted) setPending('');
    }
  }

  return (
    <section className="sheet package-review" aria-labelledby="package-review-title">
      <header className="sheet-header package-review-heading">
        <h2 id="package-review-title" tabIndex={-1}>Daftar berkas bulanan</h2>
        <button type="submit" className="button button-primary" form="package-inputs" disabled={Boolean(busy || pending || dirty)}>{busy === 'review' ? 'Memeriksa data…' : report ? 'Perbarui daftar' : 'Tampilkan daftar'}</button>
      </header>
      <div className="package-review-summary">
        <p>Status menunjukkan pemeriksaan aplikasi. Verifikasi resmi, termasuk pemeriksaan BPK, mengikuti proses yang berlaku.</p>
        {controls}
      </div>
      {dirty && <p className="package-review-note" role="status">Simpan perubahan di Data Kontrak sebelum memeriksa paket.</p>}
      {!report && <p className="package-review-note">Atur bulan, alur, dan format, lalu tampilkan daftar untuk melihat berkas yang dapat dibuat.</p>}
      {report && !active && !dirty && <p className="package-review-note" role="status">Data paket berubah. Perbarui daftar sebelum memeriksa atau mengunduh berkas.</p>}
      {error && <p className="feedback error package-review-error" role="alert">{error}</p>}
      {report?.issues?.length > 0 && (
        <ul className="package-review-issues">
          {report.issues.map((issue, index) => <li key={`${index}-${issue}`}>{issue}</li>)}
        </ul>
      )}
      {report && <div className="package-review-table-wrap" tabIndex={0} role="region" aria-label="Tabel berkas bulanan">
        <table className="package-review-table">
          <thead><tr><th scope="col">Dokumen</th><th scope="col">Nomor dan temuan</th><th scope="col">Pemeriksaan</th><th scope="col">Pratinjau dan unduhan</th></tr></thead>
          <tbody>
            {rows.map((row) => {
              const accepted = Boolean(reviewed[row.key]);
              const hasOutput = row.availableFormats.length > 0;
              const monthlySource = monthlySourceKeys.includes(row.key);
              const source = monthlySource || ['spk_scan', 'kak_scan', 'summary_report', 'rekening_npwp'].includes(row.key);
              return (
                <tr key={row.key}>
                  <th scope="row">{row.title}{row.date && <time className="review-date" dateTime={row.date}>{row.date}</time>}</th>
                  <td>
                    <div className={row.number ? 'document-number' : 'muted-line'}>{row.number || (source ? '—' : 'Nomor belum tersedia')}</div>
                    {row.issues.length > 0 && <ul className="review-row-issues">{row.issues.map((issue, index) => <li key={`${index}-${issue}`}>{issue}</li>)}</ul>}
                    {Object.hasOwn(editableKeys, row.key) && <a className="text-action" href={`#package-number-${row.key}`}>Ubah data nomor</a>}
                    {onOpenContract && ((source && !monthlySource) || row.key === 'resume_kontrak') && <button className="text-action" type="button" onClick={onOpenContract}>Ke Data Kontrak</button>}
                    {monthlySource && <a className="text-action" href="#monthly-sources-title">Ke lampiran bulan</a>}
                  </td>
                  <td>
                    <span className={`review-status ${row.status}`}>{statuses[row.status] ?? row.status}</span>
                    {hasOutput && <div className="review-ack">{accepted && active ? '✓ Sudah diperiksa' : 'Belum diperiksa'}</div>}
                  </td>
                  <td>
                    {hasOutput ? <div className="review-row-actions">
                      <button type="button" className="text-action" disabled={Boolean(!active || pending || busy)} onClick={(event) => getDocument(row, 'pdf', event.currentTarget)} aria-label={`Pratinjau PDF ${row.title}`}>{pending === `${row.key}-preview` ? 'Memuat PDF…' : 'Pratinjau PDF'}</button>
                      {row.availableFormats.filter((format) => outputLabels[format]).map((format) => (
                        <button type="button" className="text-action" key={format} disabled={Boolean(!active || pending || busy)} onClick={() => getDocument(row, format)} aria-label={`Unduh ${outputLabels[format]} ${row.title}`}>Unduh {outputLabels[format]}</button>
                      ))}
                    </div> : <span className="muted-line">—</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>}
      {report && <footer className="package-review-footer">
        <p aria-live="polite">{active ? reviewedCount : 0} dari {reviewable.length} berkas keluaran sudah diperiksa.</p>
        <button type="button" className="button button-primary" disabled={!canDownload || Boolean(busy || pending)} onClick={onPackageDownload}>{busy === 'generate' ? 'Menyiapkan ZIP…' : 'Unduh paket ZIP'}</button>
      </footer>}
      {preview && <PreviewDialog row={preview.row} url={preview.url} receipt={preview.receipt} onDismiss={closePreview} onAccept={() => {
        if (active && preview.receipt) onReviewed(preview.row.key, preview.receipt);
        closePreview();
      }} />}
    </section>
  );
}
