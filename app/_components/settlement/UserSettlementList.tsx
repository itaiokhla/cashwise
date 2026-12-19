"use client";
import React from "react";
import { FiChevronDown, FiChevronRight, FiDownload, FiPaperclip } from "react-icons/fi";
import { SOURCE_LABEL, type EntryColumnKey, type SettlementEntry, type UserSettlement } from "@app/_lib/settlementShared";
import EntriesView from "./EntriesView";
import { inr } from "./settlementClient";

interface Props {
  users: UserSettlement[];
  expanded: Set<string>;
  entries: Record<string, SettlementEntry[] | undefined>;
  loadingEntries: Set<string>;
  columns: EntryColumnKey[];
  onToggle: (userId: string) => void;
  onExportUser: (user: UserSettlement) => void;
  onOpenAttachments: (urls: string[]) => void;
}

const SOURCE_STYLE: Record<string, string> = {
  office: "bg-orange-100 text-orange-700",
  travel: "bg-sky-100 text-sky-700",
  toPay: "bg-yellow-100 text-yellow-800",
};

function Types({ u }: { u: UserSettlement }) {
  if (!u.sources.length) return <span className="text-xs text-gray-400">—</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {u.sources.map((s) => (
        <span key={s} className={`px-2 py-0.5 rounded-full text-xs font-medium ${SOURCE_STYLE[s]}`}>{SOURCE_LABEL[s]}</span>
      ))}
    </div>
  );
}

const signed = (n: number) => (n < 0 ? "text-red-600" : "text-green-600");

export default function UserSettlementList(p: Props) {
  const { users, expanded, entries, loadingEntries, columns, onToggle, onExportUser, onOpenAttachments } = p;

  if (!users.length) {
    return <div className="bg-white rounded-lg shadow-sm py-12 text-center text-gray-500">No records found</div>;
  }

  const detail = (u: UserSettlement) => (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-gray-800">
          {u.name} · {u.entryCount} {u.entryCount === 1 ? "entry" : "entries"}
        </span>
        <button
          type="button"
          onClick={() => onExportUser(u)}
          className="inline-flex items-center gap-1 text-xs font-medium text-white bg-purple-600 hover:bg-purple-700 rounded-md px-3 py-1.5"
        >
          <FiDownload /> Download / Email
        </button>
      </div>
      <EntriesView
        entries={entries[u.userId]}
        loading={loadingEntries.has(u.userId)}
        columns={columns}
        onOpenAttachments={onOpenAttachments}
      />
    </div>
  );

  return (
    <>
      {/* Desktop table */}
      <div className="hidden md:block bg-white rounded-lg shadow-sm overflow-x-auto" data-testid="users-table">
        <table className="min-w-full divide-y divide-gray-200 text-sm">
          <thead className="bg-gradient-to-r from-purple-600 to-purple-500 text-white">
            <tr>
              {["", "User", "Current Balance", "Expense Type", "Total Credit", "Total Debit", "Office", "Travel", "ToPay", "Total Expense", "Balance", "Attachments"].map((h, i) => (
                <th key={i} className={`px-3 py-3 text-xs font-semibold uppercase tracking-wide whitespace-nowrap ${i >= 4 && i <= 10 ? "text-right" : "text-left"}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {users.map((u) => {
              const open = expanded.has(u.userId);
              return (
                <React.Fragment key={u.userId}>
                  <tr
                    className={`cursor-pointer hover:bg-purple-50/50 ${open ? "bg-purple-50/60" : ""}`}
                    onClick={() => onToggle(u.userId)}
                    data-user-row={u.userId}
                  >
                    <td className="pl-3 py-3 w-8 text-purple-600 text-lg">{open ? <FiChevronDown /> : <FiChevronRight />}</td>
                    <td className="px-3 py-3 font-medium text-gray-900 whitespace-nowrap">{u.name}</td>
                    <td className={`px-3 py-3 font-semibold whitespace-nowrap ${signed(u.currentBalance)}`}>{inr(u.currentBalance)}</td>
                    <td className="px-3 py-3"><Types u={u} /></td>
                    <td className="px-3 py-3 text-right text-green-600 whitespace-nowrap">{inr(u.credit)}</td>
                    <td className="px-3 py-3 text-right text-red-600 whitespace-nowrap">{inr(u.debit)}</td>
                    <td className="px-3 py-3 text-right whitespace-nowrap">{inr(u.office)}</td>
                    <td className="px-3 py-3 text-right whitespace-nowrap">{inr(u.travel)}</td>
                    <td className="px-3 py-3 text-right whitespace-nowrap">{inr(u.toPay)}</td>
                    <td className="px-3 py-3 text-right font-medium whitespace-nowrap">{inr(u.totalExpense)}</td>
                    <td className={`px-3 py-3 text-right font-bold whitespace-nowrap ${signed(u.balance)}`}>{inr(u.balance)}</td>
                    <td className="px-3 py-3 whitespace-nowrap text-gray-600">
                      <span className="inline-flex items-center gap-1"><FiPaperclip className="text-gray-400" />{u.attachmentCount}</span>
                    </td>
                  </tr>
                  {open && (
                    <tr>
                      <td colSpan={12} className="bg-gray-50 px-4 py-3">{detail(u)}</td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile cards */}
      <div className="md:hidden flex flex-col gap-3" data-testid="users-cards">
        {users.map((u) => {
          const open = expanded.has(u.userId);
          const stat = (label: string, value: number, cls = "text-gray-900") => (
            <div className="flex flex-col">
              <span className="text-[11px] text-gray-500">{label}</span>
              <span className={`text-sm font-semibold ${cls}`}>{inr(value)}</span>
            </div>
          );
          return (
            <div key={u.userId} className="bg-white rounded-lg shadow-sm overflow-hidden" data-user-card={u.userId}>
              <button type="button" className="w-full text-left p-3" onClick={() => onToggle(u.userId)}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-gray-900">{u.name}</div>
                    <div className="mt-1"><Types u={u} /></div>
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] text-gray-500">Balance</div>
                    <div className={`text-lg font-bold ${signed(u.balance)}`}>{inr(u.balance)}</div>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 mt-3">
                  {stat("Current Balance", u.currentBalance, signed(u.currentBalance))}
                  {stat("Credit", u.credit, "text-green-600")}
                  {stat("Debit", u.debit, "text-red-600")}
                  {stat("Office", u.office)}
                  {stat("Travel", u.travel)}
                  {stat("ToPay", u.toPay)}
                </div>
                <div className="flex items-center justify-between mt-3 text-xs text-gray-500">
                  <span>Total Expense <b className="text-gray-800">{inr(u.totalExpense)}</b></span>
                  <span className="inline-flex items-center gap-1"><FiPaperclip />{u.attachmentCount}</span>
                  <span className="inline-flex items-center gap-1 text-purple-600 font-medium">
                    {open ? "Hide" : "Details"} {open ? <FiChevronDown /> : <FiChevronRight />}
                  </span>
                </div>
              </button>
              {open && <div className="border-t border-gray-100 bg-gray-50 p-3">{detail(u)}</div>}
            </div>
          );
        })}
      </div>
    </>
  );
}
