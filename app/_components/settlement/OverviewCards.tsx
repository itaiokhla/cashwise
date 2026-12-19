"use client";
import React from "react";
import type { SettlementOverview } from "@app/_lib/settlementShared";
import { inr } from "./settlementClient";

export type OverviewCardKey = "users" | "credit" | "debit" | "office" | "travel" | "toPay" | "balance";

interface Props {
  overview?: SettlementOverview;
  active: OverviewCardKey | null;
  onSelect: (key: OverviewCardKey) => void;
}

export default function OverviewCards({ overview, active, onSelect }: Props) {
  const o = overview;
  const cards: { key: OverviewCardKey; label: string; value: string; border: string; text: string }[] = [
    { key: "users", label: "Total Users", value: String(o?.totalUsers ?? 0), border: "border-purple-500", text: "text-gray-900" },
    { key: "credit", label: "Total Credit", value: inr(o?.credit ?? 0), border: "border-green-500", text: "text-green-600" },
    { key: "debit", label: "Total Debit", value: inr(o?.debit ?? 0), border: "border-red-500", text: "text-red-600" },
    { key: "office", label: "Office Expense", value: inr(o?.office ?? 0), border: "border-orange-500", text: "text-gray-900" },
    { key: "travel", label: "Travel Expense", value: inr(o?.travel ?? 0), border: "border-sky-500", text: "text-gray-900" },
    { key: "toPay", label: "ToPay Expense", value: inr(o?.toPay ?? 0), border: "border-yellow-500", text: "text-gray-900" },
    {
      key: "balance",
      label: "Balance",
      value: inr(o?.balance ?? 0),
      border: "border-indigo-500",
      text: (o?.balance ?? 0) < 0 ? "text-red-600" : "text-green-600",
    },
  ];

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-3" data-testid="overview-cards">
      {cards.map((c) => {
        const isActive = active === c.key;
        return (
          <button
            key={c.key}
            type="button"
            data-card={c.key}
            onClick={() => onSelect(c.key)}
            className={`text-left bg-white rounded-lg shadow-sm p-3 border-l-4 ${c.border} transition hover:shadow-md ${
              isActive ? "ring-2 ring-purple-500 bg-purple-50" : ""
            } ${c.key === "balance" ? "col-span-2 sm:col-span-1" : ""}`}
          >
            <span className="block text-xs font-medium text-gray-500">{c.label}</span>
            <span className={`block text-lg md:text-xl font-bold mt-1 truncate ${c.text}`}>{c.value}</span>
          </button>
        );
      })}
    </div>
  );
}
