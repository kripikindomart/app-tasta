export async function archiveRequest(accountId, path, { method = 'GET', data, signal, download } = {}) {
  let response;
  try {
    response = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: {
        'X-Tasta-Account': accountId,
        ...(data === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: data === undefined ? undefined : JSON.stringify(data),
      signal,
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('Koneksi ke Tasta terputus. Coba lagi.');
  }

  if (response.status === 204) return;
  if (response.ok && download) {
    const disposition = response.headers.get('content-disposition');
    const encodedName = /filename\*=UTF-8''([^;]+)/i.exec(disposition ?? '')?.[1];
    return {
      blob: await response.blob(),
      name: encodedName ? decodeURIComponent(encodedName) : null,
      previewReceipt: response.headers.get('x-tasta-preview'),
    };
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    const error = new Error(result?.error || 'Permintaan arsip belum bisa diproses. Coba lagi.');
    error.status = response.status;
    throw error;
  }
  return result;
}

export function recordsPath(period, search = '') {
  const query = new URLSearchParams({ period });
  if (search) query.set('q', search);
  return `/api/records?${query}`;
}

export function saveDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function readAttachment(file) {
  if (!/\.(?:pdf|docx?|xlsx?|png|jpe?g)$/i.test(file.name)) {
    throw new Error('Pilih file PDF, DOC, DOCX, XLS, XLSX, PNG, JPG, atau JPEG.');
  }
  if (file.size > 8 * 1024 * 1024) throw new Error('Ukuran lampiran maksimal 8 MiB.');

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => resolve({ name: file.name, base64: reader.result.split(',')[1] }));
    reader.addEventListener('error', () => reject(new Error('Lampiran belum bisa dibaca. Pilih file lagi.')));
    reader.readAsDataURL(file);
  });
}

function csvCell(value) {
  const text = String(value ?? '');
  const formula = /^[\s\u0000-\u001f\ufeff]*[=+\-@＝＋－＠]/u.test(text) || /^[\t\r\n]/u.test(text);
  return `"${(formula ? `'${text}` : text).replaceAll('"', '""')}"`;
}

export function archiveCsv(records, typeLabel, statusLabel) {
  const columns = ['Bulan', 'Jenis dokumen', 'Nomor dokumen', 'Instansi atau penerbit', 'Tanggal dokumen', 'Nomor referensi', 'Status', 'Catatan', 'Lampiran'];
  const rows = records.map((record) => [record.period, typeLabel(record.type), record.number, record.issuer, record.documentDate, record.references.join('\n'), statusLabel(record.status), record.notes, record.attachment?.name]);
  return '\ufeff' + [columns, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
