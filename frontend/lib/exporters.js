// All file exports in one place: the weekly schedule ("Tam Cədvəl") and the admin
// "Hesabat" report. Heavy libraries (jspdf, xlsx, docx) are imported lazily so they only
// download when someone actually clicks an export button.

const DAY_KEYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const HOURS = Array.from({ length: 16 }, (_, i) => 6 + i); // matches AdminSchedulePanel.jsx / StaffSchedule.jsx

// Shapes the stored schedule + member list into one plain 2D array of strings per day
// (header row + one row per employee) — every exporter below builds its file from this
// same shape, so XLSX/PDF/DOCX never have to re-derive it three different ways.
function buildDayRows(members, byEmployee, dayKey, dayLabel) {
  const header = [dayLabel, ...HOURS.map((h) => String(h).padStart(2, "0")), "Cəmi", "Qeyd"];
  const rows = members.map((m) => {
    const entry = byEmployee?.[m.key]?.days?.[dayKey];
    const hourMap = Object.fromEntries((entry?.hours || []).map(({ hour, code }) => [hour, code]));
    return [m.name, ...HOURS.map((h) => hourMap[h] || ""), entry?.total ?? "", entry?.note ?? ""];
  });
  return [header, ...rows];
}

function buildAllDays(members, byEmployee, dayNames) {
  return DAY_KEYS.map((dayKey) => ({
    dayKey,
    label: dayNames[dayKey] || dayKey,
    rows: buildDayRows(members, byEmployee, dayKey, dayNames[dayKey] || dayKey),
  }));
}

// jsPDF's built-in fonts only cover Latin-1, so ə/Ə (and Cyrillic) come out as garbage.
// A subset of DejaVu Sans (Latin + Latin Extended + Cyrillic, ~85KB each, served from
// /public/fonts) is fetched on first PDF export and embedded into every PDF we make.
const PDF_FONT = "DejaVuSans";
let pdfFontCache = null;

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  return btoa(binary);
}

async function loadPdfFonts() {
  if (!pdfFontCache) {
    pdfFontCache = Promise.all(
      ["/fonts/DejaVuSans.ttf", "/fonts/DejaVuSans-Bold.ttf"].map(async (url) => {
        const resp = await fetch(url);
        if (!resp.ok) throw new Error(`Font yüklənmədi (${resp.status})`);
        return arrayBufferToBase64(await resp.arrayBuffer());
      })
    ).catch((error) => {
      pdfFontCache = null; // allow a retry on the next click
      throw error;
    });
  }
  return pdfFontCache;
}

async function createPdf({ orientation = "portrait" } = {}) {
  const [{ default: jsPDF }, { default: autoTable }, [regular, bold]] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
    loadPdfFonts(),
  ]);
  const doc = new jsPDF({ orientation, unit: "pt", format: "a4" });
  doc.addFileToVFS("DejaVuSans.ttf", regular);
  doc.addFont("DejaVuSans.ttf", PDF_FONT, "normal");
  doc.addFileToVFS("DejaVuSans-Bold.ttf", bold);
  doc.addFont("DejaVuSans-Bold.ttf", PDF_FONT, "bold");
  doc.setFont(PDF_FONT, "normal");
  return { doc, autoTable };
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoking synchronously can cancel the download in some browsers (Firefox/Safari).
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function fileBase(weekLabel) {
  return `qrafik-${(weekLabel || "hazirki-hefte").trim().replace(/[^a-z0-9]+/gi, "-")}`;
}

export async function exportScheduleXlsx(members, scheduleData, dayNames) {
  const XLSX = await import("xlsx");
  const days = buildAllDays(members, scheduleData?.byEmployee, dayNames);
  const workbook = XLSX.utils.book_new();
  days.forEach(({ label, rows }) => {
    const sheet = XLSX.utils.aoa_to_sheet(rows);
    XLSX.utils.book_append_sheet(workbook, sheet, label.slice(0, 31));
  });
  XLSX.writeFile(workbook, `${fileBase(scheduleData?.weekLabel)}.xlsx`);
}

export async function exportSchedulePdf(members, scheduleData, dayNames) {
  const { doc, autoTable } = await createPdf({ orientation: "landscape" });
  const days = buildAllDays(members, scheduleData?.byEmployee, dayNames);

  days.forEach(({ label, rows }, i) => {
    if (i > 0) doc.addPage();
    doc.setFontSize(11);
    doc.text(`${scheduleData?.weekLabel || ""} — ${label}`, 24, 24);
    autoTable(doc, {
      startY: 36,
      head: [rows[0]],
      body: rows.slice(1),
      styles: { font: PDF_FONT, fontSize: 7, cellPadding: 2 },
      headStyles: { font: PDF_FONT, fontStyle: "bold" },
    });
  });

  doc.save(`${fileBase(scheduleData?.weekLabel)}.pdf`);
}

export async function exportScheduleDocx(members, scheduleData, dayNames) {
  const { Document, Packer, Table, TableRow, TableCell, Paragraph, HeadingLevel, WidthType } = await import("docx");
  const days = buildAllDays(members, scheduleData?.byEmployee, dayNames);

  const toTable = (rows) =>
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: rows.map(
        (row) =>
          new TableRow({
            children: row.map((cell) => new TableCell({ width: { size: 100 / row.length, type: WidthType.PERCENTAGE }, children: [new Paragraph(String(cell))] })),
          })
      ),
    });

  const sections = days.flatMap(({ label, rows }) => [
    new Paragraph({ text: label, heading: HeadingLevel.HEADING_2 }),
    toTable(rows),
    new Paragraph({ text: "" }),
  ]);

  const doc = new Document({
    sections: [{ children: [new Paragraph({ text: scheduleData?.weekLabel || "", heading: HeadingLevel.HEADING_1 }), ...sections] }],
  });

  const blob = await Packer.toBlob(doc);
  downloadBlob(blob, `${fileBase(scheduleData?.weekLabel)}.docx`);
}

export async function exportScheduleJpeg(tableElement, weekLabel) {
  const { default: html2canvas } = await import("html2canvas");
  const canvas = await html2canvas(tableElement, { backgroundColor: "#ffffff", scale: 2 });
  canvas.toBlob((blob) => {
    if (blob) downloadBlob(blob, `${fileBase(weekLabel)}.jpg`);
  }, "image/jpeg", 0.92);
}

// ---------- "Hesabat" report ----------
// The report panel builds one plain document model — { title, subtitle, sections: [{ title,
// head, rows }] } — from exactly what it shows on screen, and every format below just
// renders that model. So PDF, XLSX, DOCX and CSV can never disagree with each other or
// with the screen.

function reportFileBase(model) {
  return `hesabat-${model.fileTag}`.replace(/[^a-z0-9-]+/gi, "-");
}

async function exportReportPdf(model) {
  const { doc, autoTable } = await createPdf({ orientation: "landscape" });
  doc.setFont(PDF_FONT, "bold");
  doc.setFontSize(16);
  doc.text(model.title, 32, 40);
  doc.setFont(PDF_FONT, "normal");
  doc.setFontSize(9);
  doc.setTextColor(120);
  doc.text(model.subtitle, 32, 56);
  doc.setTextColor(0);

  let y = 72;
  model.sections.forEach((section) => {
    if (y > doc.internal.pageSize.getHeight() - 80) {
      doc.addPage();
      y = 40;
    }
    doc.setFont(PDF_FONT, "bold");
    doc.setFontSize(11);
    doc.text(section.title, 32, y + 12);
    doc.setFont(PDF_FONT, "normal");
    autoTable(doc, {
      startY: y + 20,
      head: [section.head],
      body: section.rows.length ? section.rows : [[{ content: section.empty || "—", colSpan: section.head.length }]],
      margin: { left: 32, right: 32 },
      styles: { font: PDF_FONT, fontSize: 8, cellPadding: 4 },
      headStyles: { font: PDF_FONT, fontStyle: "bold", fillColor: [24, 24, 27], textColor: 255 },
      alternateRowStyles: { fillColor: [246, 246, 247] },
    });
    y = doc.lastAutoTable.finalY + 24;
  });

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i += 1) {
    doc.setPage(i);
    doc.setFontSize(7);
    doc.setTextColor(150);
    doc.text(`${model.title} · ${i}/${pages}`, 32, doc.internal.pageSize.getHeight() - 16);
  }
  doc.save(`${reportFileBase(model)}.pdf`);
}

async function exportReportXlsx(model) {
  const XLSX = await import("xlsx");
  const workbook = XLSX.utils.book_new();
  const used = new Set();
  model.sections.forEach((section, i) => {
    const aoa = [[model.title], [model.subtitle], [], section.head, ...section.rows];
    const sheet = XLSX.utils.aoa_to_sheet(aoa);
    sheet["!cols"] = section.head.map((h, c) => ({
      wch: Math.min(40, Math.max(10, String(h).length + 2, ...section.rows.map((r) => String(r[c] ?? "").length + 2))),
    }));
    // Sheet names: max 31 chars, no []:*?/\ and unique.
    let name = section.title.replace(/[[\]:*?/\\]/g, " ").slice(0, 28).trim() || `Sheet${i + 1}`;
    while (used.has(name)) name = `${name.slice(0, 26)}_${i}`;
    used.add(name);
    XLSX.utils.book_append_sheet(workbook, sheet, name);
  });
  XLSX.writeFile(workbook, `${reportFileBase(model)}.xlsx`);
}

async function exportReportDocx(model) {
  const { Document, Packer, Table, TableRow, TableCell, Paragraph, TextRun, HeadingLevel, WidthType, ShadingType } = await import("docx");

  const cell = (text, header = false, width = 100) =>
    new TableCell({
      width: { size: width, type: WidthType.PERCENTAGE },
      shading: header ? { type: ShadingType.CLEAR, color: "auto", fill: "18181B" } : undefined,
      children: [new Paragraph({ children: [new TextRun({ text: String(text ?? ""), bold: header, color: header ? "FFFFFF" : undefined, size: 18 })] })],
    });

  const children = [
    new Paragraph({ text: model.title, heading: HeadingLevel.HEADING_1 }),
    new Paragraph({ children: [new TextRun({ text: model.subtitle, color: "777777", size: 18 })] }),
  ];
  model.sections.forEach((section) => {
    const w = 100 / section.head.length;
    children.push(new Paragraph({ text: "" }), new Paragraph({ text: section.title, heading: HeadingLevel.HEADING_2 }));
    if (section.rows.length === 0) {
      children.push(new Paragraph({ text: section.empty || "—" }));
      return;
    }
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({ tableHeader: true, children: section.head.map((h) => cell(h, true, w)) }),
          ...section.rows.map((row) => new TableRow({ children: row.map((v) => cell(v, false, w)) })),
        ],
      })
    );
  });

  const doc = new Document({ sections: [{ properties: { page: { size: { orientation: "landscape" } } }, children }] });
  downloadBlob(await Packer.toBlob(doc), `${reportFileBase(model)}.docx`);
}

// RFC 4180 quoting, plus a leading ' on values that start with = + - @ so a spreadsheet
// never runs them as formulas. A UTF-8 BOM makes Excel read ə/ş/ğ correctly.
function csvValue(value) {
  let text = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(text) && !/^-?\d+([.,]\d+)?%?$/.test(text)) text = `'${text}`;
  return /[",\n\r;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function exportReportCsv(model) {
  const lines = [[model.title], [model.subtitle], []];
  model.sections.forEach((section) => {
    lines.push([section.title], section.head, ...section.rows, []);
  });
  const csv = lines.map((row) => row.map(csvValue).join(",")).join("\r\n");
  downloadBlob(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }), `${reportFileBase(model)}.csv`);
}

export const REPORT_FORMATS = [
  { id: "pdf", label: "PDF", icon: "fa-file-pdf", color: "text-red-500", run: exportReportPdf },
  { id: "xlsx", label: "Excel", icon: "fa-file-excel", color: "text-emerald-600", run: exportReportXlsx },
  { id: "docx", label: "Word", icon: "fa-file-word", color: "text-sky-600", run: exportReportDocx },
  { id: "csv", label: "CSV", icon: "fa-file-csv", color: "text-zinc-500", run: exportReportCsv },
];
