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

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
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
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const days = buildAllDays(members, scheduleData?.byEmployee, dayNames);
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });

  days.forEach(({ label, rows }, i) => {
    if (i > 0) doc.addPage();
    doc.setFontSize(11);
    doc.text(`${scheduleData?.weekLabel || ""} — ${label}`, 24, 24);
    autoTable(doc, { startY: 36, head: [rows[0]], body: rows.slice(1), styles: { fontSize: 7, cellPadding: 2 } });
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
