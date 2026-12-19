"use client";
import React, { useEffect, useState } from "react";
import Button from "antd/es/button";
import Input from "antd/es/input";
import Modal from "antd/es/modal";
import Radio from "antd/es/radio";
import { toast } from "react-toastify";
import type { EntryColumnKey, SettlementFilters } from "@app/_lib/settlementShared";

export interface ExportRequest {
  title: string;
  filters: SettlementFilters;
  page: number;
  limit: number;
  /** When false only "all" is offered (per-user export, or a single page). */
  allowPageScope: boolean;
  pageUsers: number;
  pageEntries?: number;
  totalUsers: number;
  totalEntries: number;
}

interface Props {
  request: ExportRequest | null;
  columns: EntryColumnKey[];
  defaultEmail: string;
  onClose: () => void;
}

export default function ExportModal({ request, columns, defaultEmail, onClose }: Props) {
  const [format, setFormat] = useState<"pdf" | "excel">("pdf");
  const [scope, setScope] = useState<"page" | "all">("all");
  const [action, setAction] = useState<"download" | "email">("download");
  const [email, setEmail] = useState(defaultEmail);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (request) {
      setScope(request.allowPageScope ? "page" : "all");
      setEmail(defaultEmail);
    }
  }, [request, defaultEmail]);

  if (!request) return null;
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  const submit = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/settlement/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          filters: request.filters,
          scope,
          page: request.page,
          limit: request.limit,
          format,
          columns,
          action,
          email: email.trim(),
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.message || "Something went wrong");
      }
      if (action === "email") {
        const data = await res.json();
        toast.success(data?.message || "Report sent");
      } else {
        const blob = await res.blob();
        const cd = res.headers.get("Content-Disposition") || "";
        const name = /filename="([^"]+)"/.exec(cd)?.[1] || `Settlement_Report.${format === "pdf" ? "pdf" : "xlsx"}`;
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        toast.success("Download started");
      }
      onClose();
    } catch (e: any) {
      toast.error(e?.message || "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  const Option = ({ value, title, sub }: { value: string; title: string; sub: string }) => (
    <Radio value={value} className="!flex !items-start !m-0 border border-gray-200 rounded-lg p-3 w-full">
      <span className="block font-medium text-gray-800">{title}</span>
      <span className="block text-xs text-gray-500">{sub}</span>
    </Radio>
  );

  return (
    <Modal
      open
      onCancel={onClose}
      title={request.title}
      centered
      footer={
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button
            type="primary"
            className="!bg-purple-600"
            loading={busy}
            disabled={action === "email" && !emailValid}
            onClick={submit}
          >
            {action === "email" ? "Send Email" : "Download"}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4 py-2" data-testid="export-modal">
        <div>
          <div className="text-sm font-semibold text-gray-800 mb-2">Format</div>
          <Radio.Group value={format} onChange={(e) => setFormat(e.target.value)} optionType="button" buttonStyle="solid">
            <Radio.Button value="pdf">PDF</Radio.Button>
            <Radio.Button value="excel">Excel</Radio.Button>
          </Radio.Group>
        </div>

        <div>
          <div className="text-sm font-semibold text-gray-800 mb-2">Data</div>
          <Radio.Group value={scope} onChange={(e) => setScope(e.target.value)} className="w-full">
            <div className="flex flex-col gap-2">
              {request.allowPageScope && (
                <Option
                  value="page"
                  title="Only this page"
                  sub={`${request.pageUsers} ${request.pageUsers === 1 ? "user" : "users"}${
                    request.pageEntries !== undefined ? ` · ${request.pageEntries} entries` : ""
                  }`}
                />
              )}
              <Option
                value="all"
                title="All filtered data"
                sub={`${request.totalUsers} ${request.totalUsers === 1 ? "user" : "users"} · ${request.totalEntries} entries`}
              />
            </div>
          </Radio.Group>
        </div>

        <div>
          <div className="text-sm font-semibold text-gray-800 mb-2">Action</div>
          <Radio.Group value={action} onChange={(e) => setAction(e.target.value)} optionType="button" buttonStyle="solid">
            <Radio.Button value="download">Download</Radio.Button>
            <Radio.Button value="email">Email</Radio.Button>
          </Radio.Group>
          {action === "email" && (
            <Input
              className="mt-3"
              type="email"
              placeholder="Email address"
              value={email}
              status={email && !emailValid ? "error" : undefined}
              onChange={(e) => setEmail(e.target.value)}
            />
          )}
        </div>
      </div>
    </Modal>
  );
}
