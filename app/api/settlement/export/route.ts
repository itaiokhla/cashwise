import { NextRequest, NextResponse } from "next/server";
import { DateTime } from "luxon";
import { runSettlement, scopeFilters, sessionUser, summarize } from "@app/_lib/settlementEngine";
import { buildSettlementExcel, buildSettlementPdf, rangeLabel, rs } from "@app/_lib/settlementExports";
import { sendReportEmail } from "@app/_lib/email";
import {
  CATEGORY_LABEL,
  DEFAULT_ENTRY_COLUMNS,
  ENTRY_COLUMNS,
  KIND_LABEL,
  SOURCE_LABEL,
  type EntryColumnKey,
  type SettlementFilters,
} from "@app/_lib/settlementShared";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface ExportBody {
  filters?: SettlementFilters;
  scope?: "page" | "all";
  page?: number;
  limit?: number;
  format?: "pdf" | "excel";
  columns?: EntryColumnKey[];
  action?: "download" | "email";
  email?: string;
}

function filterNote(f: SettlementFilters, userNames: string[]): string {
  const parts: string[] = [];
  if (f.kinds?.length) parts.push(`Type: ${f.kinds.map((k) => KIND_LABEL[k]).join(", ")}`);
  if (f.sources?.length) parts.push(`Expense: ${f.sources.map((s) => SOURCE_LABEL[s]).join(", ")}`);
  if (f.categories?.length) parts.push(`Fields: ${f.categories.map((c) => CATEGORY_LABEL[c] || c).join(", ")}`);
  if (f.statuses?.length) parts.push(`Status: ${f.statuses.join(", ")}`);
  if (f.userIds?.length && userNames.length) parts.push(`Users: ${userNames.join(", ")}`);
  if (f.search) parts.push(`Search: "${f.search}"`);
  return parts.join("  |  ");
}

export async function POST(req: NextRequest) {
  const me = sessionUser(req.headers.get("user"));
  if (!me) return NextResponse.json({ type: "UNAUTHORIZED", message: "Please log in" }, { status: 401 });

  let body: ExportBody;
  try { body = await req.json(); } catch { body = {}; }

  const format = body.format === "excel" ? "excel" : "pdf";
  const action = body.action === "email" ? "email" : "download";
  const email = (body.email || "").trim();
  if (action === "email" && !EMAIL_RE.test(email)) {
    return NextResponse.json({ type: "BAD_REQUEST", message: "Enter a valid email address" }, { status: 400 });
  }
  const validCols = new Set(ENTRY_COLUMNS.map((c) => c.key));
  const columns = (Array.isArray(body.columns) ? body.columns : DEFAULT_ENTRY_COLUMNS).filter((c) => validCols.has(c));

  try {
    const filters = scopeFilters(body.filters || {}, me);
    const result = await runSettlement(filters);

    let users = result.users;
    let entries = result.entries;
    let scopeLabel = "All filtered data";
    if (body.scope === "page") {
      const limit = [20, 25, 30, 50].includes(Number(body.limit)) ? Number(body.limit) : 25;
      const totalPages = Math.max(1, Math.ceil(result.users.length / limit));
      const page = Math.min(Math.max(1, Number(body.page) || 1), totalPages);
      users = result.users.slice((page - 1) * limit, page * limit);
      const ids = new Set(users.map((u) => u.userId));
      entries = result.entries.filter((e) => ids.has(e.userId));
      scopeLabel = `Page ${page} of ${totalPages}`;
    }
    // Group the entry list by user (same order as the user table), newest first.
    const order = new Map(users.map((u, i) => [u.userId, i]));
    entries = [...entries].sort((a, b) =>
      (order.get(a.userId) ?? 0) - (order.get(b.userId) ?? 0) ||
      b.date.localeCompare(a.date) || b.time.localeCompare(a.time)
    );
    const overview = body.scope === "page" ? summarize(users) : result.overview;
    const names = filters.userIds?.length ? users.map((u) => u.name) : [];

    const input = {
      overview, users, entries, range: result.range, columns,
      scopeLabel, filterNote: filterNote(filters, names),
    };
    const buffer = format === "pdf" ? buildSettlementPdf(input) : await buildSettlementExcel(input);
    const ext = format === "pdf" ? "pdf" : "xlsx";
    const contentType = format === "pdf"
      ? "application/pdf"
      : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    const who = users.length === 1 ? `-${users[0].name.replace(/[^a-z0-9]+/gi, "_")}` : "";
    const filename = `Settlement_Report${who}_${result.range.fromDate || "start"}_to_${result.range.toDate || DateTime.now().toISODate()}.${ext}`;

    if (action === "email") {
      const html = `
        <div style="font-family:Arial,sans-serif;color:#1f2937">
          <h2 style="color:#7e22ce;margin:0 0 8px">Settlement Report</h2>
          <p style="margin:0 0 12px">${rangeLabel(result.range)} · ${scopeLabel}</p>
          <table cellpadding="6" style="border-collapse:collapse;font-size:14px">
            <tr><td>Total Users</td><td><b>${overview.totalUsers}</b></td></tr>
            <tr><td>Total Credit</td><td style="color:#16a34a"><b>${rs(overview.credit)}</b></td></tr>
            <tr><td>Total Debit</td><td style="color:#dc2626"><b>${rs(overview.debit)}</b></td></tr>
            <tr><td>Office Expense</td><td><b>${rs(overview.office)}</b></td></tr>
            <tr><td>Travel Expense</td><td><b>${rs(overview.travel)}</b></td></tr>
            <tr><td>ToPay Expense</td><td><b>${rs(overview.toPay)}</b></td></tr>
            <tr><td>Balance</td><td><b>${rs(overview.balance)}</b></td></tr>
          </table>
          <p style="margin-top:12px">The full report (${entries.length} entries) is attached as ${filename}.</p>
        </div>`;
      await sendReportEmail({
        to: email,
        subject: `Settlement Report – ${rangeLabel(result.range)}`,
        html,
        attachmentBuffer: buffer,
        filename,
        contentType,
      });
      return NextResponse.json({
        type: "SUCCESS",
        message: `Report sent to ${email}`,
        entries: entries.length,
        users: users.length,
      });
    }

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `attachment; filename="${filename}"`,
        "X-Entry-Count": String(entries.length),
        "X-User-Count": String(users.length),
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("[settlement] export failed:", error);
    return NextResponse.json(
      { type: "ERROR", message: action === "email" ? "Could not send the email" : "Could not create the file" },
      { status: 500 }
    );
  }
}
