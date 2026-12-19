/**
 * Independent check of the Settlement engine against the dataset definitions.
 *   node scripts/settlement-test/run.js verify
 */
import mongoose from "mongoose";
import { DateTime } from "luxon";
import { buildDataset, ZONE } from "./dataset";
import { runSettlement } from "@app/_lib/settlementEngine";
import { buildSettlementExcel, buildSettlementPdf } from "@app/_lib/settlementExports";
import type { SettlementFilters } from "@app/_lib/settlementShared";

const ds = buildDataset();
const r2 = (n: number) => Math.round(n * 100) / 100;
const now = DateTime.now().setZone(ZONE);
const day = (o: number) => now.minus({ days: o }).toISODate()!;

function oracle(f: SettlementFilters) {
  const narrowed = !!(f.sources?.length || f.categories?.length || f.statuses?.length);
  const kinds = f.kinds?.length ? f.kinds : narrowed ? ["expense"] : ["credit", "debit", "expense"];
  const inRange = (d: string) => (!f.fromDate || d >= f.fromDate) && (!f.toDate || d <= f.toDate);
  const userName = (k: string) => ds.users.find((u) => u.key === k)!.name;
  const userOk = (k: string) => !f.userIds?.length || f.userIds.includes(k);
  const q = (f.search || "").toLowerCase();
  const per: Record<string, any> = {};
  const add = (u: string) => (per[u] ||= { credit: 0, debit: 0, office: 0, travel: 0, toPay: 0, entries: 0, att: 0 });
  for (const t of ds.txns) {
    if (!kinds.includes(t.kind) || !inRange(t.day) || !userOk(t.user)) continue;
    if (q && ![userName(t.user), t.party, t.reason, t.remarks, t.kind].join(" ").toLowerCase().includes(q)) continue;
    const p = add(t.user); p[t.kind] += t.amount; p.entries++; p.att += t.attachments.length;
  }
  if (kinds.includes("expense")) for (const e of ds.expenses) {
    if (!inRange(e.day) || !userOk(e.user)) continue;
    if (f.sources?.length && !f.sources.includes(e.source)) continue;
    if (f.categories?.length && !f.categories.includes(e.category)) continue;
    if (f.statuses?.length && !f.statuses.includes(e.status)) continue;
    if (q && ![userName(e.user), e.site, e.remarks, e.description, e.category, e.source, e.status].join(" ").toLowerCase().includes(q)) continue;
    const p = add(e.user); p[e.source] += e.amount; p.entries++; p.att += e.attachments.length;
  }
  for (const u of f.userIds || []) add(u);
  return per;
}

/** All-time credit − all debits (manual + automatic expense debits). */
function currentBalance(key: string) {
  let c = 0;
  for (const t of ds.txns) if (t.user === key) c += t.kind === "credit" ? t.amount : -t.amount;
  for (const e of ds.expenses) if (e.user === key) c -= e.amount;
  return r2(c);
}

let failures = 0, checks = 0;
const eq = (label: string, a: number, b: number) => {
  checks++;
  if (Math.abs(a - b) > 0.005) { failures++; console.log(`  ✗ ${label}: engine=${a} expected=${b}`); }
};

export async function verify() {
  const idByKey = new Map<string, string>();
  await mongoose.connect(process.env.MONGODB_URI!);
  const users = await mongoose.connection.db!.collection("users").find({}, { projection: { _id: 1, email: 1 } }).toArray();
  for (const u of ds.users) idByKey.set(u.key, String(users.find((x) => x.email === u.email)!._id));
  const keyById = new Map([...idByKey].map(([k, v]) => [v, k]));

  const scenarios: [string, SettlementFilters][] = [
    ["Today", { fromDate: day(0), toDate: day(0) }],
    ["Yesterday", { fromDate: day(1), toDate: day(1) }],
    ["Last 7 days", { fromDate: day(6), toDate: day(0) }],
    ["Last 45 days", { fromDate: day(45), toDate: day(0) }],
    ["All time (90d)", { fromDate: day(90), toDate: day(0) }],
    ["Credit only", { fromDate: day(45), toDate: day(0), kinds: ["credit"] }],
    ["Debit only", { fromDate: day(45), toDate: day(0), kinds: ["debit"] }],
    ["Credit+Debit", { fromDate: day(45), toDate: day(0), kinds: ["credit", "debit"] }],
    ["Expense only", { fromDate: day(45), toDate: day(0), kinds: ["expense"] }],
    ["Office expense", { fromDate: day(45), toDate: day(0), kinds: ["expense"], sources: ["office"] }],
    ["Travel expense", { fromDate: day(45), toDate: day(0), kinds: ["expense"], sources: ["travel"] }],
    ["ToPay expense", { fromDate: day(45), toDate: day(0), kinds: ["expense"], sources: ["toPay"] }],
    ["Fields conveyance+porter+hotel", { fromDate: day(45), toDate: day(0), categories: ["conveyance", "porter", "hotel"] }],
    ["Status approved", { fromDate: day(45), toDate: day(0), statuses: ["approved"] }],
    ["User Amit 90d", { fromDate: day(90), toDate: day(0), userIds: ["amit"] }],
    ["Users Amit+Bhavna 7d", { fromDate: day(6), toDate: day(0), userIds: ["amit", "bhavna"] }],
    ["Search 'jaipur'", { fromDate: day(45), toDate: day(0), search: "jaipur" }],
    ["Search 'bhavna'", { fromDate: day(45), toDate: day(0), search: "bhavna" }],
    ["Search 'cartridges'", { fromDate: day(45), toDate: day(0), search: "cartridges" }],
    ["Credit + hotel field", { fromDate: day(45), toDate: day(0), kinds: ["credit", "expense"], categories: ["hotel"] }],
  ];

  for (const [name, f] of scenarios) {
    const engineFilters = { ...f, userIds: (f.userIds || []).map((k) => idByKey.get(k)!) };
    const res = await runSettlement(engineFilters);
    const exp = oracle(f);
    const before = failures;
    eq(`${name} · user count`, res.users.length, Object.keys(exp).length);
    let sum = { credit: 0, debit: 0, office: 0, travel: 0, toPay: 0, entries: 0, att: 0 };
    for (const u of res.users) {
      const key = keyById.get(u.userId)!;
      const e = exp[key] || { credit: 0, debit: 0, office: 0, travel: 0, toPay: 0, entries: 0, att: 0 };
      for (const k of ["credit", "debit", "office", "travel", "toPay"] as const) { eq(`${name} · ${u.name} ${k}`, u[k], r2(e[k])); sum[k] += e[k]; }
      eq(`${name} · ${u.name} totalExpense`, u.totalExpense, r2(e.office + e.travel + e.toPay));
      eq(`${name} · ${u.name} balance`, u.balance, r2(e.credit - e.debit - e.office - e.travel - e.toPay));
      eq(`${name} · ${u.name} entries`, u.entryCount, e.entries);
      eq(`${name} · ${u.name} attachments`, u.attachmentCount, e.att);
      eq(`${name} · ${u.name} currentBalance`, u.currentBalance, currentBalance(key));
      sum.entries += e.entries; sum.att += e.att;
      // entries returned for the user add up to the user's totals
      const ue = res.entries.filter((x) => x.userId === u.userId);
      eq(`${name} · ${u.name} entry rows`, ue.length, u.entryCount);
      eq(`${name} · ${u.name} credit rows sum`, r2(ue.filter((x) => x.kind === "credit").reduce((s, x) => s + x.amount, 0)), u.credit);
      eq(`${name} · ${u.name} attachment rows`, ue.reduce((s, x) => s + x.attachmentCount, 0), u.attachmentCount);
    }
    const o = res.overview;
    eq(`${name} · overview credit`, o.credit, r2(sum.credit));
    eq(`${name} · overview debit`, o.debit, r2(sum.debit));
    eq(`${name} · overview office`, o.office, r2(sum.office));
    eq(`${name} · overview travel`, o.travel, r2(sum.travel));
    eq(`${name} · overview toPay`, o.toPay, r2(sum.toPay));
    eq(`${name} · overview balance`, o.balance, r2(sum.credit - sum.debit - sum.office - sum.travel - sum.toPay));
    eq(`${name} · overview entries`, o.entryCount, sum.entries);
    eq(`${name} · overview attachments`, o.attachmentCount, sum.att);
    eq(`${name} · overview users`, o.totalUsers, res.users.length);
    console.log(`${failures === before ? "✓" : "✗"} ${name.padEnd(32)} users=${String(o.totalUsers).padStart(3)} entries=${String(o.entryCount).padStart(4)} credit=${o.credit} debit=${o.debit} office=${o.office} travel=${o.travel} toPay=${o.toPay} balance=${o.balance}`);
  }

  // Hand-computed figures for the named users (last 7 days)
  const hand = await runSettlement({ fromDate: day(6), toDate: day(0), userIds: ["amit", "bhavna", "chetan", "deepak"].map((k) => idByKey.get(k)!) });
  const H: Record<string, number[]> = {
    // credit, debit, office, travel, toPay, balance
    "Amit Kumar": [7500.5, 1200, 1150, 2200.75, 0, 2949.75],
    "Bhavna Singh": [9200, 750.25, 3100, 2090.5, 0, 3259.25],
    "Chetan Rao": [3000, 0, 120, 0, 0, 2880],
    "Deepak Verma": [6000, 0, 0, 0, 5700, 300],
  };
  for (const u of hand.users) {
    const h = H[u.name];
    ["credit", "debit", "office", "travel", "toPay", "balance"].forEach((k, i) => eq(`hand · ${u.name} ${k}`, (u as any)[k], h[i]));
  }
  // Current balances by hand: Amit 17500.5 − 1200 − 4349.75 = 11950.75
  eq("hand · Amit current balance", hand.users.find((u) => u.name === "Amit Kumar")!.currentBalance, 11950.75);
  eq("hand · overview balance", hand.overview.balance, 2949.75 + 3259.25 + 2880 + 300);
  console.log(`✓ Hand-computed figures checked for 4 named users`);

  // Export builders produce files with every row
  const all = await runSettlement({ fromDate: day(45), toDate: day(0) });
  const input = { ...all, columns: [] as any, scopeLabel: "All filtered data", filterNote: "" };
  const pdf = buildSettlementPdf(input);
  const xlsx = await buildSettlementExcel(input);
  const ExcelJS: any = (await import("exceljs")) as any;
  const WB = ExcelJS.Workbook || ExcelJS.default.Workbook;
  const wb = new WB();
  await wb.xlsx.load(xlsx as any);
  eq("excel entries rows", wb.getWorksheet("Entries")!.rowCount - 1, all.entries.length);
  eq("excel users rows", wb.getWorksheet("Users")!.rowCount - 2, all.users.length);
  console.log(`✓ Exports: PDF ${(pdf.length / 1024).toFixed(0)} KB, Excel ${(xlsx.length / 1024).toFixed(0)} KB with ${all.entries.length} entries / ${all.users.length} users`);

  await mongoose.disconnect();
  console.log(`\n${checks} checks, ${failures} failures`);
  return failures ? 1 : 0;
}
