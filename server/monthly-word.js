import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";

const FONT = "Arial";
const NONE = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
const TABLE_BORDERS = {
  top: { style: BorderStyle.SINGLE, size: 4, color: "808080" },
  bottom: { style: BorderStyle.SINGLE, size: 4, color: "808080" },
  left: { style: BorderStyle.SINGLE, size: 4, color: "808080" },
  right: { style: BorderStyle.SINGLE, size: 4, color: "808080" },
  insideHorizontal: { style: BorderStyle.SINGLE, size: 2, color: "B7B7B7" },
  insideVertical: { style: BorderStyle.SINGLE, size: 2, color: "B7B7B7" },
};

function clean(value, fallback = "-") {
  const text = value === null || value === undefined ? "" : String(value).trim();
  return text || fallback;
}

function pick(object, keys, fallback = "-") {
  for (const key of keys) {
    if (object?.[key] !== null && object?.[key] !== undefined && String(object[key]).trim()) {
      return String(object[key]).trim();
    }
  }
  return fallback;
}

function ownNumber(context, ...keys) {
  return pick(context.numbers, keys, "[nomor belum ditetapkan]");
}

function dateText(context, value) {
  if (!value) return "[tanggal belum ditetapkan]";
  try {
    return clean(context.formatDate?.(value), clean(value));
  } catch {
    return clean(value);
  }
}

function docDate(context, ...keys) {
  return dateText(context, pick(context.documentDates, keys, context.documentDate));
}

function money(value) {
  return clean(value, "[nilai belum diisi]");
}

function run(text, options = {}) {
  return new TextRun({ text: clean(text, ""), font: FONT, size: options.size ?? 22, ...options });
}

function p(text = "", options = {}) {
  return new Paragraph({
    alignment: options.alignment,
    heading: options.heading,
    spacing: { after: options.after ?? 120, line: 276 },
    children: [run(text, { bold: options.bold, italics: options.italics, size: options.size })],
  });
}

function title(text) {
  return p(text, { bold: true, size: 26, alignment: AlignmentType.CENTER, after: 80 });
}

function numberLine(number) {
  return p(`Nomor: ${number}`, { alignment: AlignmentType.CENTER, after: 180 });
}

function draftMark() {
  return p("DRAF - UNTUK VERIFIKASI DAN PENANDATANGANAN", {
    bold: true,
    size: 18,
    alignment: AlignmentType.CENTER,
    after: 200,
  });
}

function labelValue(label, value) {
  return p(`${label}: ${clean(value)}`);
}

function signature(role, name) {
  return [
    p("", { after: 80 }),
    p(role, { alignment: AlignmentType.CENTER, after: 720 }),
    p(clean(name, "(........................................................)"), { alignment: AlignmentType.CENTER }),
  ];
}

function header(context) {
  return [
    p(clean(context.profile?.organization, "[nama organisasi]"), {
      bold: true,
      size: 24,
      alignment: AlignmentType.CENTER,
      after: 60,
    }),
  ];
}

function makeDocument(context, children) {
  return new Document({
    creator: "Tasta",
    description: "Draf administrasi bulanan yang harus diverifikasi sebelum digunakan",
    styles: {
      default: { document: { run: { font: FONT, size: 22 }, paragraph: { spacing: { line: 276 } } } },
    },
    sections: [{
      properties: { page: { margin: { top: 900, right: 900, bottom: 900, left: 900 } } },
      children: [...header(context), draftMark(), ...children],
    }],
  });
}

function cell(text, bold = false) {
  return new TableCell({
    margins: { top: 100, bottom: 100, left: 100, right: 100 },
    children: [p(text, { bold, after: 0 })],
  });
}

function schedule(context) {
  const rows = [
    new TableRow({ children: [cell("No.", true), cell("Dokumen", true), cell("Pemilik nomor", true), cell("Nomor", true), cell("Tanggal", true)] }),
  ];
  const documents = Array.isArray(context.documents) ? context.documents : [];
  documents.forEach((item, index) => {
    const key = clean(item.key, `document-${index + 1}`);
    const isContract = /^(spk|contract|kontrak)$/i.test(key);
    rows.push(new TableRow({ children: [
      cell(String(index + 1)),
      cell(clean(item.label, key)),
      cell(clean(item.owner, "Belum ditetapkan")),
      cell(isContract ? clean(context.profile?.contractNumber) : ownNumber(context, key)),
      cell(isContract ? dateText(context, context.profile?.contractDate) : item.owner === "referensi"
        ? dateText(context, context.documentDates?.[key]) : docDate(context, key)),
    ] }));
  });
  return makeDocument(context, [
    title("JADWAL DOKUMEN ADMINISTRASI BULANAN"),
    labelValue("Periode layanan", `${dateText(context, context.periodStart)} s.d. ${dateText(context, context.periodEnd)}`),
    labelValue("Periode kontrak", `${dateText(context, context.profile?.contractStart)} s.d. ${dateText(context, context.profile?.contractEnd)}`),
    labelValue("Kontrak/SPK", `${clean(context.profile?.contractNumber)} tanggal ${dateText(context, context.profile?.contractDate)}`),
    labelValue("Metode pembayaran", clean(context.flow).toUpperCase()),
    new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, borders: TABLE_BORDERS, rows }),
    p("Catatan: bulan layanan, tanggal dokumen, dan periode kontrak adalah data yang berbeda dan tidak saling menggantikan.", { italics: true }),
  ]);
}

function submission(context) {
  const profile = context.profile ?? {};
  return makeDocument(context, [
    title("SURAT PENYERAHAN PEKERJAAN DAN PERMOHONAN PEMERIKSAAN"),
    numberLine(ownNumber(context, "surat_penyerahan")),
    labelValue("Tanggal", docDate(context, "surat_penyerahan")),
    labelValue("Kepada", "Pejabat Pembuat Komitmen"),
    labelValue("Perihal", "Penyerahan pekerjaan dan permohonan pemeriksaan pekerjaan"),
    p(`Dengan hormat, saya menyerahkan hasil pekerjaan ${clean(profile.project)} untuk periode ${dateText(context, context.periodStart)} sampai dengan ${dateText(context, context.periodEnd)} berdasarkan Kontrak/SPK Nomor ${clean(profile.contractNumber)} tanggal ${dateText(context, profile.contractDate)}.`),
    p("Mohon hasil pekerjaan tersebut diperiksa sesuai ketentuan kontrak. Surat ini merupakan draf dan tidak menyatakan bahwa pemeriksaan atau persetujuan telah diberikan."),
    ...signature(clean(profile.position, "Tenaga Ahli/Asisten"), profile.name),
  ]);
}

function inspection(context) {
  const profile = context.profile ?? {};
  return makeDocument(context, [
    title("BERITA ACARA PEMERIKSAAN PEKERJAAN"),
    numberLine(ownNumber(context, "inspection", "bapem", "inspectionReport")),
    labelValue("Tanggal", docDate(context, "inspection", "bapem", "inspectionReport")),
    p(`Draf berita acara ini disiapkan untuk pemeriksaan pekerjaan ${clean(profile.project)} periode ${dateText(context, context.periodStart)} sampai dengan ${dateText(context, context.periodEnd)}.`),
    labelValue("Surat permohonan yang diperiksa", ownNumber(context, "surat_penyerahan")),
    labelValue("Kontrak/SPK rujukan", clean(profile.contractNumber)),
    p("Hasil pemeriksaan: [diisi oleh pejabat pemeriksa]."),
    p("Catatan/perbaikan: [diisi bila diperlukan]."),
    ...signature("Pejabat Pembuat Komitmen/Pemeriksa yang berwenang", profile.ppk),
  ]);
}

function handover(context) {
  const profile = context.profile ?? {};
  return makeDocument(context, [
    title("BERITA ACARA SERAH TERIMA PEKERJAAN"),
    numberLine(ownNumber(context, "handover", "bast", "workHandover")),
    labelValue("Tanggal", docDate(context, "handover", "bast", "workHandover")),
    p(`Draf serah terima pekerjaan ${clean(profile.project)} untuk periode ${dateText(context, context.periodStart)} sampai dengan ${dateText(context, context.periodEnd)}.`),
    labelValue("Kontrak/SPK", clean(profile.contractNumber)),
    labelValue("Surat penyerahan", ownNumber(context, "surat_penyerahan")),
    labelValue("Berita acara pemeriksaan", ownNumber(context, "inspection", "bapem", "inspectionReport")),
    p("Pernyataan serah terima berlaku hanya setelah para pihak memverifikasi isi dan menandatangani dokumen ini."),
    ...signature(clean(profile.position, "Tenaga Ahli/Asisten"), profile.name),
    ...signature("Pejabat Pembuat Komitmen", profile.ppk),
  ]);
}

function reportToKpa(context) {
  const profile = context.profile ?? {};
  return makeDocument(context, [
    title("NOTA DINAS"),
    numberLine(ownNumber(context, "nd_laporan")),
    labelValue("Tanggal", docDate(context, "nd_laporan")),
    labelValue("Kepada", "Kuasa Pengguna Anggaran"),
    labelValue("Dari", "Pejabat Pembuat Komitmen"),
    labelValue("Hal", "Laporan hasil serah terima pekerjaan"),
    p(`Disampaikan draf laporan administrasi serah terima pekerjaan ${clean(profile.project)} periode ${dateText(context, context.periodStart)} sampai dengan ${dateText(context, context.periodEnd)} untuk ditelaah lebih lanjut.`),
    labelValue("Surat penyerahan", ownNumber(context, "surat_penyerahan")),
    labelValue("BAST", ownNumber(context, "handover", "bast", "workHandover")),
    labelValue("Kontrak/SPK", clean(profile.contractNumber)),
    p("Nota ini tidak menyatakan persetujuan KPA atau hasil pemeriksaan administratif sebelum tindakan tersebut benar-benar dilakukan."),
    ...signature("Pejabat Pembuat Komitmen", profile.ppk),
  ]);
}

function resultHandover(context) {
  const profile = context.profile ?? {};
  return makeDocument(context, [
    title("BERITA ACARA PENYERAHAN HASIL PEKERJAAN"),
    numberLine(ownNumber(context, "ba_penyerahan")),
    labelValue("Tanggal", docDate(context, "ba_penyerahan")),
    p(`Draf penyerahan hasil pekerjaan ${clean(profile.project)} dari PPK kepada KPA untuk periode ${dateText(context, context.periodStart)} sampai dengan ${dateText(context, context.periodEnd)}.`),
    labelValue("BAST TA/Penyedia dengan PPK", ownNumber(context, "handover", "bast", "workHandover")),
    labelValue("Kontrak/SPK", clean(profile.contractNumber)),
    p("Penyerahan dan penerimaan dinyatakan sah hanya setelah pemeriksaan dan penandatanganan oleh pejabat yang berwenang."),
    ...signature("Pejabat Pembuat Komitmen", profile.ppk),
    ...signature("Kuasa Pengguna Anggaran", profile.kpa),
  ]);
}

function paymentReport(context) {
  const profile = context.profile ?? {};
  return makeDocument(context, [
    title("BERITA ACARA PEMBAYARAN"),
    numberLine(ownNumber(context, "payment", "bap", "paymentReport")),
    labelValue("Tanggal", docDate(context, "payment", "bap", "paymentReport")),
    labelValue("Pekerjaan", clean(profile.project)),
    labelValue("Periode", `${dateText(context, context.periodStart)} s.d. ${dateText(context, context.periodEnd)}`),
    labelValue("Kontrak/SPK", clean(profile.contractNumber)),
    labelValue("BAST", ownNumber(context, "handover", "bast", "workHandover")),
    labelValue("Nilai pengajuan", money(context.paymentAmount)),
    p("Nilai dan kelayakan pembayaran harus diverifikasi terhadap kontrak, hasil pemeriksaan, pajak, dan dokumen tagihan sebelum dokumen ditandatangani."),
    ...signature("Pejabat Pembuat Komitmen", profile.ppk),
    ...signature(clean(profile.position, "Tenaga Ahli/Asisten"), profile.name),
  ]);
}

function sptjm(context) {
  const profile = context.profile ?? {};
  return makeDocument(context, [
    title("SURAT PERNYATAAN TANGGUNG JAWAB MUTLAK"),
    numberLine(ownNumber(context, "sptjm", "responsibilityStatement")),
    labelValue("Tanggal", docDate(context, "sptjm", "responsibilityStatement")),
    p(`Saya yang bertanda tangan di bawah ini, ${clean(profile.name, "[nama personel]")}, dalam kedudukan sebagai ${clean(profile.position, "[jabatan]")}, menyatakan bahwa data dan dokumen pekerjaan ${clean(profile.project)} periode ${dateText(context, context.periodStart)} sampai dengan ${dateText(context, context.periodEnd)} yang diajukan akan diperiksa kembali kebenaran dan kelengkapannya sebelum penandatanganan.`),
    p("Tanggung jawab atas pernyataan ini timbul setelah dokumen diverifikasi dan ditandatangani oleh pihak yang bersangkutan; draf otomatis ini bukan pernyataan yang telah ditandatangani."),
    ...signature(clean(profile.position, "Tenaga Ahli/Asisten"), profile.name),
  ]);
}

function receipt(context) {
  const profile = context.profile ?? {};
  return makeDocument(context, [
    title("KWITANSI"),
    numberLine(ownNumber(context, "receipt", "kwitansi")),
    labelValue("Tanggal", docDate(context, "receipt", "kwitansi")),
    labelValue("Untuk pembayaran", `${clean(profile.project)} periode ${dateText(context, context.periodStart)} s.d. ${dateText(context, context.periodEnd)}`),
    labelValue("Berdasarkan Kontrak/SPK", clean(profile.contractNumber)),
    labelValue("Nilai", money(context.paymentAmount)),
    p("Status penerimaan dana: [diisi setelah pembayaran benar-benar diterima]."),
    ...signature("Penerima", profile.name),
    ...signature("Pejabat Pembuat Komitmen", profile.ppk),
  ]);
}

function invoice(context) {
  const profile = context.profile ?? {};
  return makeDocument(context, [
    title("INVOICE"),
    numberLine(ownNumber(context, "invoice")),
    labelValue("Tanggal", docDate(context, "invoice")),
    labelValue("Ditagihkan kepada", clean(profile.organization, "[nama organisasi]")),
    labelValue("Pekerjaan", clean(profile.project)),
    labelValue("Periode layanan", `${dateText(context, context.periodStart)} s.d. ${dateText(context, context.periodEnd)}`),
    labelValue("Kontrak/SPK", clean(profile.contractNumber)),
    labelValue("Jumlah tagihan", money(context.paymentAmount)),
    p("Rincian pajak/potongan: [diisi dan diverifikasi oleh petugas berwenang]."),
    ...signature(clean(profile.position, "Tenaga Ahli/Asisten"), profile.name),
  ]);
}

function contractResume(context) {
  const profile = context.profile ?? {};
  return makeDocument(context, [
    title("RESUME KONTRAK"),
    numberLine(ownNumber(context, "contractResume", "resume")),
    labelValue("Tanggal resume", docDate(context, "contractResume", "resume")),
    labelValue("Pekerjaan", clean(profile.project)),
    labelValue("Kontrak/SPK", clean(profile.contractNumber)),
    labelValue("Tanggal kontrak", dateText(context, profile.contractDate)),
    labelValue("Jangka waktu kontrak", `${dateText(context, profile.contractStart)} s.d. ${dateText(context, profile.contractEnd)}`),
    labelValue("Periode tagihan ini", `${dateText(context, context.periodStart)} s.d. ${dateText(context, context.periodEnd)}`),
    labelValue("Metode pembayaran", clean(context.flow).toUpperCase()),
    labelValue("Nilai tagihan periode", money(context.paymentAmount)),
    p("Data DIPA, akun, bank, pajak, nilai kontrak total, dan termin: [dilengkapi dari sumber resmi sebelum digunakan]."),
    ...signature("Pejabat Pembuat Komitmen", profile.ppk),
  ]);
}

function verificationNote(context) {
  const profile = context.profile ?? {};
  return makeDocument(context, [
    title("NOTA DINAS"),
    numberLine(ownNumber(context, "nd_verifikasi")),
    labelValue("Tanggal", docDate(context, "nd_verifikasi")),
    labelValue("Kepada", "Pejabat Penguji dan Penandatangan Surat Perintah Membayar (PPSPM)"),
    labelValue("Dari", "Pejabat Pembuat Komitmen"),
    labelValue("Hal", "Permohonan verifikasi berkas tagihan tenaga ahli/konsultan"),
    p(`Mohon dilakukan verifikasi atas kebenaran, kelengkapan, dan keabsahan berkas tagihan ${clean(profile.project)} periode ${dateText(context, context.periodStart)} sampai dengan ${dateText(context, context.periodEnd)}.`),
    labelValue("Kontrak/SPK", clean(profile.contractNumber)),
    labelValue("BAST", ownNumber(context, "handover", "bast", "workHandover")),
    labelValue("BA Pembayaran", ownNumber(context, "payment", "bap", "paymentReport")),
    labelValue("Metode", clean(context.flow).toUpperCase()),
    p("Hasil verifikasi dan persetujuan diisi oleh pejabat yang berwenang; nota ini hanya permohonan verifikasi."),
    ...signature("Pejabat Pembuat Komitmen", profile.ppk),
  ]);
}

async function pack(document) {
  return Buffer.from(await Packer.toBuffer(document));
}

/**
 * Builds clean Word drafts from structured monthly data. The files intentionally
 * reconstruct the evidenced administrative structure instead of copying filled
 * source templates, which contain sample-specific values and signatures.
 */
export async function buildWordFiles(context) {
  if (!context || typeof context !== "object") throw new TypeError("context is required");

  const specs = [
    ["Word/00-Jadwal.docx", schedule(context)],
    ["Word/09-Surat-Penyerahan.docx", submission(context)],
    ["Word/10-BA-Pemeriksaan.docx", inspection(context)],
    ["Word/11-BA-Serah-Terima.docx", handover(context)],
    ["Word/12-ND-Laporan-PPK-KPA.docx", reportToKpa(context)],
    ["Word/14-BA-Pembayaran.docx", paymentReport(context)],
    ["Word/15-Kwitansi.docx", receipt(context)],
    ["Word/16-Invoice.docx", invoice(context)],
    ["Word/17-Resume-Kontrak.docx", contractResume(context)],
    ["Word/18-SPTJM-TA.docx", sptjm(context)],
    ["Word/19-ND-Verifikasi-PPK-PPSPM.docx", verificationNote(context)],
  ];
  if (String(context.flow).toUpperCase() === "UP") {
    specs.splice(5, 0, ["Word/13-BA-Penyerahan-PPK-KPA.docx", resultHandover(context)]);
  }

  return Object.fromEntries(await Promise.all(specs.map(async ([path, document]) => [path, await pack(document)])));
}
