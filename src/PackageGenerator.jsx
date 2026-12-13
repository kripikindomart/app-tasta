import React, { useEffect, useRef, useState } from 'react';
import { FileText, Upload } from 'lucide-react';
import { packageDocumentsForFlow } from '../shared/package-spec.js';
import { archiveRequest, readAttachment, saveDownload } from './archive-api.js';
import PackageReview from './PackageReview.jsx';
import './package-generator.css';

const PROFILE_PATH = '/api/package-profile';
const profileFields = [
  ['name', 'Nama lengkap'], ['position', 'Jabatan'], ['organization', 'Instansi'],
  ['project', 'Pekerjaan atau kegiatan'], ['contractNumber', 'Nomor kontrak'],
  ['contractDate', 'Tanggal kontrak', 'date'], ['contractStart', 'Awal kontrak', 'date'],
  ['contractEnd', 'Akhir kontrak', 'date'], ['ppk', 'Nama PPK'], ['kpa', 'Nama KPA'],
];
const reusableFields = [
  ['address', 'Alamat'], ['bankName', 'Nama bank'], ['bankAccount', 'Nomor rekening'],
  ['taxNumber', 'Nomor pajak'], ['contractValue', 'Nilai kontrak'], ['contractPaymentTerms', 'Ketentuan pembayaran'],
  ['budgetAccount', 'Akun anggaran'], ['workVolume', 'Volume pekerjaan'], ['terms', 'Ketentuan kontrak lainnya'],
];
const savedFields = [...profileFields, ...reusableFields];
const numberGroups = [
  ['sendiri', 'Nomor terbitan sendiri'], ['resmi', 'Nomor resmi instansi'],
  ['referensi', 'Nomor dokumen rujukan'],
];
const sourceNames = {
  spk: 'Pindai SPK', kak: 'Pindai KAK', summary_report: 'Ringkasan laporan', rekening_npwp: 'Rekening dan dokumen pajak',
  laporan_bulanan: 'Laporan bulanan', spby_scan: 'Pindai SPBy', spp_ls_scan: 'Pindai SPP-LS',
};
const reusableSources = ['spk', 'kak', 'summary_report', 'rekening_npwp'];
const monthlySourceKeys = ['laporan_bulanan', 'spby_scan', 'spp_ls_scan'];
const editableReports = new Set(['summary_report', 'laporan_bulanan']);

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
  const [file, setFile] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [selectionError, setSelectionError] = useState('');
  const uploading = busy === `${source}-upload`;
  const report = editableReports.has(source);
  const acceptedTypes = report ? 'PDF, DOCX, PNG, JPG, atau JPEG' : 'PDF, PNG, JPG, atau JPEG';

  function selectFiles(files) {
    if (busy || !files.length) return;
    setSelectionError('');
    setFile(null);
    if (files.length !== 1) {
      setSelectionError('Pilih satu berkas untuk lampiran ini.');
      return;
    }
    const selected = files[0];
    const matchesType = /\.(pdf|png|jpe?g)$/i.test(selected.name) || (report && /\.docx$/i.test(selected.name));
    if (!matchesType || selected.size > 8 * 1024 * 1024) {
      setSelectionError(`Gunakan satu berkas ${acceptedTypes} dengan ukuran maksimal 8 MiB.`);
      return;
    }
    setFile(selected);
  }

  function sizeLabel(bytes) {
    const divisor = bytes >= 1024 * 1024 ? 1024 * 1024 : bytes >= 1024 ? 1024 : 1;
    const unit = divisor === 1 ? 'B' : divisor === 1024 ? 'KiB' : 'MiB';
    return `${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 }).format(bytes / divisor)} ${unit}`;
  }

  return (
    <form className="package-source attachment-source" aria-label={label} onSubmit={async (event) => {
      event.preventDefault();
      if (file && await onAction(source, 'upload', file)) setFile(null);
    }}>
      <div className="attachment-title"><h3>{label}</h3><span className={`review-status ${attachment ? 'ready' : 'disabled'}`}>{uploading ? 'Mengunggah…' : attachment ? 'Tersimpan' : 'Belum ada berkas'}</span></div>
      {attachment && <div className="attachment-saved">
        <FileText size={19} strokeWidth={1.7} aria-hidden="true" />
        <div className="attachment-file"><strong>{attachment.name}</strong><small>{sizeLabel(attachment.size)}</small></div>
        <div className="package-source-actions">
          <button type="button" className="text-action" disabled={Boolean(busy)} onClick={() => onAction(source, 'download')}>{busy === `${source}-download` ? 'Mengunduh…' : 'Unduh'}</button>
          <button type="button" className="text-action danger-text" disabled={Boolean(busy)} onClick={() => onAction(source, 'delete')}>{busy === `${source}-delete` ? 'Menghapus…' : 'Hapus'}</button>
        </div>
      </div>}
      <div className={`attachment-dropzone${dragging ? ' dragging' : ''}`} onDragOver={(event) => { event.preventDefault(); if (!busy) setDragging(true); }}
        onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false); }}
        onDrop={(event) => { event.preventDefault(); setDragging(false); selectFiles(event.dataTransfer.files); }}>
        <div className="attachment-drop-icon"><Upload size={21} strokeWidth={1.7} aria-hidden="true" /></div>
        <div className="attachment-drop-info">
          <label className="attachment-picker">
            <input name="file" type="file" accept={report ? '.pdf,.docx,.png,.jpg,.jpeg' : '.pdf,.png,.jpg,.jpeg'} aria-label={`Pilih berkas ${label}`} disabled={Boolean(busy)} onChange={(event) => { selectFiles(event.currentTarget.files); event.currentTarget.value = ''; }} />
            <span>{attachment ? 'Pilih berkas pengganti' : 'Pilih berkas'}</span>
          </label>
          <span> atau seret ke sini</span>
          <p>{acceptedTypes} · maksimal 8 MiB</p>
        </div>
      </div>
      {file && <div className="attachment-selected" aria-live="polite">
        <div className="attachment-file"><strong>{file.name}</strong><small>{sizeLabel(file.size)} · Siap diunggah</small></div>
        <button type="button" className="text-action" disabled={Boolean(busy)} onClick={() => { setFile(null); setSelectionError(''); }}>Batal pilih</button>
        <button type="submit" className="button button-primary" disabled={Boolean(busy)}>{uploading ? 'Mengunggah…' : attachment ? 'Ganti berkas' : 'Unggah berkas'}</button>
      </div>}
      {selectionError && <p className="feedback error" role="alert">{selectionError}</p>}
      <Feedback feedback={feedback} area={source} />
    </form>
  );
}

export default function PackageGenerator({ accountId, numberCode, onSessionError, view, onOpenContract, templateRevision, onboarding, onContinue }) {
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
  const [paper, setPaper] = useState('A4');
  const [format, setFormat] = useState('both');
  const [resume, setResume] = useState({});
  const [demo, setDemo] = useState(false);
  const [report, setReport] = useState(null);
  const [reviewed, setReviewed] = useState({});
  const [profileRevision, setProfileRevision] = useState(0);
  const [profileSaved, setProfileSaved] = useState(false);
  const [monthlySources, setMonthlySources] = useState(null);
  const [monthlyError, setMonthlyError] = useState('');
  const [monthlyAttempt, setMonthlyAttempt] = useState(0);
  const [busy, setBusy] = useState('');
  const [feedback, setFeedback] = useState(null);
  const actualDraft = useRef(null);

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

  useEffect(() => {
    if (demo) return;
    const controller = new AbortController();
    archiveRequest(accountId, `${PROFILE_PATH}?month=${month}`, { signal: controller.signal }).then(({ sources }) => {
      if (!controller.signal.aborted) setMonthlySources({ month, sources });
    }, (error) => {
      if (!controller.signal.aborted && !onSessionError(error)) setMonthlyError(error.message);
    });
    return () => controller.abort();
  }, [accountId, demo, month, monthlyAttempt, onSessionError]);

  const applicable = packageDocumentsForFlow(flow);
  const dirty = Boolean(stored && profile && savedFields.some(([key]) => (profile[key] ?? '') !== (stored.profile[key] ?? '')));
  const hasContractData = savedFields.some(([key]) => key !== 'name' && stored?.profile[key]?.trim());
  const sourceCount = ['spk', 'kak'].filter((key) => stored?.sources[key]).length;
  const numberCount = applicable.filter(({ key, series }) => numbers[key]?.trim() || (series && sequences[key])).length;
  const contractView = view === 'contract';
  const requestNumbers = Object.fromEntries(applicable.map(({ key }) => [key, numbers[key] ?? '']));
  const requestDates = Object.fromEntries(applicable.filter(({ key }) => documentDates[key]).map(({ key }) => [key, documentDates[key]]));
  const requestSequences = Object.fromEntries(applicable.filter(({ key, series }) => series && sequences[key]).map(({ key }) => [key, sequences[key]]));
  const packageData = { month, flow, ...dates, paper, format, numbers: requestNumbers };
  if (paymentAmount.trim()) packageData.paymentAmount = paymentAmount;
  if (Object.keys(requestDates).length) packageData.documentDates = requestDates;
  if (Object.keys(requestSequences).length) packageData.sequences = requestSequences;
  if (Object.values(resume).some((value) => value.trim())) packageData.resume = resume;
  if (demo) packageData.demo = true;
  const snapshot = JSON.stringify([packageData, demo ? 'TOP' : numberCode, demo ? 0 : profileRevision, templateRevision]);
  const unsavedProfile = !demo && dirty;
  const activeReport = report?.snapshot === snapshot && !unsavedProfile;

  function fail(area, error) {
    if (!onSessionError(error)) setFeedback({ area, type: 'error', message: error.message });
  }

  async function persistProfile() {
    const data = Object.fromEntries(savedFields.map(([key]) => [key, profile[key] ?? '']));
    const result = await archiveRequest(accountId, PROFILE_PATH, { method: 'PUT', data });
    setStored(result);
    setProfile(result.profile);
    setProfileRevision((value) => value + 1);
    setProfileSaved(true);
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

  async function sourceAction(source, action, file) {
    if (busy) return;
    const monthly = monthlySourceKeys.includes(source);
    const attachment = (monthly ? monthlySources?.sources : stored.sources)?.[source];
    if (action === 'delete' && !window.confirm(`Hapus ${sourceNames[source].toLowerCase()} “${attachment.name}”?`)) return;
    setBusy(`${source}-${action}`);
    setFeedback(null);
    const path = `${PROFILE_PATH}/source/${source}${monthly ? `?month=${month}` : ''}`;
    try {
      if (action === 'download') {
        const { blob, name } = await archiveRequest(accountId, path, { download: true });
        saveDownload(blob, name || attachment.name);
        return;
      }

      const options = action === 'upload' ? { method: 'PUT', data: await readAttachment(file) } : { method: 'DELETE' };
      const result = await archiveRequest(accountId, path, options);
      if (monthly) setMonthlySources({ month, sources: result.sources });
      else setStored(result);
      setProfileRevision((value) => value + 1);
      setFeedback({ area: source, type: 'success', message: action === 'upload' ? 'Berkas tersimpan.' : 'Berkas dihapus.' });
      return true;
    } catch (error) {
      fail(source, error);
    } finally {
      setBusy('');
    }
  }

  async function reviewPackage(event) {
    event.preventDefault();
    if (busy || !stored || unsavedProfile) return;
    setBusy('review');
    setFeedback(null);
    try {
      const result = await archiveRequest(accountId, '/api/packages/review', { method: 'POST', data: packageData });
      setReport({ ...result, snapshot, data: packageData });
      setReviewed({});
    } catch (error) {
      fail('review', error);
    } finally {
      setBusy('');
      window.requestAnimationFrame(() => document.getElementById('package-review-title')?.focus());
    }
  }

  async function generate() {
    if (busy || !activeReport) return;
    const outputKeys = report.rows.filter(({ availableFormats }) => availableFormats.length > 0).map(({ key }) => key);
    if (!outputKeys.length || outputKeys.some((key) => !reviewed[key])) return;
    setBusy('generate');
    setFeedback(null);
    try {
      const previewReceipts = Object.fromEntries(outputKeys.map((key) => [key, reviewed[key]]));
      const data = { ...report.data, reviewed: outputKeys, previewReceipts };
      const { blob, name } = await archiveRequest(accountId, '/api/packages/generate', { method: 'POST', data, download: true });
      saveDownload(blob, name || `paket-tasta-${month}-${flow.toLowerCase()}.zip`);
      setFeedback({ area: 'generate', type: 'success', message: 'Paket siap diunduh.' });
    } catch (error) {
      fail('generate', error);
    } finally {
      setBusy('');
    }
  }

  function applyDraft(draft) {
    setMonth(draft.month);
    setFlow(draft.flow);
    setDates(draft.dates);
    setNumbers(draft.numbers);
    setSequences(draft.sequences);
    setDocumentDates(draft.documentDates);
    setPaymentAmount(draft.paymentAmount);
    setPaper(draft.paper);
    setFormat(draft.format);
    setResume(draft.resume);
  }

  function toggleDemo() {
    if (busy) return;
    if (demo) {
      applyDraft(actualDraft.current);
      actualDraft.current = null;
    } else {
      actualDraft.current = { month, flow, dates, numbers, sequences, documentDates, paymentAmount, paper, format, resume };
      applyDraft({
        month: '2026-07', flow: 'LS', dates: { periodStart: '2026-06-28', periodEnd: '2026-07-27', documentDate: '2026-07-27' },
        numbers: { invoice: 'INV-SIMULASI-07', bapem: 'BAPEM/SIMULASI/007', bast: 'BAST/SIMULASI/007', spp_ls: 'SPP-LS/SIMULASI/007', spby: 'SPBY/SIMULASI/007' },
        sequences: { surat_penyerahan: '001', kwitansi: '002' }, documentDates: {},
        paymentAmount: 'Rp5.000.000', paper: 'A4', format: 'both', resume: {},
      });
    }
    setDemo(!demo);
    setReviewed({});
    setReport(null);
    setFeedback(null);
    setMonthlySources(null);
    setMonthlyError('');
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
    setResume({});
    setMonthlyError('');
    setMonthlySources(null);
  }

  if (!stored) {
    return (
      <section className="sheet package-loading" aria-label="Generator paket bulanan">
        {loadError ? <><p role="alert">{loadError}</p><button type="button" className="button button-outline" onClick={() => { setLoadError(''); setAttempt((value) => value + 1); }}>Coba lagi</button></> : <p role="status">Memuat profil paket…</p>}
      </section>
    );
  }

  return (
    <>
    {!contractView && <>
      {!demo && !hasContractData && <div className="simulation-note contract-note">
        <p>Data kontrak belum tersimpan. Isi profil agar data yang sama tersedia untuk semua dokumen dan bulan berikutnya.</p>
        <button type="button" className="text-action" onClick={onOpenContract}>Isi data kontrak</button>
      </div>}
      {demo && <div className="simulation-note" role="status">
        <strong>Simulasi TOP · Personel Simulasi</strong>
        <p>Contoh ini memakai angka dan identitas fiktif. Nomor BAPEM ganda dan perbedaan bulan SPK perlu diperiksa manusia sebelum data dipakai.</p>
      </div>}
      <PackageReview accountId={accountId} report={report} active={activeReport} busy={busy} dirty={unsavedProfile} reviewed={reviewed}
        onReviewed={(key, receipt) => { if (receipt) setReviewed((current) => ({ ...current, [key]: receipt })); }}
        onSessionError={onSessionError} onPackageDownload={generate}
        editableKeys={requestNumbers} onOpenContract={demo ? undefined : onOpenContract} monthlySourceKeys={demo ? [] : monthlySourceKeys}
        controls={<div className="package-review-controls"><a href="#package-title" className="text-action">Ke data paket</a>
          {!demo && <button type="button" className="text-action" onClick={onOpenContract}>Ke data kontrak</button>}
          <button type="button" className="button button-outline" disabled={Boolean(busy)} onClick={toggleDemo}>{demo ? 'Keluar dari simulasi' : 'Simulasi TOP'}</button></div>}
      />
      <div className="package-top-feedback"><Feedback feedback={feedback} area="review" /><Feedback feedback={feedback} area="generate" /></div>
    </>}
    <div className={contractView ? 'contract-layout' : 'package-layout'}>
      {!contractView && <section className="sheet package-sheet" aria-labelledby="package-title">
        <header className="sheet-header"><h2 id="package-title" tabIndex={-1}>Rincian paket</h2></header>
        <form id="package-inputs" className="package-fields" onSubmit={reviewPackage}>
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
            <label className="field">Ukuran kertas
              <select value={paper} onChange={(event) => setPaper(event.target.value)}>
                {['A4', 'F4', 'Legal', 'Letter'].map((size) => <option key={size} value={size}>{size}</option>)}
              </select>
            </label>
            <label className="field">Format keluaran
              <select value={format} onChange={(event) => setFormat(event.target.value)}>
                <option value="both">Word dan PDF</option>
                <option value="docx">Word (.docx)</option>
                <option value="pdf">PDF</option>
              </select>
            </label>
          </fieldset>
          <details className="package-resume-fields" id="package-resume-fields">
            <summary>Ubah resume khusus bulan ini (opsional)</summary>
            <p className="field-hint">Kolom kosong memakai nilai yang tersimpan di Data Kontrak.</p>
            <fieldset className="package-pair" disabled={Boolean(busy)}>
              {Object.entries({ contractValue: 'Nilai kontrak', contractPaymentTerms: 'Ketentuan pembayaran', budgetAccount: 'Akun anggaran' }).map(([key, label]) => (
                <label className="field" key={key}>{label}<input value={resume[key] ?? ''} onChange={(event) => setResume((current) => ({ ...current, [key]: event.target.value }))} /></label>
              ))}
            </fieldset>
          </details>
          <div className="package-numbers">
            <h3 id="package-numbers-title" tabIndex={-1}>Nomor dan tanggal dokumen</h3>
            <p className="field-hint">Isi nomor yang sudah diketahui. Tanggal per dokumen yang kosong memakai tanggal dokumen paket.</p>
            {numberGroups.map(([owner, label]) => {
              const documents = applicable.filter((document) => document.owner === owner);
              if (!documents.length) return null;
              return (
                <fieldset key={owner} className="package-number-group" disabled={Boolean(busy)}>
                  <legend>{label}</legend>
                  {owner === 'sendiri' && <p className="field-hint">{demo ? 'Kode simulasi' : 'Kode akun Anda'} <code>{demo ? 'TOP' : numberCode}</code>.</p>}
                  {documents.map(({ key, label: documentLabel, series }) => (
                    <div className="package-number-row" key={key}>
                      <label className="field">{documentLabel}
                        <input className="code-input" id={`package-number-${key}`} value={numbers[key] ?? ''} placeholder={owner === 'referensi' ? 'Nomor rujukan' : 'Nomor dokumen'} onChange={(event) => setNumbers((current) => ({ ...current, [key]: event.target.value }))} spellCheck={false} />
                      </label>
                      {owner !== 'referensi' && <label className="field">Tanggal (opsional)
                        <input type="date" aria-label={`Tanggal ${documentLabel} (opsional)`} value={documentDates[key] ?? ''} onChange={(event) => setDocumentDates((current) => ({ ...current, [key]: event.target.value }))} />
                      </label>}
                      {series && <label className="field package-sequence">Urutan nomor {documentLabel} (opsional)
                        <input className="code-input" inputMode="numeric" pattern="[0-9]+" value={sequences[key] ?? ''} placeholder="001" onChange={(event) => setSequences((current) => ({ ...current, [key]: event.target.value }))} />
                        <span className="field-hint">Nomor dokumen yang diisi langsung akan dipakai.</span>
                      </label>}
                    </div>
                  ))}
                </fieldset>
              );
            })}
          </div>
          <div className="package-submit">
            <p className="field-hint">Perbarui daftar setelah mengubah bulan, format, atau isi dokumen.</p>
            <button type="submit" className="button button-primary" disabled={Boolean(busy || unsavedProfile)}>{busy === 'review' ? 'Memeriksa data…' : 'Perbarui daftar berkas'}</button>
          </div>
        </form>
      </section>}

      {contractView ? <>
        <section className="sheet" aria-labelledby="package-profile-title">
          <header className="sheet-header"><h2 id="package-profile-title" tabIndex={-1}>Profil pribadi dan kontrak</h2></header>
          <form className="package-fields" onSubmit={saveProfile}>
            {onboarding && <p className="field-hint">Lengkapi dan simpan data ini untuk mengisi dokumen di Paket Bulanan.</p>}
            <fieldset className="package-pair" disabled={Boolean(busy)}>
              {profileFields.map(([key, label, type]) => (
                <label className={`field ${type === 'date' ? '' : 'package-wide'}`} key={key}>{label}
                  <input type={type || 'text'} value={profile[key] ?? ''} onChange={(event) => setProfile((current) => ({ ...current, [key]: event.target.value }))} />
                </label>
              ))}
            </fieldset>
            <details className="package-resume-fields">
              <summary>Identitas, pembayaran, dan resume kontrak</summary>
              <fieldset className="package-pair" disabled={Boolean(busy)}>
                {reusableFields.map(([key, label]) => <label className="field" key={key}>{label}
                  <input value={profile[key] ?? ''} onChange={(event) => setProfile((current) => ({ ...current, [key]: event.target.value }))} />
                </label>)}
              </fieldset>
            </details>
            <Feedback feedback={feedback} area="profile" />
            <div className="contract-actions">
              <button type="submit" className={`button ${onboarding && !profileSaved ? 'button-primary' : 'button-outline'}`} disabled={Boolean(busy) || !dirty}>{busy === 'profile' ? 'Menyimpan…' : 'Simpan profil paket'}</button>
              {onboarding && profileSaved && <button type="button" className="button button-primary" onClick={onContinue} disabled={Boolean(busy || dirty)}>Lanjut ke Paket Bulanan</button>}
            </div>
          </form>
        </section>
        <section className="sheet" aria-labelledby="package-source-title">
          <header className="sheet-header"><h2 id="package-source-title">Lampiran kontrak</h2></header>
          <div className="package-fields">
            <p className="field-hint">Lampiran kontrak tersimpan untuk digunakan kembali pada bulan berikutnya.</p>
            {reusableSources.map((source) => <SourceForm key={source} source={source} attachment={stored.sources[source]} busy={busy} feedback={feedback} onAction={sourceAction} />)}
          </div>
        </section>
      </> : !demo && <section className="sheet readiness-sheet" aria-labelledby="readiness-title">
        <header className="sheet-header"><h2 id="readiness-title">Kesiapan paket</h2></header>
        <div className="readiness-overview">
          <p>Periksa data yang akan digunakan untuk bulan ini.</p>
          <img src="/tasta-documents.svg" alt="" width="94" height="68" />
        </div>
        <ul className="readiness-list">
          <li>
            <button type="button" className="text-action" onClick={onOpenContract} aria-describedby="readiness-profile-status">Profil kontrak</button>
            <span id="readiness-profile-status" className={`readiness-status ${hasContractData ? 'complete' : ''}`}>{hasContractData ? 'Data tersimpan' : 'Belum diisi'}</span>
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
    {!contractView && !demo && <section className="sheet monthly-sources" aria-labelledby="monthly-sources-title">
      <header className="sheet-header"><h2 id="monthly-sources-title" tabIndex={-1}>Lampiran bulan {month}</h2></header>
      <div className="package-fields">
        <p className="field-hint">Lampiran di sini mengikuti bulan dan alur pembayaran yang dipilih.</p>
        {monthlyError ? <><p className="feedback error" role="alert">{monthlyError}</p><button type="button" className="button button-outline" onClick={() => { setMonthlyError(''); setMonthlyAttempt((value) => value + 1); }}>Coba lagi</button></> : monthlySources?.month === month ? (
          <div className="monthly-source-items">{['laporan_bulanan', flow === 'UP' ? 'spby_scan' : 'spp_ls_scan'].map((source) => <SourceForm key={`${month}-${source}`} source={source} attachment={monthlySources.sources[source]} busy={busy} feedback={feedback} onAction={sourceAction} />)}</div>
        ) : <p role="status">Memuat lampiran bulanan…</p>}
      </div>
    </section>}
    </>
  );
}
