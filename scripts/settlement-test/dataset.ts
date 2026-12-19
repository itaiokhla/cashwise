/**
 * Deterministic dummy data for the Settlement Report tests.
 * The same definitions drive the seeder (seed.ts) and the independent
 * expected-value oracle in verify.ts.
 */
import { DateTime } from "luxon";

export const ZONE = "Asia/Kolkata";
export const PASSWORD = "Test@1234";

export interface TUser { key: string; name: string; email: string; phone: number; role: "admin" | "manager" | "employee" | "toPay"; type: string }
export interface TTxn { user: string; kind: "credit" | "debit"; day: string; amount: number; party: string; partyPhone: number; reason: string; remarks: string; attachments: string[] }
export interface TExpense { user: string; source: "office" | "travel" | "toPay"; category: string; day: string; amount: number; site: string; remarks: string; description: string; status: "pending" | "approved" | "rejected"; attachments: string[] }

const IMG = (s: string) => `https://picsum.photos/seed/${s}/640/420.jpg`;
const PDF = "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf";

/** Simple deterministic PRNG (mulberry32). */
function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildDataset(now: DateTime = DateTime.now().setZone(ZONE)) {
  const d = (offset: number) => now.minus({ days: offset }).toISODate()!;
  const users: TUser[] = [
    { key: "admin", name: "Settle Admin", email: "settle.admin@test.local", phone: 9000000001, role: "admin", type: "office" },
    { key: "amit", name: "Amit Kumar", email: "amit@test.local", phone: 9000000002, role: "employee", type: "office" },
    { key: "bhavna", name: "Bhavna Singh", email: "bhavna@test.local", phone: 9000000003, role: "employee", type: "travel" },
    { key: "chetan", name: "Chetan Rao", email: "chetan@test.local", phone: 9000000004, role: "employee", type: "office" },
    { key: "deepak", name: "Deepak Verma", email: "deepak@test.local", phone: 9000000005, role: "toPay", type: "toPay" },
  ];

  // ── Hand-written, easy to add up ──
  const txns: TTxn[] = [
    // Amit
    { user: "amit", kind: "credit", day: d(0), amount: 5000, party: "Settle Admin", partyPhone: 9000000001, reason: "Site advance", remarks: "Advance for Noida site", attachments: [IMG("amit-c1")] },
    { user: "amit", kind: "credit", day: d(1), amount: 2500.5, party: "Settle Admin", partyPhone: 9000000001, reason: "Fuel", remarks: "Fuel top-up", attachments: [] },
    { user: "amit", kind: "credit", day: d(60), amount: 10000, party: "Settle Admin", partyPhone: 9000000001, reason: "Old advance", remarks: "Previous quarter", attachments: [] },
    { user: "amit", kind: "debit", day: d(0), amount: 1200, party: "Bhavna Singh", partyPhone: 9000000003, reason: "Transfer to Bhavna", remarks: "Shared cab", attachments: [PDF] },
    // Bhavna
    { user: "bhavna", kind: "credit", day: d(0), amount: 1200, party: "Amit Kumar", partyPhone: 9000000002, reason: "Transfer from Amit", remarks: "Shared cab", attachments: [PDF] },
    { user: "bhavna", kind: "credit", day: d(3), amount: 8000, party: "Settle Admin", partyPhone: 9000000001, reason: "Travel advance", remarks: "Jaipur trip", attachments: [IMG("bh-c1"), IMG("bh-c2")] },
    { user: "bhavna", kind: "debit", day: d(2), amount: 750.25, party: "Settle Admin", partyPhone: 9000000001, reason: "Returned cash", remarks: "Unused cash returned", attachments: [] },
    // Chetan
    { user: "chetan", kind: "credit", day: d(1), amount: 3000, party: "Settle Admin", partyPhone: 9000000001, reason: "Advance", remarks: "Weekly advance", attachments: [] },
    { user: "chetan", kind: "credit", day: d(40), amount: 4000, party: "Settle Admin", partyPhone: 9000000001, reason: "Advance", remarks: "Last month advance", attachments: [] },
    // Deepak
    { user: "deepak", kind: "credit", day: d(0), amount: 6000, party: "Settle Admin", partyPhone: 9000000001, reason: "ToPay float", remarks: "Labour payments", attachments: [IMG("dp-c1")] },
  ];

  const expenses: TExpense[] = [
    // Amit
    { user: "amit", source: "office", category: "conveyance", day: d(0), amount: 350, site: "Noida Sector 62", remarks: "Auto to site", description: "Office to site", status: "approved", attachments: [IMG("a-e1"), IMG("a-e1b"), PDF] },
    { user: "amit", source: "office", category: "porter", day: d(0), amount: 800, site: "Noida Sector 62", remarks: "Material shifting", description: "Porter for cement bags", status: "pending", attachments: [] },
    { user: "amit", source: "travel", category: "hotel", day: d(1), amount: 2200.75, site: "Jaipur Plant", remarks: "1 night stay", description: "Hotel Ganga, 1 room", status: "approved", attachments: [IMG("a-e3")] },
    { user: "amit", source: "office", category: "food", day: d(60), amount: 999, site: "Old Site", remarks: "Team lunch", description: "Outside period", status: "approved", attachments: [] },
    // Bhavna
    { user: "bhavna", source: "travel", category: "conveyance", day: d(2), amount: 1450, site: "Jaipur Plant", remarks: "Cab airport", description: "Airport to plant", status: "approved", attachments: [IMG("b-e1")] },
    { user: "bhavna", source: "travel", category: "food", day: d(2), amount: 640.5, site: "Jaipur Plant", remarks: "Dinner", description: "Dinner with vendor", status: "rejected", attachments: [] },
    { user: "bhavna", source: "office", category: "purchase", day: d(5), amount: 3100, site: "Gurgaon Office", remarks: "Stationery", description: "Printer cartridges", status: "pending", attachments: [PDF, IMG("b-e3")] },
    // Chetan
    { user: "chetan", source: "office", category: "tea", day: d(1), amount: 120, site: "Okhla Warehouse", remarks: "Tea for labour", description: "Morning tea", status: "approved", attachments: [] },
    { user: "chetan", source: "office", category: "labour", day: d(40), amount: 2500, site: "Okhla Warehouse", remarks: "Unloading", description: "Last month labour", status: "approved", attachments: [IMG("c-e2")] },
    // Deepak
    { user: "deepak", source: "toPay", category: "labour", day: d(0), amount: 4200, site: "Faridabad Site", remarks: "6 labourers", description: "Shuttering work", status: "pending", attachments: [IMG("d-e1")] },
    { user: "deepak", source: "toPay", category: "contractor", day: d(1), amount: 1500, site: "Faridabad Site", remarks: "Plumbing", description: "Contractor part payment", status: "approved", attachments: [] },
  ];

  // ── Volume: 60 generated users with mixed records over the last 45 days ──
  const r = rng(20261219);
  const cats = ["conveyance", "purchase", "food", "tea", "hotel", "labour", "courier", "loading", "porter", "cartage", "rider", "dailyWages", "transport", "maintenance", "other"];
  const sites = ["Noida Sector 62", "Okhla Warehouse", "Gurgaon Office", "Jaipur Plant", "Faridabad Site"];
  const statuses: TExpense["status"][] = ["pending", "approved", "rejected"];
  for (let i = 1; i <= 60; i++) {
    const key = `bulk${i}`;
    users.push({ key, name: `Test User ${String(i).padStart(2, "0")}`, email: `bulk${i}@test.local`, phone: 9100000000 + i, role: "employee", type: "office" });
    const nTx = 2 + Math.floor(r() * 3);
    for (let t = 0; t < nTx; t++) {
      const kind = r() < 0.75 ? "credit" : "debit";
      txns.push({
        user: key, kind, day: d(Math.floor(r() * 45)), amount: Math.round(500 + r() * 9500),
        party: "Settle Admin", partyPhone: 9000000001, reason: kind === "credit" ? "Advance" : "Returned cash",
        remarks: `Bulk ${kind} ${t + 1}`, attachments: r() < 0.3 ? [IMG(`${key}-t${t}`)] : [],
      });
    }
    const nEx = 6 + Math.floor(r() * 6);
    for (let e = 0; e < nEx; e++) {
      const src = r() < 0.5 ? "office" : r() < 0.8 ? "travel" : "toPay";
      const nAtt = Math.floor(r() * 4);
      expenses.push({
        user: key, source: src as TExpense["source"], category: cats[Math.floor(r() * cats.length)], day: d(Math.floor(r() * 45)),
        amount: Math.round((50 + r() * 4950) * 100) / 100, site: sites[Math.floor(r() * sites.length)],
        remarks: `Bulk remark ${e + 1}`, description: `Bulk description ${e + 1}`, status: statuses[Math.floor(r() * 3)],
        attachments: Array.from({ length: nAtt }, (_, k) => (k === 2 ? PDF : IMG(`${key}-e${e}-${k}`))),
      });
    }
  }

  return { users, txns, expenses };
}
