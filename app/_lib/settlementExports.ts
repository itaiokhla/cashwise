/**
 * @app/_lib/settlementExports.ts
 *
 * Server-side PDF (jsPDF + autotable) and Excel (ExcelJS) files for the
 * Settlement Report. Input is the exact output of runSettlement(), so the
 * files always carry the same numbers as the page.
 */

import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import ExcelJS from "exceljs";
import { DateTime } from "luxon";
import {
  ENTRY_COLUMNS,
  SOURCE_LABEL,
  categoryLabel,
  entryTypeLabel,
  type EntryColumnKey,
  type SettlementEntry,
  type SettlementOverview,
  type UserSettlement,
} from "@app/_lib/settlementShared";

export interface SettlementExportInput {
  overview: SettlementOverview;
  users: UserSettlement[];
  entries: SettlementEntry[];
  range: { fromDate: string; toDate: string };
  columns: EntryColumnKey[];
  scopeLabel: string;     // "All filtered data" / "Page 1 of 4"
  filterNote: string;     // human readable filter summary
}

type RGB = [number, number, number];
const BRAND: RGB = [126, 34, 206];
const INK: RGB = [31, 41, 55];
const MUTED: RGB = [107, 114, 128];
const GREEN: RGB = [22, 163, 74];
const RED: RGB = [220, 38, 38];

export const rs = (n: number) =>
  "Rs. " + Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const fmtDay = (d: string) => (d ? DateTime.fromISO(d).toFormat("dd LLL yyyy") : "");

export function rangeLabel(range: { fromDate: string; toDate: string }): string {
  if (!range.fromDate && !range.toDate) return "All dates";
  if (range.fromDate === range.toDate) return fmtDay(range.fromDate);
  return `${range.fromDate ? fmtDay(range.fromDate) : "Start"} – ${range.toDate ? fmtDay(range.toDate) : "Today"}`;
}

function cell(e: SettlementEntry, key: EntryColumnKey, pdf: boolean): string | number {
  switch (key) {
    case "date": return fmtDay(e.date);
    case "user": return e.userName;
    case "type": return entryTypeLabel(e);
    case "category": return e.kind === "expense" ? categoryLabel(e.category) : "—";
    case "site": return e.siteName || "—";
    case "party": return e.party || "—";
    case "amount": return pdf ? rs(e.amount) : e.amount;
    case "status": return e.status ? e.status.charAt(0).toUpperCase() + e.status.slice(1) : "—";
    case "remarks": return e.remarks || "—";
    case "description": return e.description || "—";
    case "attachments":
      if (!e.attachmentCount) return "0 (No attachment)";
      return pdf ? `${e.attachmentCount}\n${e.attachments.join("\n")}` : e.attachmentCount;
  }
}

const colLabel = (key: EntryColumnKey) => ENTRY_COLUMNS.find((c) => c.key === key)?.label || key;

function orderedColumns(columns: EntryColumnKey[]): EntryColumnKey[] {
  const set = new Set(columns.length ? columns : ENTRY_COLUMNS.map((c) => c.key));
  return ENTRY_COLUMNS.map((c) => c.key).filter((k) => set.has(k));
}

// ─── PDF ─────────────────────────────────────────────────────────────────────

export function buildSettlementPdf(input: SettlementExportInput): Buffer {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4", compress: true });
  const pageW = doc.internal.pageSize.getWidth();
  const M = 10;
  const W = pageW - M * 2;
  const { overview: o } = input;

  doc.setFillColor(...BRAND);
  doc.rect(0, 0, pageW, 24, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text("Settlement Report", M, 11);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(`${rangeLabel(input.range)}   |   ${input.scopeLabel}`, M, 18);
  doc.text(`Generated ${DateTime.now().setZone("Asia/Kolkata").toFormat("dd LLL yyyy, hh:mm a")}`, pageW - M, 18, { align: "right" });

  let y = 30;
  if (input.filterNote) {
    doc.setTextColor(...MUTED);
    doc.setFontSize(8.5);
    const lines = doc.splitTextToSize(`Filters: ${input.filterNote}`, W);
    doc.text(lines, M, y);
    y += lines.length * 4 + 2;
  }

  // Overview tiles
  const tiles: { label: string; value: string; color?: RGB }[] = [
    { label: "Total Users", value: String(o.totalUsers) },
    { label: "Total Credit", value: rs(o.credit), color: GREEN },
    { label: "Total Debit", value: rs(o.debit), color: RED },
    { label: "Office Expense", value: rs(o.office) },
    { label: "Travel Expense", value: rs(o.travel) },
    { label: "ToPay Expense", value: rs(o.toPay) },
    { label: "Balance", value: rs(o.balance), color: o.balance < 0 ? RED : GREEN },
  ];
  const gap = 2.5;
  const tw = (W - gap * (tiles.length - 1)) / tiles.length;
  tiles.forEach((t, i) => {
    const x = M + i * (tw + gap);
    doc.setDrawColor(229, 231, 235);
    doc.setFillColor(250, 245, 255);
    doc.roundedRect(x, y, tw, 15, 1.5, 1.5, "FD");
    doc.setTextColor(...MUTED);
    doc.setFontSize(7.5);
    doc.text(t.label, x + 2.5, y + 5);
    doc.setTextColor(...(t.color || INK));
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.text(t.value, x + 2.5, y + 11.5, { maxWidth: tw - 4 });
    doc.setFont("helvetica", "normal");
  });
  y += 21;

  // User summary
  autoTable(doc, {
    startY: y,
    margin: { left: M, right: M },
    head: [["User", "Current Balance", "Expense Type", "Credit", "Debit", "Office", "Travel", "ToPay", "Total Expense", "Balance", "Entries", "Attachments"]],
    body: [
      ...input.users.map((u) => [
        u.name,
        rs(u.currentBalance),
        u.sources.length ? u.sources.map((s) => SOURCE_LABEL[s]).join(", ") : "—",
        rs(u.credit), rs(u.debit), rs(u.office), rs(u.travel), rs(u.toPay),
        rs(u.totalExpense), rs(u.balance), String(u.entryCount), String(u.attachmentCount),
      ]),
      [
        "Total", rs(o.currentBalance), "", rs(o.credit), rs(o.debit), rs(o.office), rs(o.travel), rs(o.toPay),
        rs(o.totalExpense), rs(o.balance), String(o.entryCount), String(o.attachmentCount),
      ],
    ],
    styles: { fontSize: 7.5, cellPadding: 1.6, textColor: INK },
    headStyles: { fillColor: BRAND, textColor: 255, fontStyle: "bold" },
    alternateRowStyles: { fillColor: [249, 250, 251] },
    didParseCell: (d) => {
      if (d.section === "body" && d.row.index === input.users.length) {
        d.cell.styles.fontStyle = "bold";
        d.cell.styles.fillColor = [243, 232, 255];
      }
    },
  });

  // Entries
  const cols = orderedColumns(input.columns);
  const startY = ((doc as any).lastAutoTable?.finalY ?? y) + 8;
  doc.setTextColor(...INK);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text(`Entries (${input.entries.length})`, M, startY - 2);
  doc.setFont("helvetica", "normal");

  const colStyles: Record<number, any> = {};
  cols.forEach((k, i) => {
    if (k === "amount") colStyles[i] = { halign: "right", cellWidth: 24 };
    if (k === "date") colStyles[i] = { cellWidth: 20 };
    if (k === "attachments") colStyles[i] = { cellWidth: 62, fontSize: 6, textColor: [37, 99, 235] };
  });

  autoTable(doc, {
    startY: startY,
    margin: { left: M, right: M },
    head: [cols.map(colLabel)],
    body: input.entries.length
      ? input.entries.map((e) => cols.map((k) => String(cell(e, k, true))))
      : [[{ content: "No entries", colSpan: cols.length, styles: { halign: "center" } }]],
    styles: { fontSize: 7.5, cellPadding: 1.5, overflow: "linebreak", textColor: INK },
    headStyles: { fillColor: BRAND, textColor: 255 },
    alternateRowStyles: { fillColor: [249, 250, 251] },
    columnStyles: colStyles,
    didParseCell: (d) => {
      if (d.section === "body" && cols[d.column.index] === "attachments" && !input.entries[d.row.index]?.attachmentCount) {
        d.cell.styles.textColor = MUTED;
      }
    },
    didDrawCell: (d) => {
      // Make attachment URLs clickable in the PDF.
      if (d.section !== "body" || cols[d.column.index] !== "attachments") return;
      const e = input.entries[d.row.index];
      if (!e || !e.attachmentCount) return;
      const lineH = (d.cell.height - d.cell.padding("vertical")) / (e.attachmentCount + 1);
      e.attachments.forEach((url, i) => {
        doc.link(d.cell.x, d.cell.y + d.cell.padding("top") + lineH * (i + 1), d.cell.width, lineH, { url });
      });
    },
  });

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED);
    doc.text(`Page ${i} of ${pages}`, pageW - M, doc.internal.pageSize.getHeight() - 5, { align: "right" });
  }

  return Buffer.from(doc.output("arraybuffer"));
}

// ─── Excel ───────────────────────────────────────────────────────────────────

function styleHeader(row: ExcelJS.Row) {
  row.eachCell((c) => {
    c.font = { bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF7E22CE" } };
    c.alignment = { vertical: "middle", wrapText: true };
  });
  row.height = 20;
}

const MONEY = '"Rs." #,##0.00;[Red]-"Rs." #,##0.00';

export async function buildSettlementExcel(input: SettlementExportInput): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "CashWise";
  const o = input.overview;

  // Summary
  const sum = wb.addWorksheet("Summary");
  sum.columns = [{ width: 24 }, { width: 22 }];
  sum.addRow(["Settlement Report"]).font = { bold: true, size: 14, color: { argb: "FF7E22CE" } };
  sum.addRow(["Period", rangeLabel(input.range)]);
  sum.addRow(["Data", input.scopeLabel]);
  if (input.filterNote) sum.addRow(["Filters", input.filterNote]);
  sum.addRow(["Generated", DateTime.now().setZone("Asia/Kolkata").toFormat("dd LLL yyyy, hh:mm a")]);
  sum.addRow([]);
  styleHeader(sum.addRow(["Overview", "Value"]));
  const money: [string, number][] = [
    ["Total Credit", o.credit], ["Total Debit", o.debit], ["Office Expense", o.office],
    ["Travel Expense", o.travel], ["ToPay Expense", o.toPay], ["Total Expense", o.totalExpense],
    ["Balance (Credit − Debit − Expense)", o.balance], ["Current Balance", o.currentBalance],
  ];
  sum.addRow(["Total Users", o.totalUsers]);
  money.forEach(([k, v]) => { sum.addRow([k, v]).getCell(2).numFmt = MONEY; });
  sum.addRow(["Entries", o.entryCount]);
  sum.addRow(["Attachments", o.attachmentCount]);

  // Users
  const us = wb.addWorksheet("Users");
  us.columns = [
    { header: "User", key: "name", width: 24 },
    { header: "Phone", key: "phone", width: 14 },
    { header: "Current Balance", key: "currentBalance", width: 16 },
    { header: "Expense Type", key: "types", width: 20 },
    { header: "Total Credit", key: "credit", width: 15 },
    { header: "Total Debit", key: "debit", width: 15 },
    { header: "Office Expense", key: "office", width: 15 },
    { header: "Travel Expense", key: "travel", width: 15 },
    { header: "ToPay Expense", key: "toPay", width: 15 },
    { header: "Total Expense", key: "totalExpense", width: 15 },
    { header: "Balance", key: "balance", width: 15 },
    { header: "Entries", key: "entryCount", width: 10 },
    { header: "Attachments", key: "attachmentCount", width: 12 },
  ];
  styleHeader(us.getRow(1));
  input.users.forEach((u) => us.addRow({ ...u, types: u.sources.map((s) => SOURCE_LABEL[s]).join(", ") || "—" }));
  const tot = us.addRow({
    name: "Total", currentBalance: o.currentBalance, credit: o.credit, debit: o.debit, office: o.office,
    travel: o.travel, toPay: o.toPay, totalExpense: o.totalExpense, balance: o.balance,
    entryCount: o.entryCount, attachmentCount: o.attachmentCount,
  });
  tot.font = { bold: true };
  ["currentBalance", "credit", "debit", "office", "travel", "toPay", "totalExpense", "balance"].forEach((k) => {
    us.getColumn(k).numFmt = MONEY;
  });
  us.views = [{ state: "frozen", ySplit: 1 }];

  // Entries
  const cols = orderedColumns(input.columns);
  const showAtt = cols.includes("attachments");
  const maxAtt = showAtt ? input.entries.reduce((m, e) => Math.max(m, e.attachmentCount), 0) : 0;
  const es = wb.addWorksheet("Entries");
  es.columns = [
    ...cols.map((k) => ({
      header: k === "attachments" ? "Attachment Count" : colLabel(k),
      key: k,
      width: k === "remarks" || k === "description" ? 32 : k === "amount" ? 14 : 18,
    })),
    ...Array.from({ length: maxAtt }, (_, i) => ({ header: `Attachment ${i + 1} URL`, key: `att${i}`, width: 40 })),
  ];
  styleHeader(es.getRow(1));
  for (const e of input.entries) {
    const rowData: Record<string, unknown> = {};
    cols.forEach((k) => { rowData[k] = cell(e, k, false); });
    const row = es.addRow(rowData);
    e.attachments.slice(0, maxAtt).forEach((url, i) => {
      const c = row.getCell(`att${i}`);
      c.value = { text: url, hyperlink: url };
      c.font = { color: { argb: "FF2563EB" }, underline: true };
    });
  }
  if (cols.includes("amount")) es.getColumn("amount").numFmt = MONEY;
  es.views = [{ state: "frozen", ySplit: 1 }];

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf as ArrayBuffer);
}
