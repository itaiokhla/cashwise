"use client";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import Badge from "antd/es/badge";
import Button from "antd/es/button";
import DatePicker from "antd/es/date-picker";
import Input from "antd/es/input";
import Pagination from "antd/es/pagination";
import Spin from "antd/es/spin";
import ConfigProvider from "antd/es/config-provider";
import dayjs from "dayjs";
import { toast } from "react-toastify";
import { FiDownload, FiFilter, FiSearch, FiX } from "react-icons/fi";
import Sidebar from "@app/_components/Sidebar";
import { useAppSelector } from "@redux/redux.hooks";
import { selectUser } from "@redux/users/userSlice";
import OverviewCards, { type OverviewCardKey } from "@app/_components/settlement/OverviewCards";
import FilterDrawer, { type DrawerState } from "@app/_components/settlement/FilterDrawer";
import UserSettlementList from "@app/_components/settlement/UserSettlementList";
import ExportModal, { type ExportRequest } from "@app/_components/settlement/ExportModal";
import AttachmentViewer from "@app/_components/settlement/AttachmentViewer";
import {
  QUICK_RANGES,
  filtersToQuery,
  fmtDate,
  normalizeFilters,
  quickRange,
  type QuickRange,
} from "@app/_components/settlement/settlementClient";
import {
  CATEGORY_LABEL,
  DEFAULT_ENTRY_COLUMNS,
  KIND_LABEL,
  SOURCE_LABEL,
  type EntryColumnKey,
  type SettlementEntry,
  type SettlementFilters,
  type SettlementOverview,
  type UserSettlement,
} from "@app/_lib/settlementShared";

interface ApiResponse {
  overview: SettlementOverview;
  users: UserSettlement[];
  entries: Record<string, SettlementEntry[]>;
  range: { fromDate: string; toDate: string };
  pagination: { page: number; limit: number; total: number; totalPages: number; totalEntries: number };
  userOptions: { value: string; label: string }[];
  isAdmin: boolean;
}

const PAGE_SIZES = [20, 25, 30, 50];
const initialFilters = (): SettlementFilters => ({
  ...quickRange("thisMonth"),
  userIds: [], kinds: [], sources: [], categories: [], statuses: [],
});

export default function SettlementReportPage() {
  const me: any = useAppSelector(selectUser);

  const [quick, setQuick] = useState<QuickRange>("thisMonth");
  const [filters, setFilters] = useState<SettlementFilters>(initialFilters);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [columns, setColumns] = useState<EntryColumnKey[]>(DEFAULT_ENTRY_COLUMNS);

  const [data, setData] = useState<ApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [entries, setEntries] = useState<Record<string, SettlementEntry[] | undefined>>({});
  const [loadingEntries, setLoadingEntries] = useState<Set<string>>(new Set());

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [exportReq, setExportReq] = useState<ExportRequest | null>(null);
  const [viewer, setViewer] = useState<string[] | null>(null);

  // Debounced search
  useEffect(() => {
    const t = setTimeout(() => { setSearch(searchInput); setPage(1); }, 400);
    return () => clearTimeout(t);
  }, [searchInput]);

  const effective = useMemo(() => normalizeFilters({ ...filters, search }), [filters, search]);
  const filterKey = useMemo(() => filtersToQuery(effective), [effective]);

  // Entries belong to a filter set — drop them when filters change.
  useEffect(() => { setEntries({}); setExpanded(new Set()); }, [filterKey]);

  const load = useCallback(async (signal: AbortSignal) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/settlement?${filtersToQuery(effective, { page, limit })}`, { signal, credentials: "include" });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.message || "Could not load the report");
      setData(json);
      if (json.pagination.page !== page) setPage(json.pagination.page);
      if (json.users.length === 1) {
        const id = json.users[0].userId;
        setEntries((prev) => ({ ...prev, [id]: json.entries[id] || [] }));
        setExpanded(new Set([id]));
      }
    } catch (e: any) {
      if (e?.name !== "AbortError") toast.error(e?.message || "Could not load the report");
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [effective, page, limit]);

  useEffect(() => {
    const ctrl = new AbortController();
    load(ctrl.signal);
    return () => ctrl.abort();
  }, [load]);

  const fetchUserEntries = useCallback(async (userId: string) => {
    setLoadingEntries((s) => new Set(s).add(userId));
    try {
      const q = filtersToQuery({ ...effective, userIds: [userId] }, { expand: userId, limit: 20 });
      const res = await fetch(`/api/settlement?${q}`, { credentials: "include" });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.message);
      setEntries((prev) => ({ ...prev, [userId]: json.entries?.[userId] || [] }));
    } catch (e: any) {
      toast.error(e?.message || "Could not load entries");
    } finally {
      setLoadingEntries((s) => { const n = new Set(s); n.delete(userId); return n; });
    }
  }, [effective]);

  const toggle = (userId: string) => {
    const opening = !expanded.has(userId);
    setExpanded((prev) => {
      const next = new Set(prev);
      if (opening) next.add(userId); else next.delete(userId);
      return next;
    });
    if (opening && !entries[userId]) fetchUserEntries(userId);
  };

  // ── Filters ──
  const applyQuick = (key: Exclude<QuickRange, "custom">) => {
    setQuick(key);
    setFilters((f) => ({ ...f, ...quickRange(key) }));
    setPage(1);
  };

  const resetAll = () => {
    setQuick("thisMonth");
    setFilters(initialFilters());
    setSearchInput("");
    setSearch("");
    setColumns(DEFAULT_ENTRY_COLUMNS);
    setPage(1);
  };

  const activeCard: OverviewCardKey | null = useMemo(() => {
    const k = filters.kinds || [], s = filters.sources || [];
    if (k.length === 1 && k[0] === "credit" && !s.length) return "credit";
    if (k.length === 1 && k[0] === "debit" && !s.length) return "debit";
    if (k.length === 1 && k[0] === "expense" && s.length === 1) return s[0] as OverviewCardKey;
    return null;
  }, [filters.kinds, filters.sources]);

  const onCard = (key: OverviewCardKey) => {
    setPage(1);
    const clear = { kinds: [], sources: [] } as Partial<SettlementFilters>;
    if (key === "users" || key === "balance" || key === activeCard) {
      setFilters((f) => ({ ...f, ...clear, categories: [], statuses: [] }));
      return;
    }
    const map: Record<string, Partial<SettlementFilters>> = {
      credit: { kinds: ["credit"], sources: [] },
      debit: { kinds: ["debit"], sources: [] },
      office: { kinds: ["expense"], sources: ["office"] },
      travel: { kinds: ["expense"], sources: ["travel"] },
      toPay: { kinds: ["expense"], sources: ["toPay"] },
    };
    setFilters((f) => ({ ...f, ...map[key] }));
  };

  // Applied filter tags (date is shown separately)
  const tags: { key: string; label: string; clear: () => void }[] = [];
  const nf = normalizeFilters(filters);
  if (nf.kinds?.length) tags.push({ key: "kinds", label: nf.kinds.map((k) => KIND_LABEL[k]).join(" + "), clear: () => setFilters((f) => ({ ...f, kinds: [] })) });
  if (nf.sources?.length) tags.push({ key: "sources", label: nf.sources.map((s) => SOURCE_LABEL[s]).join(" + "), clear: () => setFilters((f) => ({ ...f, sources: [] })) });
  if (nf.categories?.length) tags.push({ key: "cats", label: nf.categories.map((c) => CATEGORY_LABEL[c]).join(", "), clear: () => setFilters((f) => ({ ...f, categories: [] })) });
  if (nf.statuses?.length) tags.push({ key: "status", label: nf.statuses.map((s) => s[0].toUpperCase() + s.slice(1)).join(", "), clear: () => setFilters((f) => ({ ...f, statuses: [] })) });
  if (filters.userIds?.length) {
    const names = filters.userIds.map((id) => data?.userOptions.find((o) => o.value === id)?.label || "User");
    tags.push({ key: "users", label: names.join(", "), clear: () => setFilters((f) => ({ ...f, userIds: [] })) });
  }
  if (columns.length < DEFAULT_ENTRY_COLUMNS.length) {
    tags.push({ key: "cols", label: `${columns.length} of ${DEFAULT_ENTRY_COLUMNS.length} columns`, clear: () => setColumns(DEFAULT_ENTRY_COLUMNS) });
  }
  const filterCount = tags.length;

  const drawerValue: DrawerState = useMemo(() => ({ filters, quick, columns }), [filters, quick, columns]);

  const users = data?.users || [];
  const pg = data?.pagination;
  const pageEntries = users.reduce((s, u) => s + u.entryCount, 0);

  const openExport = () => {
    if (!pg) return;
    setExportReq({
      title: "Download or Email Report",
      filters: effective,
      page: pg.page,
      limit: pg.limit,
      allowPageScope: pg.totalPages > 1,
      pageUsers: users.length,
      pageEntries,
      totalUsers: pg.total,
      totalEntries: pg.totalEntries,
    });
  };

  const exportUser = (u: UserSettlement) => {
    setExportReq({
      title: `${u.name} — Download or Email`,
      filters: { ...effective, userIds: [u.userId] },
      page: 1,
      limit: 25,
      allowPageScope: false,
      pageUsers: 1,
      totalUsers: 1,
      totalEntries: u.entryCount,
    });
  };

  const rangeText = filters.fromDate === filters.toDate
    ? fmtDate(filters.fromDate || "")
    : `${fmtDate(filters.fromDate || "")} – ${fmtDate(filters.toDate || "")}`;

  return (
    <ConfigProvider theme={{ token: { colorPrimary: "#7e22ce", borderRadius: 8 } }}>
    <section className="flex flex-col bg-gray-50 min-h-screen -mt-12 md:-mt-0">
      <div className="flex flex-col md:flex-row flex-grow">
        <Sidebar />
        <div className="flex-1 min-w-0 p-3 md:p-4 mt-12 md:mt-0 flex flex-col gap-4">
          {/* Header */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <h1 className="text-xl md:text-2xl font-bold text-gray-900">Settlement Report</h1>
                <p className="text-sm text-gray-500" data-testid="range-text">{rangeText}</p>
              </div>
              <div className="flex items-center gap-2">
                <Badge count={filterCount} color="#7e22ce" size="small">
                  <Button icon={<FiFilter />} onClick={() => setDrawerOpen(true)} data-testid="open-filters">
                    Filters
                  </Button>
                </Badge>
                <Button
                  type="primary"
                  className="!bg-purple-600"
                  icon={<FiDownload />}
                  disabled={!pg}
                  onClick={openExport}
                  data-testid="open-export"
                >
                  <span className="hidden sm:inline">Download / Email</span>
                  <span className="sm:hidden">Export</span>
                </Button>
              </div>
            </div>

            <div className="flex flex-col lg:flex-row gap-2 lg:items-center">
              <Input
                allowClear
                prefix={<FiSearch className="text-gray-400" />}
                placeholder="Search user, site, remarks, description"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="lg:max-w-sm"
                data-testid="search"
              />
              <div className="flex gap-2 overflow-x-auto -mx-1 px-1 hide-scrollbar">
                {QUICK_RANGES.map((q) => (
                  <button
                    key={q.key}
                    type="button"
                    onClick={() => applyQuick(q.key)}
                    className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-medium border transition ${
                      quick === q.key ? "bg-purple-600 border-purple-600 text-white" : "bg-white border-gray-300 text-gray-700 hover:border-purple-400"
                    }`}
                  >
                    {q.label}
                  </button>
                ))}
              </div>
              <DatePicker.RangePicker
                format="DD MMM YYYY"
                allowClear={false}
                className="lg:ml-auto"
                value={[filters.fromDate ? dayjs(filters.fromDate) : null, filters.toDate ? dayjs(filters.toDate) : null]}
                disabledDate={(d) => d.isAfter(dayjs(), "day")}
                onChange={(r) => {
                  if (!r?.[0] || !r?.[1]) return;
                  setQuick("custom");
                  setFilters((f) => ({ ...f, fromDate: r[0]!.format("YYYY-MM-DD"), toDate: r[1]!.format("YYYY-MM-DD") }));
                  setPage(1);
                }}
              />
            </div>

            {tags.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {tags.map((t) => (
                  <span key={t.key} className="inline-flex items-center gap-1 bg-purple-100 text-purple-800 text-xs font-medium rounded-full pl-3 pr-1 py-1 max-w-full">
                    <span className="truncate">{t.label}</span>
                    <button type="button" onClick={() => { t.clear(); setPage(1); }} className="p-0.5 rounded-full hover:bg-purple-200" aria-label="Remove">
                      <FiX />
                    </button>
                  </span>
                ))}
                <button type="button" onClick={resetAll} className="text-xs font-medium text-gray-600 hover:text-purple-700 underline">
                  Clear all
                </button>
              </div>
            )}
          </div>

          <OverviewCards overview={data?.overview} active={activeCard} onSelect={onCard} />

          <Spin spinning={loading && !!data}>
            {loading && !data ? (
              <div className="bg-white rounded-lg shadow-sm py-16 flex justify-center"><Spin /></div>
            ) : (
              <UserSettlementList
                users={users}
                expanded={expanded}
                entries={entries}
                loadingEntries={loadingEntries}
                columns={columns}
                onToggle={toggle}
                onExportUser={exportUser}
                onOpenAttachments={setViewer}
              />
            )}
          </Spin>

          {pg && pg.total > 0 && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pb-4" data-testid="pagination">
              <span className="text-sm text-gray-600">
                {(pg.page - 1) * pg.limit + 1}–{Math.min(pg.page * pg.limit, pg.total)} of {pg.total} users
              </span>
              <Pagination
                current={pg.page}
                pageSize={pg.limit}
                total={pg.total}
                showSizeChanger
                pageSizeOptions={PAGE_SIZES}
                size="small"
                onChange={(p, s) => {
                  if (s !== limit) { setLimit(s); setPage(1); } else setPage(p);
                }}
              />
            </div>
          )}
        </div>
      </div>

      <FilterDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        value={drawerValue}
        isAdmin={!!data?.isAdmin}
        userOptions={data?.userOptions || []}
        onReset={resetAll}
        onApply={(v) => {
          setFilters(v.filters);
          setQuick(v.quick);
          setColumns(v.columns);
          setPage(1);
        }}
      />

      <ExportModal request={exportReq} columns={columns} defaultEmail={me?.email || ""} onClose={() => setExportReq(null)} />
      {viewer && <AttachmentViewer urls={viewer} onClose={() => setViewer(null)} />}
    </section>
    </ConfigProvider>
  );
}
