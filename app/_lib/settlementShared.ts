/**
 * @app/_lib/settlementShared.ts
 *
 * Types, labels and constants shared by the Settlement Report page (client)
 * and its API / export builders (server). No server-only imports here.
 */

export type SettlementKind = "credit" | "debit" | "expense";
export type SettlementSource = "office" | "travel" | "toPay";
export type SettlementStatus = "pending" | "approved" | "rejected";

export const SETTLEMENT_KINDS: SettlementKind[] = ["credit", "debit", "expense"];
export const SETTLEMENT_SOURCES: SettlementSource[] = ["office", "travel", "toPay"];
export const SETTLEMENT_STATUSES: SettlementStatus[] = ["pending", "approved", "rejected"];

export const SETTLEMENT_CATEGORIES = [
  "conveyance", "purchase", "food", "tea", "hotel", "labour", "contractor",
  "courier", "loading", "porter", "cartage", "rider", "dailyWages",
  "transport", "maintenance", "other",
] as const;

export const CATEGORY_LABEL: Record<string, string> = {
  conveyance: "Conveyance",
  purchase: "Purchase",
  food: "Food",
  tea: "Tea",
  hotel: "Hotel",
  labour: "Labour",
  contractor: "Contractor",
  courier: "Courier",
  loading: "Loading",
  porter: "Porter",
  cartage: "Cartage",
  rider: "Rider",
  dailyWages: "Daily Wages",
  transport: "Transport",
  maintenance: "Maintenance",
  other: "Other",
};

export const SOURCE_LABEL: Record<SettlementSource, string> = {
  office: "Office",
  travel: "Travel",
  toPay: "ToPay",
};

export const KIND_LABEL: Record<SettlementKind, string> = {
  credit: "Credit",
  debit: "Debit",
  expense: "Expense",
};

export interface SettlementFilters {
  fromDate?: string; // YYYY-MM-DD (IST)
  toDate?: string;   // YYYY-MM-DD (IST)
  userIds?: string[];
  kinds?: SettlementKind[];
  sources?: SettlementSource[];
  categories?: string[];
  statuses?: SettlementStatus[];
  search?: string;
}

export interface SettlementEntry {
  id: string;
  date: string;          // YYYY-MM-DD
  time: string;          // ISO timestamp of creation
  userId: string;
  userName: string;
  kind: SettlementKind;
  source: SettlementSource | null;
  category: string;      // expense field (conveyance…) or "credit"/"debit"
  siteName: string;
  party: string;         // credit: received from, debit: paid to
  amount: number;
  remarks: string;
  description: string;
  status: string;        // expense status, "" for credit/debit
  attachments: string[];
  attachmentCount: number;
}

export interface UserSettlement {
  userId: string;
  name: string;
  phone: string;
  role: string;
  email: string;
  currentBalance: number;
  credit: number;
  debit: number;
  office: number;
  travel: number;
  toPay: number;
  totalExpense: number;
  balance: number;       // credit − debit − totalExpense (for the period)
  creditCount: number;
  debitCount: number;
  expenseCount: number;
  entryCount: number;
  attachmentCount: number;
  sources: SettlementSource[];
}

export interface SettlementOverview {
  totalUsers: number;
  credit: number;
  debit: number;
  office: number;
  travel: number;
  toPay: number;
  totalExpense: number;
  balance: number;
  currentBalance: number;
  entryCount: number;
  attachmentCount: number;
}

/** Columns of the entry detail table that can be shown / hidden. */
export const ENTRY_COLUMNS = [
  { key: "date", label: "Date" },
  { key: "user", label: "User" },
  { key: "type", label: "Type" },
  { key: "category", label: "Expense Field" },
  { key: "site", label: "Site Name" },
  { key: "party", label: "From / To" },
  { key: "amount", label: "Amount" },
  { key: "status", label: "Status" },
  { key: "remarks", label: "Remarks" },
  { key: "description", label: "Description" },
  { key: "attachments", label: "Attachments" },
] as const;

export type EntryColumnKey = (typeof ENTRY_COLUMNS)[number]["key"];
export const DEFAULT_ENTRY_COLUMNS: EntryColumnKey[] = ENTRY_COLUMNS.map((c) => c.key);

export const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

export function entryTypeLabel(e: Pick<SettlementEntry, "kind" | "source">): string {
  if (e.kind === "expense") return `${e.source ? SOURCE_LABEL[e.source] : ""} Expense`.trim();
  return KIND_LABEL[e.kind];
}

export function categoryLabel(key: string): string {
  if (key === "credit") return "Credit";
  if (key === "debit") return "Debit";
  return CATEGORY_LABEL[key] || key;
}
