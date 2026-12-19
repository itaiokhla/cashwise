"use client";
import React from "react";
import Spin from "antd/es/spin";
import { FiPaperclip } from "react-icons/fi";
import {
  ENTRY_COLUMNS,
  categoryLabel,
  entryTypeLabel,
  type EntryColumnKey,
  type SettlementEntry,
} from "@app/_lib/settlementShared";
import { fmtDate, inr } from "./settlementClient";

interface Props {
  entries?: SettlementEntry[];
  loading?: boolean;
  columns: EntryColumnKey[];
  onOpenAttachments: (urls: string[]) => void;
}

const TYPE_STYLE: Record<string, string> = {
  credit: "bg-green-100 text-green-700",
  debit: "bg-red-100 text-red-700",
  expense: "bg-orange-100 text-orange-700",
};

const STATUS_STYLE: Record<string, string> = {
  approved: "text-green-600",
  rejected: "text-red-600",
  pending: "text-amber-600",
};

function Attachments({ e, onOpen }: { e: SettlementEntry; onOpen: (u: string[]) => void }) {
  if (!e.attachmentCount) return <span className="text-gray-400 text-xs whitespace-nowrap">0 · No attachment</span>;
  return (
    <button
      type="button"
      onClick={() => onOpen(e.attachments)}
      className="inline-flex items-center gap-1 text-xs font-medium text-purple-700 bg-purple-50 hover:bg-purple-100 rounded-full px-2 py-1 whitespace-nowrap"
    >
      <FiPaperclip /> {e.attachmentCount} {e.attachmentCount === 1 ? "file" : "files"}
    </button>
  );
}

const amountClass = (e: SettlementEntry) => (e.kind === "credit" ? "text-green-600" : "text-red-600");

function Cell({ e, k, onOpen }: { e: SettlementEntry; k: EntryColumnKey; onOpen: (u: string[]) => void }) {
  switch (k) {
    case "date": return <span className="whitespace-nowrap">{fmtDate(e.date)}</span>;
    case "user": return <span>{e.userName}</span>;
    case "type":
      return <span className={`px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${TYPE_STYLE[e.kind]}`}>{entryTypeLabel(e)}</span>;
    case "category": return <span>{e.kind === "expense" ? categoryLabel(e.category) : "—"}</span>;
    case "site": return <span>{e.siteName || "—"}</span>;
    case "party": return <span>{e.party || "—"}</span>;
    case "amount": return <span className={`font-semibold whitespace-nowrap ${amountClass(e)}`}>{inr(e.amount)}</span>;
    case "status":
      return <span className={`capitalize ${STATUS_STYLE[e.status] || "text-gray-400"}`}>{e.status || "—"}</span>;
    case "remarks": return <span className="break-words">{e.remarks || "—"}</span>;
    case "description": return <span className="break-words">{e.description || "—"}</span>;
    case "attachments": return <Attachments e={e} onOpen={onOpen} />;
  }
}

export default function EntriesView({ entries, loading, columns, onOpenAttachments }: Props) {
  // The user column is redundant inside a user's own section.
  const cols = ENTRY_COLUMNS.filter((c) => columns.includes(c.key) && c.key !== "user");

  if (loading && !entries) {
    return <div className="py-6 flex justify-center"><Spin /></div>;
  }
  if (!entries?.length) {
    return <div className="py-6 text-center text-sm text-gray-500">No entries</div>;
  }

  return (
    <div data-testid="entries-view">
      {/* Desktop */}
      <div className="hidden md:block overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead className="bg-purple-50 text-purple-900">
            <tr>
              {cols.map((c) => (
                <th key={c.key} className={`px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide ${c.key === "amount" ? "text-right" : ""}`}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {entries.map((e) => (
              <tr key={e.kind + e.id} className="hover:bg-gray-50 align-top">
                {cols.map((c) => (
                  <td
                    key={c.key}
                    className={`px-3 py-2 text-gray-700 ${c.key === "amount" ? "text-right" : ""} ${
                      c.key === "remarks" || c.key === "description" ? "min-w-[160px] max-w-[280px]" : ""
                    }`}
                  >
                    <Cell e={e} k={c.key} onOpen={onOpenAttachments} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile */}
      <div className="md:hidden flex flex-col gap-2">
        {entries.map((e) => (
          <div key={e.kind + e.id} className="bg-white border border-gray-200 rounded-lg p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex flex-col gap-1">
                {columns.includes("type") && <Cell e={e} k="type" onOpen={onOpenAttachments} />}
                {columns.includes("date") && <span className="text-xs text-gray-500">{fmtDate(e.date)}</span>}
              </div>
              {columns.includes("amount") && <span className={`text-base font-bold ${amountClass(e)}`}>{inr(e.amount)}</span>}
            </div>
            <dl className="mt-2 grid grid-cols-[96px_1fr] gap-x-2 gap-y-1 text-xs">
              {cols
                .filter((c) => !["type", "date", "amount", "attachments"].includes(c.key))
                .map((c) => (
                  <React.Fragment key={c.key}>
                    <dt className="text-gray-500">{c.label}</dt>
                    <dd className="text-gray-800"><Cell e={e} k={c.key} onOpen={onOpenAttachments} /></dd>
                  </React.Fragment>
                ))}
            </dl>
            {columns.includes("attachments") && (
              <div className="mt-2"><Attachments e={e} onOpen={onOpenAttachments} /></div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
