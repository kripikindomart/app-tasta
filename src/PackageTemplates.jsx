import React, { useEffect, useState } from 'react';
import { archiveRequest } from './archive-api.js';
import './package-review.css';

const paperSizes = ['A4', 'F4', 'Legal', 'Letter'];

function TemplateFlow({ flow, accountId, onSessionError, onSaved }) {
  const [saved, setSaved] = useState(null);
  const [draft, setDraft] = useState([]);
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const path = `/api/package-templates?flow=${flow}`;
  const dirty = saved && JSON.stringify(saved) !== JSON.stringify(draft);

  useEffect(() => {
    const controller = new AbortController();
    archiveRequest(accountId, path, { signal: controller.signal }).then(({ templates }) => {
      if (controller.signal.aborted) return;
      setSaved(templates);
      setDraft(templates);
    }, (error) => {
      if (!controller.signal.aborted && !onSessionError(error)) setFeedback({ type: 'error', message: error.message });
    });
    return () => controller.abort();
  }, [accountId, attempt, onSessionError, path]);

  function edit(key, change) {
    setDraft((templates) => templates.map((template) => template.key === key ? { ...template, ...change } : template));
    setFeedback(null);
  }

  async function save(event) {
    event.preventDefault();
    if (!dirty || pending) return;
    if (draft.some(({ title }) => !title.trim())) {
      setFeedback({ type: 'error', message: 'Isi judul untuk setiap template.' });
      return;
    }
    setPending(true);
    setFeedback(null);
    try {
      const { templates } = await archiveRequest(accountId, path, { method: 'PUT', data: { templates: draft } });
      setSaved(templates);
      setDraft(templates);
      onSaved();
      setFeedback({ type: 'success', message: `Template ${flow} disimpan.` });
    } catch (error) {
      if (!onSessionError(error)) setFeedback({ type: 'error', message: error.message });
    } finally {
      setPending(false);
    }
  }

  if (!saved) {
    return <div className="template-loading">
      {feedback ? <><p className="feedback error" role="alert">{feedback.message}</p><button type="button" className="button button-outline" onClick={() => { setFeedback(null); setAttempt((value) => value + 1); }}>Coba lagi</button></> : <p role="status">Memuat template {flow}…</p>}
    </div>;
  }

  return (
    <form className="template-form" onSubmit={save}>
      <p className="field-hint">Pilih berkas yang dibuat untuk alur {flow}. Ukuran kertas kosong mengikuti pengaturan paket.</p>
      <fieldset className="template-items" disabled={pending}>
        {draft.map((template) => (
          <details className="template-item" key={template.key}>
            <summary><span>{template.title || template.key}</span><span className={`review-status ${template.enabled ? 'ready' : 'disabled'}`}>{template.enabled ? 'Aktif' : 'Nonaktif'}</span></summary>
            <div className="template-fields">
              <label className="field template-title">Judul berkas<input value={template.title} onChange={(event) => edit(template.key, { title: event.target.value })} /></label>
              <label className="field">Ukuran kertas
                <select value={template.paper} onChange={(event) => edit(template.key, { paper: event.target.value })}>
                  <option value="">Ikuti pengaturan paket</option>
                  {paperSizes.map((size) => <option key={size} value={size}>{size}</option>)}
                </select>
              </label>
              <label className="template-toggle"><input type="checkbox" checked={template.enabled} onChange={(event) => edit(template.key, { enabled: event.target.checked })} />Sertakan berkas</label>
              {['surat_penyerahan', 'kwitansi'].includes(template.key) && <label className="field">Seri nomor
                <input className="code-input" value={template.numberSeries ?? ''} onChange={(event) => edit(template.key, { numberSeries: event.target.value })} placeholder="Ikuti seri bawaan" />
              </label>}
              <label className="field template-opening">Teks pembuka (opsional)<textarea value={template.openingText} rows={3} onChange={(event) => edit(template.key, { openingText: event.target.value })} /></label>
            </div>
          </details>
        ))}
      </fieldset>
      {feedback && <p className={`feedback ${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>{feedback.message}</p>}
      <button type="submit" className="button button-primary" disabled={Boolean(!dirty || pending)}>{pending ? 'Menyimpan…' : 'Simpan template'}</button>
    </form>
  );
}

export default function PackageTemplates({ accountId, onSessionError, onSaved }) {
  const [flow, setFlow] = useState('LS');
  const [opened, setOpened] = useState({ LS: true, UP: false });

  return (
    <section className="sheet template-sheet" aria-labelledby="templates-title">
      <header className="sheet-header template-heading"><h2 id="templates-title">Template menurut alur</h2>
        <div className="mode-buttons" role="group" aria-label="Alur template">
          {['LS', 'UP'].map((value) => <button type="button" aria-pressed={flow === value} key={value} onClick={() => { setOpened((current) => ({ ...current, [value]: true })); setFlow(value); }}>{value}</button>)}
        </div>
      </header>
      {['LS', 'UP'].filter((value) => opened[value]).map((value) => <div hidden={flow !== value} key={value}><TemplateFlow flow={value} accountId={accountId} onSessionError={onSessionError} onSaved={onSaved} /></div>)}
    </section>
  );
}
