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
import { wordPaper } from "./package-paper.js";

const FONT = "Arial";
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

function templateFor(context, key) {
  return Array.isArray(context.templates)
    ? context.templates.find((template) => template?.key === key) ?? null
    : null;
}

function configuredTitle(context, key, fallback) {
  const template = templateFor(context, key);
  return template?.titleOverride === true && clean(template.title, "")
    ? clean(template.title)
    : fallback;
}

function openingParagraphs(context, key) {
  const openingText = templateFor(context, key)?.openingText;
  const lines = Array.isArray(openingText) ? openingText : typeof openingText === "string"
    ? openingText.split(/\r?\n/u) : [];
  return lines.filter((line) => String(line).trim()).map((line) => p(String(line).trim()));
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

function makeDocument(context, key, children) {
  const selectedPaper = context.paperByKey?.[key] ?? context.paper ?? "A4";
  return new Document({
    creator: "Tasta",
    description: "Draf administrasi bulanan yang harus diverifikasi sebelum digunakan",
    styles: {
      default: { document: { run: { font: FONT, size: 22 }, paragraph: { spacing: { line: 276 } } } },
    },
    sections: [{
      properties: {
        page: {
          size: wordPaper(selectedPaper),
          margin: { top: 900, right: 900, bottom: 900, left: 900 },
        },
      },
      children: [...header(context), draftMark(), ...openingParagraphs(context, key), ...children],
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
  return makeDocument(context, "jadwal", [
    title(configuredTitle(context, "jadwal", "JADWAL DOKUMEN ADMINISTRASI BULANAN")),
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
  return makeDocument(context, "surat_penyerahan", [
    title(configuredTitle(context, "surat_penyerahan", "SURAT PENYERAHAN PEKERJAAN DAN PERMOHONAN PEMERIKSAAN")),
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
  return makeDocument(context, "bapem", [
    title(configuredTitle(context, "bapem", "BERITA ACARA PEMERIKSAAN PEKERJAAN")),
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
  return makeDocument(context, "bast", [
    title(configuredTitle(context, "bast", "BERITA ACARA SERAH TERIMA PEKERJAAN")),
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
  return makeDocument(context, "nd_laporan", [
    title(configuredTitle(context, "nd_laporan", "NOTA DINAS")),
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
  return makeDocument(context, "ba_penyerahan", [
    title(configuredTitle(context, "ba_penyerahan", "BERITA ACARA PENYERAHAN HASIL PEKERJAAN")),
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
  return makeDocument(context, "bap", [
    title(configuredTitle(context, "bap", "BERITA ACARA PEMBAYARAN")),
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
  return makeDocument(context, "sptjm", [
    title(configuredTitle(context, "sptjm", "SURAT PERNYATAAN TANGGUNG JAWAB MUTLAK")),
    numberLine(ownNumber(context, "sptjm", "responsibilityStatement")),
    labelValue("Tanggal", docDate(context, "sptjm", "responsibilityStatement")),
    p(`Saya yang bertanda tangan di bawah ini, ${clean(profile.name, "[nama personel]")}, dalam kedudukan sebagai ${clean(profile.position, "[jabatan]")}, menyatakan bahwa data dan dokumen pekerjaan ${clean(profile.project)} periode ${dateText(context, context.periodStart)} sampai dengan ${dateText(context, context.periodEnd)} yang diajukan akan diperiksa kembali kebenaran dan kelengkapannya sebelum penandatanganan.`),
    p("Tanggung jawab atas pernyataan ini timbul setelah dokumen diverifikasi dan ditandatangani oleh pihak yang bersangkutan; draf otomatis ini bukan pernyataan yang telah ditandatangani."),
    ...signature(clean(profile.position, "Tenaga Ahli/Asisten"), profile.name),
  ]);
}

function receipt(context) {
  const profile = context.profile ?? {};
  return makeDocument(context, "kwitansi", [
    title(configuredTitle(context, "kwitansi", "KWITANSI")),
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
  return makeDocument(context, "invoice", [
    title(configuredTitle(context, "invoice", "INVOICE")),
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
  const resume = context.resume ?? {};
  const rows = [
    ["1", "Nomor dan Tanggal DIPA", `${ownNumber(context, "dipa")} / ${dateText(context, context.documentDates?.dipa)}`],
    ["2", "Kode Keg/Output/Akun", clean(resume.budgetAccount)],
    ["3", "Nomor dan Tanggal SPK", `${clean(profile.contractNumber)} / ${dateText(context, profile.contractDate)}`],
    ["4", "Nama", clean(profile.name)],
    ["5", "Alamat", clean(resume.address)],
    ["6", "Bank", clean(resume.bankName)],
    ["6", "Nomor Rekening", clean(resume.bankAccount)],
    ["6", "NPWP", clean(resume.taxNumber)],
    ["6", "Nilai Kontrak", clean(resume.contractValue)],
    ["7", "Uraian Volume Pekerjaan", clean(resume.workVolume, clean(profile.project))],
    ["8", "Cara Pembayaran", clean(resume.contractPaymentTerms, clean(context.flow).toUpperCase())],
    ["9", "Jangka Waktu Pelaksanaan", `${dateText(context, profile.contractStart)} s.d. ${dateText(context, profile.contractEnd)}`],
    ["10", "Ketentuan/Sanksi", clean(resume.terms)],
  ].map(([ordinal, label, value]) => new TableRow({ children: [cell(ordinal), cell(label, true), cell(value)] }));
  return makeDocument(context, "resume_kontrak", [
    title(configuredTitle(context, "resume_kontrak", "RESUME KONTRAK")),
    numberLine(ownNumber(context, "resume_kontrak", "contractResume", "resume")),
    labelValue("Tanggal resume", docDate(context, "resume_kontrak", "contractResume", "resume")),
    labelValue("Periode tagihan ini", `${dateText(context, context.periodStart)} s.d. ${dateText(context, context.periodEnd)}`),
    labelValue("Nilai tagihan periode", money(context.paymentAmount)),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: TABLE_BORDERS,
      rows: [new TableRow({ children: [cell("No.", true), cell("Uraian Isian", true), cell("Nilai", true)] }), ...rows],
    }),
    ...signature("Pejabat Pembuat Komitmen", profile.ppk),
  ]);
}

function verificationNote(context) {
  const profile = context.profile ?? {};
  return makeDocument(context, "nd_verifikasi", [
    title(configuredTitle(context, "nd_verifikasi", "NOTA DINAS")),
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

function approvalForwardingNote(context) {
  const profile = context.profile ?? {};
  const paymentInstrument = String(context.flow).toUpperCase() === "LS" ? "SPP-LS" : "SPBy";
  const paymentKey = String(context.flow).toUpperCase() === "LS" ? "spp_ls" : "spby";
  return makeDocument(context, "nd_pengantar", [
    title(configuredTitle(context, "nd_pengantar", "NOTA DINAS")),
    numberLine(ownNumber(context, "nd_pengantar")),
    labelValue("Tanggal", docDate(context, "nd_pengantar")),
    labelValue("Kepada", "Kuasa Pengguna Anggaran"),
    labelValue("Dari", "Pejabat Pembuat Komitmen"),
    labelValue("Hal", "Permohonan persetujuan penandatanganan SPM"),
    p(`Disampaikan berkas tagihan ${clean(profile.project)} periode ${dateText(context, context.periodStart)} sampai dengan ${dateText(context, context.periodEnd)} untuk ditelaah dan, apabila memenuhi ketentuan, diberikan persetujuan sesuai kewenangan.`),
    labelValue("ND permohonan verifikasi", ownNumber(context, "nd_verifikasi")),
    labelValue(paymentInstrument, ownNumber(context, paymentKey)),
    labelValue("Kontrak/SPK", clean(profile.contractNumber)),
    labelValue("Nilai pengajuan", money(context.paymentAmount)),
    p("Nota pengantar ini tidak menyatakan bahwa persetujuan telah diberikan."),
    ...signature("Pejabat Pembuat Komitmen"),
  ]);
}

function signingApprovalNote(context) {
  const profile = context.profile ?? {};
  return makeDocument(context, "nota_persetujuan", [
    title(configuredTitle(context, "nota_persetujuan", "NOTA PERSETUJUAN PENANDATANGANAN SPM")),
    numberLine(ownNumber(context, "nota_persetujuan")),
    labelValue("Tanggal", docDate(context, "nota_persetujuan")),
    labelValue("Kepada", "Pejabat Penguji dan Penandatangan Surat Perintah Membayar (PPSPM)"),
    labelValue("Dari", "Kuasa Pengguna Anggaran"),
    labelValue("ND pengantar PPK", ownNumber(context, "nd_pengantar")),
    labelValue("Pekerjaan", clean(profile.project)),
    labelValue("Periode layanan", `${dateText(context, context.periodStart)} s.d. ${dateText(context, context.periodEnd)}`),
    labelValue("Jalur pembayaran", clean(context.flow).toUpperCase()),
    labelValue("Nilai pengajuan", money(context.paymentAmount)),
    p("Keputusan persetujuan: [diisi oleh Kuasa Pengguna Anggaran setelah pemeriksaan]."),
    p("Dokumen draf ini tidak merupakan persetujuan atau perintah penandatanganan SPM sebelum ditandatangani pejabat berwenang."),
    ...signature("Kuasa Pengguna Anggaran"),
  ]);
}

function testingSheet(context) {
  const flow = clean(context.flow).toUpperCase();
  const paymentInstrument = flow === "LS" ? "Surat Permintaan Pembayaran (SPP-LS)" : "Surat Perintah Bayar (SPBy)";
  const paymentKey = flow === "LS" ? "spp_ls" : "spby";
  const items = [
    ["Kontrak", "Nota Dinas KAPK ke PPK"],
    ["Kontrak", "Nota Dinas PPK ke Pejabat Pengadaan"],
    ["Kontrak", "HPS dan KAK"],
    ["Kontrak", "Summary Report dan dokumen pemilihan"],
    ["Kontrak", "SPPBJ dan SPK"],
    ["Bulanan", "Surat Penyerahan Pekerjaan"],
    ["Bulanan", "Berita Acara Serah Terima"],
    ["Bulanan", "Invoice dan Kwitansi"],
    ["Bulanan", "Berita Acara Pembayaran"],
    ["Bulanan", "Resume Kontrak"],
    ["Bulanan", "Salinan rekening dan NPWP"],
    ["Bulanan", "SPTJM tenaga ahli"],
    ["Persetujuan", "ND Permohonan Verifikasi"],
    ["Persetujuan", "ND Pengantar Persetujuan"],
    ["Persetujuan", "Nota Persetujuan Penandatanganan SPM"],
    ["Keabsahan", "SSP dan faktur pajak bila berlaku"],
    ["Keabsahan", "Laporan pendahuluan/antara/akhir sesuai termin"],
    ["Keabsahan", paymentInstrument],
    ["Anggaran", "Ketersediaan pagu dalam DIPA"],
  ];
  const rows = items.map(([group, label], index) => new TableRow({ children: [
    cell(String(index + 1)), cell(group), cell(label), cell(""), cell(""), cell(""), cell(""),
  ] }));
  return makeDocument(context, "lembar_pengujian", [
    title(configuredTitle(context, "lembar_pengujian", `LEMBAR PENGUJIAN DOKUMEN ${flow} TENAGA AHLI`)),
    numberLine(ownNumber(context, "lembar_pengujian")),
    labelValue("Tanggal", docDate(context, "lembar_pengujian")),
    labelValue("Dari bagian/subdit", clean(profileOrganization(context))),
    labelValue("ND permohonan verifikasi", ownNumber(context, "nd_verifikasi")),
    labelValue("ND pengantar persetujuan", ownNumber(context, "nd_pengantar")),
    labelValue("DIPA", ownNumber(context, "dipa")),
    labelValue(paymentInstrument, ownNumber(context, paymentKey)),
    labelValue("Pekerjaan", clean(context.profile?.project)),
    labelValue("Periode layanan", `${dateText(context, context.periodStart)} s.d. ${dateText(context, context.periodEnd)}`),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE }, borders: TABLE_BORDERS,
      rows: [new TableRow({ children: [
        cell("No.", true), cell("Kelompok", true), cell("Berkas yang diperiksa", true),
        cell("BPP", true), cell("Verifikator", true), cell("Perbaikan", true), cell("Kasubbag Verifikasi", true),
      ] }), ...rows],
    }),
    p("Hasil pemeriksaan diisi oleh petugas berwenang. Berkas yang tidak sesuai dikembalikan untuk diperbaiki.", { italics: true }),
    ...signature("Petugas/Pejabat verifikasi yang berwenang"),
  ]);
}

function profileOrganization(context) {
  return context.profile?.organization ?? "";
}

async function pack(document) {
  return Buffer.from(await Packer.toBuffer(document));
}

export const WORD_PATHS = Object.freeze({
  jadwal: "Word/00-Jadwal.docx",
  surat_penyerahan: "Word/09-Surat-Penyerahan.docx",
  bapem: "Word/10-BA-Pemeriksaan.docx",
  bast: "Word/11-BA-Serah-Terima.docx",
  nd_laporan: "Word/12-ND-Laporan-PPK-KPA.docx",
  ba_penyerahan: "Word/13-BA-Penyerahan-PPK-KPA.docx",
  bap: "Word/14-BA-Pembayaran.docx",
  kwitansi: "Word/15-Kwitansi.docx",
  invoice: "Word/16-Invoice.docx",
  resume_kontrak: "Word/17-Resume-Kontrak.docx",
  sptjm: "Word/18-SPTJM-TA.docx",
  nd_verifikasi: "Word/19-ND-Verifikasi-PPK-PPSPM.docx",
  nd_pengantar: "Word/20-ND-Pengantar-Persetujuan.docx",
  nota_persetujuan: "Word/21-Nota-Persetujuan-Penandatanganan-SPM.docx",
  lembar_pengujian: "Word/22-Lembar-Pengujian-Tenaga-Ahli.docx",
});

export function wordPathForKey(key) {
  return WORD_PATHS[key];
}

const WORD_BUILDERS = Object.freeze({
  jadwal: schedule,
  surat_penyerahan: submission,
  bapem: inspection,
  bast: handover,
  nd_laporan: reportToKpa,
  ba_penyerahan: resultHandover,
  bap: paymentReport,
  kwitansi: receipt,
  invoice,
  resume_kontrak: contractResume,
  sptjm,
  nd_verifikasi: verificationNote,
  nd_pengantar: approvalForwardingNote,
  nota_persetujuan: signingApprovalNote,
  lembar_pengujian: testingSheet,
});

/**
 * Builds clean Word drafts from structured monthly data. The files intentionally
 * reconstruct the evidenced administrative structure instead of copying filled
 * source templates, which contain sample-specific values and signatures.
 */
export async function buildWordFiles(context, keys) {
  if (!context || typeof context !== "object") throw new TypeError("context is required");
  if (keys !== undefined && !Array.isArray(keys)) throw new TypeError("keys must be an array");
  const requested = keys ?? Object.keys(WORD_PATHS);
  const unknown = requested.filter((key) => !WORD_BUILDERS[key]);
  if (unknown.length) throw new RangeError(`Unknown Word document key: ${unknown.join(", ")}`);
  const selected = [...new Set(requested)].filter((key) => (
    key !== "ba_penyerahan" || String(context.flow).toUpperCase() === "UP"
  ));
  return Object.fromEntries(await Promise.all(selected.map(async (key) => [
    wordPathForKey(key),
    await pack(WORD_BUILDERS[key](context)),
  ])));
}
