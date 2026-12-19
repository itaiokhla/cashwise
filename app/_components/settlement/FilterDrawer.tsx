"use client";
import React, { useEffect, useState } from "react";
import Button from "antd/es/button";
import Checkbox from "antd/es/checkbox";
import DatePicker from "antd/es/date-picker";
import Drawer from "antd/es/drawer";
import Select from "antd/es/select";
import dayjs from "dayjs";
import {
  CATEGORY_LABEL,
  ENTRY_COLUMNS,
  KIND_LABEL,
  SETTLEMENT_CATEGORIES,
  SETTLEMENT_KINDS,
  SETTLEMENT_SOURCES,
  SETTLEMENT_STATUSES,
  SOURCE_LABEL,
  type EntryColumnKey,
  type SettlementFilters,
} from "@app/_lib/settlementShared";
import { QUICK_RANGES, quickRange, type QuickRange } from "./settlementClient";

export interface DrawerState {
  filters: SettlementFilters;
  quick: QuickRange;
  columns: EntryColumnKey[];
}

interface Props {
  open: boolean;
  onClose: () => void;
  value: DrawerState;
  onApply: (v: DrawerState) => void;
  onReset: () => void;
  isAdmin: boolean;
  userOptions: { value: string; label: string }[];
}

const Section = ({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) => (
  <div className="py-4 border-b border-gray-100 last:border-0">
    <div className="flex items-center justify-between mb-2">
      <h4 className="text-sm font-semibold text-gray-800">{title}</h4>
      {action}
    </div>
    {children}
  </div>
);

const Chip = ({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) => (
  <button
    type="button"
    onClick={onClick}
    className={`px-3 py-1.5 rounded-full text-xs font-medium border transition ${
      active ? "bg-purple-600 border-purple-600 text-white" : "bg-white border-gray-300 text-gray-700 hover:border-purple-400"
    }`}
  >
    {children}
  </button>
);

export default function FilterDrawer({ open, onClose, value, onApply, onReset, isAdmin, userOptions }: Props) {
  const [draft, setDraft] = useState<DrawerState>(value);
  const [mobile, setMobile] = useState(false);

  useEffect(() => { if (open) setDraft(value); }, [open, value]);
  useEffect(() => {
    const r = () => setMobile(window.innerWidth < 640);
    r();
    window.addEventListener("resize", r);
    return () => window.removeEventListener("resize", r);
  }, []);

  const f = draft.filters;
  const setF = (patch: Partial<SettlementFilters>) => setDraft((d) => ({ ...d, filters: { ...d.filters, ...patch } }));
  const allCats = [...SETTLEMENT_CATEGORIES] as string[];
  const allCols = ENTRY_COLUMNS.map((c) => c.key) as EntryColumnKey[];

  return (
    <Drawer
      title="Filters"
      placement="right"
      open={open}
      onClose={onClose}
      width={mobile ? "100%" : 440}
      destroyOnClose
      footer={
        <div className="flex gap-2 justify-end">
          <Button onClick={() => { onReset(); onClose(); }}>Reset</Button>
          <Button type="primary" className="!bg-purple-600" onClick={() => { onApply(draft); onClose(); }}>
            Apply
          </Button>
        </div>
      }
    >
      <div data-testid="filter-drawer">
        <Section title="Date">
          <div className="flex flex-wrap gap-2 mb-3">
            {QUICK_RANGES.map((q) => (
              <Chip
                key={q.key}
                active={draft.quick === q.key}
                onClick={() => setDraft((d) => ({ ...d, quick: q.key, filters: { ...d.filters, ...quickRange(q.key) } }))}
              >
                {q.label}
              </Chip>
            ))}
          </div>
          <DatePicker.RangePicker
            className="w-full"
            format="DD MMM YYYY"
            allowClear={false}
            value={[f.fromDate ? dayjs(f.fromDate) : null, f.toDate ? dayjs(f.toDate) : null]}
            disabledDate={(d) => d.isAfter(dayjs(), "day")}
            onChange={(r) => {
              if (!r?.[0] || !r?.[1]) return;
              setDraft((d) => ({
                ...d,
                quick: "custom",
                filters: { ...d.filters, fromDate: r[0]!.format("YYYY-MM-DD"), toDate: r[1]!.format("YYYY-MM-DD") },
              }));
            }}
          />
        </Section>

        <Section title="Type">
          <Checkbox.Group
            value={f.kinds || []}
            onChange={(v) => setF({ kinds: v as any })}
            options={SETTLEMENT_KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] }))}
          />
        </Section>

        <Section title="Expense Type">
          <Checkbox.Group
            value={f.sources || []}
            onChange={(v) => setF({ sources: v as any })}
            options={SETTLEMENT_SOURCES.map((s) => ({ value: s, label: SOURCE_LABEL[s] }))}
          />
        </Section>

        <Section
          title="Expense Fields"
          action={
            <Checkbox
              checked={(f.categories?.length ?? 0) === allCats.length}
              indeterminate={!!f.categories?.length && f.categories.length < allCats.length}
              onChange={(e) => setF({ categories: e.target.checked ? allCats : [] })}
            >
              All
            </Checkbox>
          }
        >
          <Checkbox.Group value={f.categories || []} onChange={(v) => setF({ categories: v as string[] })} className="w-full">
            <div className="grid grid-cols-2 gap-y-2 w-full">
              {allCats.map((c) => (
                <Checkbox key={c} value={c}>{CATEGORY_LABEL[c]}</Checkbox>
              ))}
            </div>
          </Checkbox.Group>
        </Section>

        <Section title="Status">
          <Checkbox.Group
            value={f.statuses || []}
            onChange={(v) => setF({ statuses: v as any })}
            options={SETTLEMENT_STATUSES.map((s) => ({ value: s, label: s.charAt(0).toUpperCase() + s.slice(1) }))}
          />
        </Section>

        {isAdmin && (
          <Section title="Users">
            <Select
              mode="multiple"
              allowClear
              className="w-full"
              placeholder="All users"
              value={f.userIds || []}
              onChange={(v) => setF({ userIds: v })}
              options={userOptions}
              optionFilterProp="label"
              maxTagCount="responsive"
            />
          </Section>
        )}

        <Section
          title="Columns"
          action={
            <Checkbox
              checked={draft.columns.length === allCols.length}
              indeterminate={draft.columns.length > 0 && draft.columns.length < allCols.length}
              onChange={(e) => setDraft((d) => ({ ...d, columns: e.target.checked ? allCols : ["date", "type", "amount"] }))}
            >
              All
            </Checkbox>
          }
        >
          <Checkbox.Group
            value={draft.columns}
            onChange={(v) => setDraft((d) => ({ ...d, columns: (v as EntryColumnKey[]).length ? (v as EntryColumnKey[]) : d.columns }))}
            className="w-full"
          >
            <div className="grid grid-cols-2 gap-y-2 w-full">
              {ENTRY_COLUMNS.map((c) => (
                <Checkbox key={c.key} value={c.key}>{c.label}</Checkbox>
              ))}
            </div>
          </Checkbox.Group>
        </Section>
      </div>
    </Drawer>
  );
}
