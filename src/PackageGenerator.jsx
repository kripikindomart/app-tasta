import React, { useEffect, useState } from 'react';
import { packageDocumentsForFlow } from '../shared/package-spec.js';
import { archiveRequest, readAttachment, saveDownload } from './archive-api.js';
import './package-generator.css';

const PROFILE_PATH = '/api/package-profile';
const profileFields = [
  ['name', 'Nama lengkap'], ['position', 'Jabatan'], ['organization', 'Instansi'],
  ['project', 'Pekerjaan atau kegiatan'], ['contractNumber', 'Nomor kontrak'],
  ['contractDate', 'Tanggal kontrak', 'date'], ['contractStart', 'Awal kontrak', 'date'],
  ['contractEnd', 'Akhir kontrak', 'date'], ['ppk', 'Nama PPK'], ['kpa', 'Nama KPA'],
];
const numberGroups = [
  ['sendiri', 'Nomor terbitan sendiri'], ['resmi', 'Nomor resmi instansi'],
  ['referensi', 'Nomor dokumen rujukan'],
];
const sourceNames = { spk: 'Pindai SPK', kak: 'Pindai KAK' };

function currentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function defaultDates(month) {
  const [year, monthNumber] = month.split('-').map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const last = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][monthNumber - 1];
  return { periodStart: `${month}-01`, periodEnd: `${month}-${last}`, documentDate: `${month}-${last}` };
}

function Feedback({ feedback, area }) {
  if (!feedback || feedback.area !== area) return null;
  return <p className={`feedback ${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>{feedback.message}</p>;
}

function SourceForm({ source, attachment, busy, feedback, onAction }) {
  const label = sourceNames[source];
  return (
    <form className="package-source" onSubmit={(event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const file = new FormData(form).get('file');
      if (file?.name) onAction(source, 'upload', file, form);
    }}>
      <label className="field">{label}
        <input name="file" type="file" accept=".pdf,.png,.jpg,.jpeg" disabled={Boolean(busy)} required />
      </label>
      <div className="package-source-actions">
        <button type="submit" className="button button-outline" disabled={Boolean(busy)}>{busy === `${source}-upload` ? 'Mengunggah…' : attachment ? 'Ganti pindai' : 'Unggah pindai'}</button>
        {attachment && <>
          <button type="button" className="text-action" disabled={Boolean(busy)} onClick={() => onAction(source, 'download')}>Unduh</button>
          <button type="button" className="text-action danger-text" disabled={Boolean(busy)} onClick={() => onAction(source, 'delete')}>Hapus</button>
        </>}
      </div>
      {attachment && <p className="field-hint stored-package-source">{attachment.name}</p>}
      <Feedback feedback={feedback} area={source} />
    </form>
  );
}

export default function PackageGenerator({ accountId, numberCode, onSessionError, view, onOpenContract }) {
  const [stored, setStored] = useState(null);
  const [profile, setProfile] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [month, setMonth] = useState(currentMonth);
  const [flow, setFlow] = useState('LS');
  const [dates, setDates] = useState(() => defaultDates(month));
  const [numbers, setNumbers] = useState({});
  const [sequences, setSequences] = useState({});
  const [documentDates, setDocumentDates] = useState({});
  const [paymentAmount, setPaymentAmount] = useState('');
  const [busy, setBusy] = useState('');
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    archiveRequest(accountId, PROFILE_PATH, { signal: controller.signal }).then((result) => {
      if (controller.signal.aborted) return;
      setStored(result);
      setProfile(result.profile);
    }, (error) => {
      if (!controller.signal.aborted && !onSessionError(error)) setLoadError(error.message);
    });
    return () => controller.abort();
  }, [accountId, attempt, onSessionError]);

  const applicable = packageDocumentsForFlow(flow);
  const dirty = Boolean(stored && profile && profileFields.some(([key]) => profile[key] !== stored.profile[key]));
  const profileCount = profileFields.filter(([key]) => stored?.profile[key]?.trim()).length;
  const sourceCount = Object.values(stored?.sources ?? {}).filter(Boolean).length;
  const numberCount = applicable.filter(({ key, series }) => numbers[key]?.trim() || (series && sequences[key])).length;
  const contractView = view === 'contract';

  function fail(area, error) {
    if (!onSessionError(error)) setFeedback({ area, type: 'error', message: error.message });
  }

  async function persistProfile() {
    const result = await archiveRequest(accountId, PROFILE_PATH, { method: 'PUT', data: profile });
    setStored(result);
    setProfile(result.profile);
  }

  async function saveProfile(event) {
    event.preventDefault();
    if (busy || !dirty) return;
    setBusy('profile');
    setFeedback(null);
    try {
      await persistProfile();
      setFeedback({ area: 'profile', type: 'success', message: 'Profil paket tersimpan.' });
    } catch (error) {
      fail('profile', error);
    } finally {
      setBusy('');
    }
  }

  async function sourceAction(source, action, file, form) {
    if (busy) return;
    if (action === 'delete' && !window.confirm(`Hapus ${sourceNames[source].toLowerCase()} “${stored.sources[source].name}”?`)) return;
    setBusy(`${source}-${action}`);
    setFeedback(null);
    const path = `${PROFILE_PATH}/source/${source}`;
    try {
      if (action === 'download') {
        const { blob, name } = await archiveRequest(accountId, path, { download: true });
        saveDownload(blob, name || stored.sources[source].name);
        return;
      }

      if (action === 'upload' && !/\.(pdf|png|jpe?g)$/i.test(file.name)) {
        throw new Error('Pilih pindai berformat PDF, PNG, JPG, atau JPEG.');
      }
      const options = action === 'upload' ? { method: 'PUT', data: await readAttachment(file) } : { method: 'DELETE' };
      setStored(await archiveRequest(accountId, path, options));
      form?.reset();
      setFeedback({ area: source, type: 'success', message: action === 'upload' ? 'Pindai tersimpan.' : 'Pindai dihapus.' });
    } catch (error) {
      fail(source, error);
    } finally {
      setBusy('');
    }
  }

  async function generate(event) {
    event.preventDefault();
    if (busy || !stored) return;
    setBusy('generate');
    setFeedback(null);
    try {
      if (dirty) await persistProfile();
      const requestNumbers = Object.fromEntries(applicable.map(({ key }) => [key, numbers[key] ?? '']));
      const requestDates = Object.fromEntries(applicable.filter(({ key }) => documentDates[key]).map(({ key }) => [key, documentDates[key]]));
      const requestSequences = Object.fromEntries(applicable.filter(({ key, series }) => series && sequences[key]).map(({ key }) => [key, sequences[key]]));
      const data = { month, flow, ...dates, numbers: requestNumbers };
      if (paymentAmount.trim()) data.paymentAmount = paymentAmount;
      if (Object.keys(requestDates).length) data.documentDates = requestDates;
      if (Object.keys(requestSequences).length) data.sequences = requestSequences;
      const { blob, name } = await archiveRequest(accountId, '/api/packages/generate', { method: 'POST', data, download: true });
      saveDownload(blob, name || `paket-tasta-${month}-${flow.toLowerCase()}.zip`);
      setFeedback({ area: 'generate', type: 'success', message: 'Paket siap diunduh.' });
    } catch (error) {
      fail('generate', error);
    } finally {
      setBusy('');
    }
  }

  function changeMonth(event) {
    const value = event.target.value;
    if (!/^(?!0000)\d{4}-(?:0[1-9]|1[0-2])$/.test(value)) return;
    setMonth(value);
    setDates(defaultDates(value));
    setNumbers({});
    setSequences({});
    setDocumentDates({});
    setPaymentAmount('');
  }

  if (!stored) {
    return (
      <section className="sheet package-loading" aria-label="Generator paket bulanan">
        {loadError ? <><p role="alert">{loadError}</p><button type="button" className="button button-outline" onClick={() => { setLoadError(''); setAttempt((value) => value + 1); }}>Coba lagi</button></> : <p role="status">Memuat profil paket…</p>}
      </section>
    );
  }

  return (
    <div className={contractView ? 'contract-layout' : 'package-layout'}>
      {!contractView && <section className="sheet package-sheet" aria-labelledby="package-title">
        <header className="sheet-header"><h2 id="package-title">Rincian paket</h2></header>
        <form className="package-fields" onSubmit={generate}>
          <fieldset className="package-pair" disabled={Boolean(busy)}>
            <label className="field">Bulan paket
              <input type="month" value={month} min="0001-01" max="9999-12" onChange={changeMonth} required />
            </label>
            <label className="field">Alur pembayaran
              <select value={flow} onChange={(event) => setFlow(event.target.value)}>
                <option value="LS">LS · Pembayaran langsung</option>
                <option value="UP">UP · Uang persediaan</option>
              </select>
            </label>
            <label className="field">Awal periode
              <input type="date" value={dates.periodStart} onChange={(event) => setDates((current) => ({ ...current, periodStart: event.target.value }))} required />
            </label>
            <label className="field">Akhir periode
              <input type="date" value={dates.periodEnd} min={dates.periodStart} onChange={(event) => setDates((current) => ({ ...current, periodEnd: event.target.value }))} required />
            </label>
            <label className="field">Tanggal dokumen paket
              <input type="date" value={dates.documentDate} onChange={(event) => setDates((current) => ({ ...current, documentDate: event.target.value }))} required />
            </label>
            <label className="field">Nominal tagihan (opsional)
              <input value={paymentAmount} onChange={(event) => setPaymentAmount(event.target.value)} placeholder="Mis. Rp5.000.000" />
            </label>
          </fieldset>
          <div className="package-numbers">
            <h3 id="package-numbers-title" tabIndex={-1}>Nomor dan tanggal dokumen</h3>
            <p className="field-hint">Isi nomor yang sudah diketahui. Tanggal per dokumen yang kosong memakai tanggal dokumen paket.</p>
            {numberGroups.map(([owner, label]) => {
              const documents = applicable.filter((document) => document.owner === owner);
              if (!documents.length) return null;
              return (
                <fieldset key={owner} className="package-number-group" disabled={Boolean(busy)}>
                  <legend>{label}</legend>
                  {owner === 'sendiri' && <p className="field-hint">Kode akun Anda <code>{numberCode}</code>.</p>}
                  {documents.map(({ key, label: documentLabel, series }) => (
                    <div className="package-number-row" key={key}>
                      <label className="field">{documentLabel}
                        <input className="code-input" value={numbers[key] ?? ''} placeholder={owner === 'referensi' ? 'Nomor rujukan' : 'Nomor dokumen'} onChange={(event) => setNumbers((current) => ({ ...current, [key]: event.target.value }))} spellCheck={false} />
                      </label>
                      {owner !== 'referensi' && <label className="field">Tanggal (opsional)
                        <input type="date" aria-label={`Tanggal ${documentLabel} (opsional)`} value={documentDates[key] ?? ''} onChange={(event) => setDocumentDates((current) => ({ ...current, [key]: event.target.value }))} />
                      </label>}
                      {series && <label className="field package-sequence">Urutan seri {series} (opsional)
                        <input className="code-input" inputMode="numeric" pattern="[0-9]+" value={sequences[key] ?? ''} placeholder="001" onChange={(event) => setSequences((current) => ({ ...current, [key]: event.target.value }))} />
                        <span className="field-hint">Nomor dokumen yang diisi langsung akan dipakai.</span>
                      </label>}
                    </div>
                  ))}
                </fieldset>
              );
            })}
          </div>
          <Feedback feedback={feedback} area="generate" />
          <div className="package-submit">
            <p className="field-hint">Paket ZIP berisi dokumen Word dan Excel. Perubahan profil ikut disimpan saat membuat paket.</p>
            <button type="submit" className="button button-primary" disabled={Boolean(busy)}>{busy === 'generate' ? 'Menyiapkan paket…' : 'Unduh paket ZIP'}</button>
          </div>
        </form>
      </section>}

      {contractView ? <>
        <section className="sheet" aria-labelledby="package-profile-title">
          <header className="sheet-header"><h2 id="package-profile-title" tabIndex={-1}>Profil paket</h2></header>
          <form className="package-fields" onSubmit={saveProfile}>
            <fieldset className="package-pair" disabled={Boolean(busy)}>
              {profileFields.map(([key, label, type]) => (
                <label className={`field ${type === 'date' ? '' : 'package-wide'}`} key={key}>{label}
                  <input type={type || 'text'} value={profile[key] ?? ''} onChange={(event) => setProfile((current) => ({ ...current, [key]: event.target.value }))} />
                </label>
              ))}
            </fieldset>
            <Feedback feedback={feedback} area="profile" />
            <button type="submit" className="button button-outline" disabled={Boolean(busy) || !dirty}>{busy === 'profile' ? 'Menyimpan…' : 'Simpan profil paket'}</button>
          </form>
        </section>
        <section className="sheet" aria-labelledby="package-source-title">
          <header className="sheet-header"><h2 id="package-source-title">Lampiran SPK dan KAK</h2></header>
          <div className="package-fields">
            <p className="field-hint">Unggah salinan pindai untuk disertakan dalam paket. PDF, PNG, JPG, atau JPEG hingga 8 MiB per file.</p>
            {Object.keys(sourceNames).map((source) => <SourceForm key={source} source={source} attachment={stored.sources[source]} busy={busy} feedback={feedback} onAction={sourceAction} />)}
          </div>
        </section>
      </> : <section className="sheet readiness-sheet" aria-labelledby="readiness-title">
        <header className="sheet-header"><h2 id="readiness-title">Kesiapan paket</h2></header>
        <div className="readiness-overview">
          <p>Periksa data yang akan digunakan untuk bulan ini.</p>
          <img src="/tasta-documents.svg" alt="" width="94" height="68" />
        </div>
        <ul className="readiness-list">
          <li>
            <button type="button" className="text-action" onClick={onOpenContract} aria-describedby="readiness-profile-status">Profil kontrak</button>
            <span id="readiness-profile-status" className={`readiness-status ${profileCount === profileFields.length ? 'complete' : profileCount ? 'partial' : ''}`}>{profileCount === profileFields.length ? 'Terisi' : profileCount ? `${profileCount} dari ${profileFields.length} terisi` : 'Belum diisi'}</span>
          </li>
          <li>
            <button type="button" className="text-action" onClick={onOpenContract} aria-describedby="readiness-source-status">Pindai SPK dan KAK</button>
            <span id="readiness-source-status" className={`readiness-status ${sourceCount === 2 ? 'complete' : sourceCount ? 'partial' : ''}`}>{sourceCount} dari 2 terunggah</span>
          </li>
          <li>
            <a className="text-action" href="#package-numbers-title" aria-describedby="readiness-number-status">Nomor dokumen</a>
            <span id="readiness-number-status" className={`readiness-status ${numberCount === applicable.length ? 'complete' : numberCount ? 'partial' : ''}`}>{numberCount} dari {applicable.length} terisi</span>
          </li>
        </ul>
      </section>}
    </div>
  );
}
