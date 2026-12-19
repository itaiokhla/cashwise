/**
 * @app/_lib/settlementEngine.ts
 *
 * Single source of truth for the Settlement Report. The page, the JSON API,
 * the PDF / Excel exports and the e-mailed files all read their numbers from
 * runSettlement(), so they always agree.
 *
 * Rules (same as the Account Dashboard):
 *  - Credit  = money received (users.credit[].transactionDetails[]).
 *  - Debit   = manual debits only. Every expense also books an automatic debit
 *              whose reason contains "expense"; those are skipped here because
 *              the expense itself is counted under Office / Travel / ToPay.
 *  - Balance = Credit − Debit − Office − Travel − ToPay (for the period).
 *  - Current Balance = all-time credit − all-time debit (every debit), inside
 *              the admin visibility window, like `balance` on /admin/account.
 *  - Days are calendar days in Asia/Kolkata.
 */

import mongoose from "mongoose";
import { DateTime } from "luxon";
import DB from "@app/_database/db";
import Users from "@app/_model/user.model";
import OfficeExpense from "@app/_model/office.modal";
import TravelExpense from "@app/_model/travel.modal";
import ToPayExpense from "@app/_model/toPay.modal";
import DataWithDate from "@app/_model/datawithdate.modal";
import {
  SETTLEMENT_CATEGORIES,
  SETTLEMENT_SOURCES,
  categoryLabel,
  round2,
  type SettlementEntry,
  type SettlementFilters,
  type SettlementOverview,
  type SettlementSource,
  type UserSettlement,
} from "@app/_lib/settlementShared";

const ZONE = "Asia/Kolkata";

export interface SettlementResult {
  overview: SettlementOverview;
  users: UserSettlement[];
  entries: SettlementEntry[];
  range: { fromDate: string; toDate: string };
}

// ─── Date helpers ────────────────────────────────────────────────────────────

function istDay(value: unknown): string {
  if (value === null || value === undefined || value === "") return "";
  if (value instanceof Date) {
    return isNaN(value.getTime()) ? "" : DateTime.fromJSDate(value).setZone(ZONE).toISODate() || "";
  }
  const s = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const iso = DateTime.fromISO(s, { setZone: true });
  if (iso.isValid) {
    // "YYYY-MM-DDT…" strings written by the app carry the intended day first.
    if (/^\d{4}-\d{2}-\d{2}T00:00:00(\.000)?Z$/.test(s)) return s.slice(0, 10);
    return iso.setZone(ZONE).toISODate() || "";
  }
  const d = new Date(s);
  return isNaN(d.getTime()) ? "" : DateTime.fromJSDate(d).setZone(ZONE).toISODate() || "";
}

function validDay(s?: string): string {
  return s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "";
}

/** Admin-configured visibility window (Settings → data with date). */
async function adminWindow(): Promise<{ from: string; to: string }> {
  const doc: any = await DataWithDate.findOne({}).sort({ createdAt: -1 }).lean();
  return {
    from: doc?.fromDate ? istDay(new Date(doc.fromDate)) : "",
    to: doc?.toDate ? istDay(new Date(doc.toDate)) : "",
  };
}

function inWindow(day: string, from: string, to: string): boolean {
  if (!day) return !from && !to;
  if (from && day < from) return false;
  if (to && day > to) return false;
  return true;
}

function collectAttachments(item: Record<string, unknown>): string[] {
  const urls: string[] = [];
  for (const key of ["locationFiles", "paymentFiles", "invoiceFiles", "imageUrl"]) {
    const arr = item[key];
    if (Array.isArray(arr)) arr.forEach((u) => { if (typeof u === "string" && u.trim()) urls.push(u.trim()); });
  }
  return urls;
}

function idOf(v: any): string {
  if (!v) return "";
  if (typeof v === "object" && v._id) return String(v._id);
  return String(v);
}

const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));

// ─── Engine ──────────────────────────────────────────────────────────────────

export async function runSettlement(input: SettlementFilters): Promise<SettlementResult> {
  await DB();

  const win = await adminWindow();
  let fromDate = validDay(input.fromDate);
  let toDate = validDay(input.toDate);
  if (win.from && (!fromDate || win.from > fromDate)) fromDate = win.from;
  if (win.to && (!toDate || win.to < toDate)) toDate = win.to;

  const userIds = (input.userIds || []).filter(Boolean);
  const kinds = input.kinds && input.kinds.length ? input.kinds : ["credit", "debit", "expense"];
  const sources: SettlementSource[] = input.sources && input.sources.length ? input.sources : [...SETTLEMENT_SOURCES];
  const categories: string[] = input.categories && input.categories.length
    ? input.categories.filter((c) => (SETTLEMENT_CATEGORIES as readonly string[]).includes(c))
    : [...SETTLEMENT_CATEGORIES];
  const statuses = input.statuses && input.statuses.length ? input.statuses : null;
  const search = (input.search || "").trim().toLowerCase();

  // Expense-only filters narrow the expense rows; when someone narrows to an
  // expense field / source / status, credit & debit rows are not relevant.
  const expenseNarrowed =
    (input.sources?.length ?? 0) > 0 || (input.categories?.length ?? 0) > 0 || (input.statuses?.length ?? 0) > 0;
  const wantCredit = kinds.includes("credit") && !(expenseNarrowed && !(input.kinds?.length));
  const wantDebit = kinds.includes("debit") && !(expenseNarrowed && !(input.kinds?.length));
  const wantExpense = kinds.includes("expense");

  // ── Users ──
  const userQuery: Record<string, unknown> = {};
  if (userIds.length) {
    const objIds = userIds.filter((id) => mongoose.Types.ObjectId.isValid(id)).map((id) => new mongoose.Types.ObjectId(id));
    userQuery._id = { $in: objIds };
  }
  const users = (await Users.find(userQuery, {
    _id: 1, name: 1, phone: 1, role: 1, email: 1, credit: 1, debit: 1,
  }).lean()) as unknown as any[];

  const rollups = new Map<string, UserSettlement>();
  const userById = new Map<string, any>();
  for (const u of users) {
    const id = String(u._id);
    userById.set(id, u);

    // Current balance: all-time credit − all-time debit, inside the admin window.
    let current = 0;
    for (const [list, sign] of [[u.credit, 1], [u.debit, -1]] as const) {
      for (const entry of (list as any[]) || []) {
        for (const t of entry?.transactionDetails || []) {
          if (win.from || win.to) {
            if (!inWindow(istDay(t?.createdAt ? new Date(t.createdAt) : ""), win.from, win.to)) continue;
          }
          current += sign * (Number(t?.money) || 0);
        }
      }
    }

    rollups.set(id, {
      userId: id,
      name: str(u.name) || "Unknown",
      phone: str(u.phone),
      role: str(u.role),
      email: str(u.email),
      currentBalance: round2(current),
      credit: 0, debit: 0, office: 0, travel: 0, toPay: 0, totalExpense: 0, balance: 0,
      creditCount: 0, debitCount: 0, expenseCount: 0, entryCount: 0, attachmentCount: 0,
      sources: [],
    });
  }

  const entries: SettlementEntry[] = [];

  const matchesSearch = (userName: string, parts: unknown[]) => {
    if (!search) return true;
    return [userName, ...parts].map(str).join(" ").toLowerCase().includes(search);
  };

  // ── Credit / Debit ──
  for (const u of users) {
    const id = String(u._id);
    const userName = str(u.name) || "Unknown";
    for (const kind of ["credit", "debit"] as const) {
      if (kind === "credit" && !wantCredit) continue;
      if (kind === "debit" && !wantDebit) continue;
      for (const entry of (u[kind] as any[]) || []) {
        for (const t of entry?.transactionDetails || []) {
          const reason = str(t?.reason);
          if (kind === "debit" && reason.toLowerCase().includes("expense")) continue;
          const at = t?.createdAt ? new Date(t.createdAt) : null;
          const day = at ? istDay(at) : "";
          if (!day || !inWindow(day, fromDate, toDate)) continue;
          const party = str(entry?.name);
          if (!matchesSearch(userName, [party, entry?.phone, reason, t?.remarks, kind, categoryLabel(kind)])) continue;
          const attachments = collectAttachments(t);
          entries.push({
            id: str(t?._id) || new mongoose.Types.ObjectId().toString(),
            date: day,
            time: at ? at.toISOString() : "",
            userId: id,
            userName,
            kind,
            source: null,
            category: kind,
            siteName: "",
            party,
            amount: Number(t?.money) || 0,
            remarks: str(t?.remarks),
            description: reason,
            status: "",
            attachments,
            attachmentCount: attachments.length,
          });
        }
      }
    }
  }

  // ── Expenses ──
  if (wantExpense) {
    const models: Record<SettlementSource, any> = { office: OfficeExpense, travel: TravelExpense, toPay: ToPayExpense };
    const projection: Record<string, number> = { createdBy: 1, date: 1, createdAt: 1 };
    categories.forEach((c) => { projection[c] = 1; });

    const and: any[] = [];
    if (userIds.length) {
      const keys: unknown[] = [...userIds];
      userIds.filter((x) => mongoose.Types.ObjectId.isValid(x)).forEach((x) => keys.push(new mongoose.Types.ObjectId(x)));
      and.push({ createdBy: { $in: keys } });
    }
    if (fromDate || toDate) {
      // Wide pre-filter (string or Date `date`, or createdAt); exact IST day check below.
      const lo = fromDate ? DateTime.fromISO(fromDate, { zone: ZONE }).startOf("day").minus({ days: 1 }).toJSDate() : new Date(0);
      const hi = toDate ? DateTime.fromISO(toDate, { zone: ZONE }).endOf("day").plus({ days: 1 }).toJSDate() : new Date(8.64e15);
      const strCond: Record<string, string> = {};
      if (fromDate) strCond.$gte = fromDate;
      if (toDate) strCond.$lte = `${toDate}\uffff`;
      and.push({
        $or: [
          { date: strCond },
          { date: { $gte: lo, $lte: hi } },
          { createdAt: { $gte: lo, $lte: hi } },
        ],
      });
    }
    const query = and.length ? { $and: and } : {};

    const results = await Promise.all(
      sources.map(async (src) => ({ src, docs: (await models[src].find(query, projection).lean()) as any[] }))
    );

    for (const { src, docs } of results) {
      for (const doc of docs) {
        const userId = idOf(doc.createdBy);
        const u = userById.get(userId);
        if (!u) continue; // creator not in the selected users
        const userName = str(u.name) || "Unknown";
        const docDay = istDay(doc.date) || istDay(doc.createdAt ? new Date(doc.createdAt) : "");
        if (!inWindow(docDay, fromDate, toDate)) continue;

        for (const category of categories) {
          const items = doc[category];
          if (!Array.isArray(items)) continue;
          for (const item of items) {
            const status = str(item?.status) || "pending";
            if (statuses && !statuses.includes(status as any)) continue;
            const siteName = str(item?.siteName);
            if (!matchesSearch(userName, [
              siteName, item?.remarks, item?.description, item?.todayWork, item?.serviceProvider,
              item?.hotelName, item?.shopName, item?.restaurantName, item?.customerName, item?.itemName,
              category, categoryLabel(category), src, status,
            ])) continue;
            const attachments = collectAttachments(item);
            const created = item?.createdAt ? new Date(item.createdAt) : doc.createdAt ? new Date(doc.createdAt) : null;
            entries.push({
              id: str(item?._id) || new mongoose.Types.ObjectId().toString(),
              date: docDay,
              time: created && !isNaN(created.getTime()) ? created.toISOString() : "",
              userId,
              userName,
              kind: "expense",
              source: src,
              category,
              siteName,
              party: str(item?.serviceProvider || item?.hotelName || item?.shopName || item?.restaurantName || item?.customerName || ""),
              amount: Number(item?.amount) || 0,
              remarks: str(item?.remarks),
              description: str(item?.description || item?.todayWork),
              status,
              attachments,
              attachmentCount: attachments.length,
            });
          }
        }
      }
    }
  }

  // ── Roll up ──
  for (const e of entries) {
    const r = rollups.get(e.userId);
    if (!r) continue;
    r.entryCount++;
    r.attachmentCount += e.attachmentCount;
    if (e.kind === "credit") { r.credit += e.amount; r.creditCount++; }
    else if (e.kind === "debit") { r.debit += e.amount; r.debitCount++; }
    else if (e.source) {
      r[e.source] += e.amount;
      r.expenseCount++;
      if (!r.sources.includes(e.source)) r.sources.push(e.source);
    }
  }

  const explicitUsers = new Set(userIds);
  const userRows: UserSettlement[] = [];
  for (const r of rollups.values()) {
    if (r.entryCount === 0 && !explicitUsers.has(r.userId)) continue;
    r.credit = round2(r.credit);
    r.debit = round2(r.debit);
    r.office = round2(r.office);
    r.travel = round2(r.travel);
    r.toPay = round2(r.toPay);
    r.totalExpense = round2(r.office + r.travel + r.toPay);
    r.balance = round2(r.credit - r.debit - r.totalExpense);
    r.sources.sort((a, b) => SETTLEMENT_SOURCES.indexOf(a) - SETTLEMENT_SOURCES.indexOf(b));
    userRows.push(r);
  }
  userRows.sort((a, b) => a.name.localeCompare(b.name));

  const keep = new Set(userRows.map((u) => u.userId));
  const finalEntries = entries
    .filter((e) => keep.has(e.userId))
    .sort((a, b) => (a.date === b.date ? b.time.localeCompare(a.time) : b.date.localeCompare(a.date)));

  return {
    overview: summarize(userRows),
    users: userRows,
    entries: finalEntries,
    range: { fromDate, toDate },
  };
}

/** Overview totals are always the sum of the user rows they describe. */
export function summarize(users: UserSettlement[]): SettlementOverview {
  const o: SettlementOverview = {
    totalUsers: users.length,
    credit: 0, debit: 0, office: 0, travel: 0, toPay: 0, totalExpense: 0,
    balance: 0, currentBalance: 0, entryCount: 0, attachmentCount: 0,
  };
  for (const u of users) {
    o.credit += u.credit;
    o.debit += u.debit;
    o.office += u.office;
    o.travel += u.travel;
    o.toPay += u.toPay;
    o.currentBalance += u.currentBalance;
    o.entryCount += u.entryCount;
    o.attachmentCount += u.attachmentCount;
  }
  o.credit = round2(o.credit);
  o.debit = round2(o.debit);
  o.office = round2(o.office);
  o.travel = round2(o.travel);
  o.toPay = round2(o.toPay);
  o.totalExpense = round2(o.office + o.travel + o.toPay);
  o.balance = round2(o.credit - o.debit - o.totalExpense);
  o.currentBalance = round2(o.currentBalance);
  return o;
}

// ─── Request helpers shared by the API routes ────────────────────────────────

export interface SessionUser { _id?: string; id?: string; role?: string; name?: string; email?: string }

export function sessionUser(headerValue: string | null): SessionUser | null {
  if (!headerValue) return null;
  try { return JSON.parse(headerValue); } catch { return null; }
}

export function isAdminRole(role?: string) {
  return role === "admin" || role === "manager";
}

/** Employees / toPay users can only ever see their own account. */
export function scopeFilters(filters: SettlementFilters, me: SessionUser): SettlementFilters {
  if (isAdminRole(me.role)) return filters;
  const self = String(me._id || me.id || "");
  return { ...filters, userIds: [self] };
}

const csv = (v: string | null) => (v ? v.split(",").map((s) => s.trim()).filter(Boolean) : []);

export function filtersFromParams(p: URLSearchParams): SettlementFilters {
  return {
    fromDate: p.get("fromDate") || undefined,
    toDate: p.get("toDate") || undefined,
    userIds: csv(p.get("users")),
    kinds: csv(p.get("kinds")) as any,
    sources: csv(p.get("sources")) as any,
    categories: csv(p.get("categories")),
    statuses: csv(p.get("statuses")) as any,
    search: p.get("search") || undefined,
  };
}
