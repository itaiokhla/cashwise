import dayjs, { Dayjs } from "dayjs";
import type { SettlementFilters } from "@app/_lib/settlementShared";

export type QuickRange = "today" | "yesterday" | "thisWeek" | "lastWeek" | "thisMonth" | "lastMonth" | "custom";

export const QUICK_RANGES: { key: Exclude<QuickRange, "custom">; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "thisWeek", label: "This Week" },
  { key: "lastWeek", label: "Last Week" },
  { key: "thisMonth", label: "This Month" },
  { key: "lastMonth", label: "Last Month" },
];

const F = "YYYY-MM-DD";

/** Weeks run Monday → Sunday. */
function weekStart(d: Dayjs) {
  const offset = (d.day() + 6) % 7;
  return d.subtract(offset, "day").startOf("day");
}

export function quickRange(key: Exclude<QuickRange, "custom">, now: Dayjs = dayjs()): { fromDate: string; toDate: string } {
  switch (key) {
    case "today": return { fromDate: now.format(F), toDate: now.format(F) };
    case "yesterday": {
      const y = now.subtract(1, "day");
      return { fromDate: y.format(F), toDate: y.format(F) };
    }
    case "thisWeek": return { fromDate: weekStart(now).format(F), toDate: now.format(F) };
    case "lastWeek": {
      const s = weekStart(now).subtract(7, "day");
      return { fromDate: s.format(F), toDate: s.add(6, "day").format(F) };
    }
    case "thisMonth": return { fromDate: now.startOf("month").format(F), toDate: now.format(F) };
    case "lastMonth": {
      const m = now.subtract(1, "month");
      return { fromDate: m.startOf("month").format(F), toDate: m.endOf("month").format(F) };
    }
  }
}

export function filtersToQuery(f: SettlementFilters, extra: Record<string, string | number | undefined> = {}): string {
  const p = new URLSearchParams();
  if (f.fromDate) p.set("fromDate", f.fromDate);
  if (f.toDate) p.set("toDate", f.toDate);
  if (f.userIds?.length) p.set("users", f.userIds.join(","));
  if (f.kinds?.length) p.set("kinds", f.kinds.join(","));
  if (f.sources?.length) p.set("sources", f.sources.join(","));
  if (f.categories?.length) p.set("categories", f.categories.join(","));
  if (f.statuses?.length) p.set("statuses", f.statuses.join(","));
  if (f.search?.trim()) p.set("search", f.search.trim());
  Object.entries(extra).forEach(([k, v]) => { if (v !== undefined && v !== "") p.set(k, String(v)); });
  return p.toString();
}

export const inr = (n: number) => {
  const v = Number(n || 0);
  const abs = Math.abs(v);
  const digits = Number.isInteger(Math.round(abs * 100) / 100) ? 0 : 2;
  return `${v < 0 ? "-" : ""}₹${abs.toLocaleString("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: 2 })}`;
};

export const fmtDate = (d: string) => (d ? dayjs(d).format("DD MMM YYYY") : "—");

/** "Everything selected" is sent as "no filter" so the server treats it as all. */
export function normalizeFilters(f: SettlementFilters): SettlementFilters {
  const all = (arr: unknown[] | undefined, n: number) => (arr && arr.length >= n ? [] : arr || []);
  return {
    ...f,
    kinds: all(f.kinds, 3) as SettlementFilters["kinds"],
    sources: all(f.sources, 3) as SettlementFilters["sources"],
    statuses: all(f.statuses, 3) as SettlementFilters["statuses"],
    categories: all(f.categories, 16) as string[],
  };
}
