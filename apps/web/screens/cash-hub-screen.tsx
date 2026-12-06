import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { CashVoucherType, VoucherRecord } from "@domain/types";
import { AppShell } from "../components/app-shell";
import { AppIcon } from "../components/icons";
import { HelpTooltip } from "../components/help-tooltip";
import { PeriodFilter, PeriodFilterValue, filterByPeriod } from "../components/period-filter";
import { API_BASE_URL, fetchApi, postApi } from "../lib/api";
import { supabase } from "../lib/supabase";

const currency = new Intl.NumberFormat("vi-VN", {
  style: "currency",
  currency: "VND",
  maximumFractionDigits: 0
});

interface CashDashboardPayload {
  rawCashBalance: number;
  rawBankBalance: number;
  cashInTotal: number;
  cashOutTotal: number;
  bankInTotal: number;
  bankOutTotal: number;
  cashCapitalIn: number;
  bankCapitalIn: number;
  vouchersByType: Array<{ type: string; count: number }>;
  taxCompliance: {
    totalVatInputInvoices: number;
    vatInputPaidByBank: number;
    vatInputPaidByCashWarning: number;
    vatInputUnpaid: number;
    unpaidPayablesCount: number;
    unpaidPayablesAmount: number;
    unpaidReceivablesCount: number;
    unpaidReceivablesAmount: number;
  };
  unmatchedStatements: number;
  pendingApprovals: number;
}

interface UnpaidInvoiceOption {
  id: string;
  direction: "IN" | "OUT";
  voucherType: string;
  voucherNo: string;
  voucherDate: string;
  dueDate?: string;
  docType: string;
  invoiceSeries?: string;
  taxCode?: string;
  counterpartyName: string;
  description: string;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  requiresNonCashForTax: boolean;
  recommendedVoucherType: CashVoucherType;
}

type CashFormState = {
  voucherType: CashVoucherType;
  voucherNo: string;
  voucherDate: string;
  cashBookCode: string;
  bankAccountCode: string;
  selectedInvoiceNo: string;
  counterpartyName: string;
  taxCode: string;
  amount: string;
  debitAccount: string;
  creditAccount: string;
  content: string;
};

const VOUCHER_META: Record<
  CashVoucherType,
  { label: string; shortLabel: string; channel: "cash" | "bank"; direction: "IN" | "OUT"; debit: string; credit: string; desc: string }
> = {
  BN: {
    label: "Báo nợ Ngân hàng (UNC)",
    shortLabel: "Báo nợ NH (BN)",
    channel: "bank",
    direction: "IN",
    debit: "331",
    credit: "1121",
    desc: "Chuyển khoản thanh toán Hóa đơn VAT đầu vào / NCC (đủ điều kiện khấu trừ Thuế GTGT)."
  },
  PC: {
    label: "Phiếu chi Tiền mặt",
    shortLabel: "Phiếu chi (PC)",
    channel: "cash",
    direction: "IN",
    debit: "331",
    credit: "1111",
    desc: "Chi tiền mặt tại xưởng cho Phiếu cân thu mua cơm dừa (bảng kê 01/TNDN) hoặc chi nội bộ."
  },
  BC: {
    label: "Báo có Ngân hàng (Thu CK)",
    shortLabel: "Báo có NH (BC)",
    channel: "bank",
    direction: "OUT",
    debit: "1121",
    credit: "131",
    desc: "Ghi nhận tiền khách hàng chuyển khoản thanh toán Hóa đơn GTGT đầu ra (dầu thô, dầu lọc)."
  },
  PT: {
    label: "Phiếu thu Tiền mặt",
    shortLabel: "Phiếu thu (PT)",
    channel: "cash",
    direction: "OUT",
    debit: "1111",
    credit: "131",
    desc: "Thu tiền mặt trực tiếp từ khách mua lẻ cám dừa, bã dừa hoặc thu nội bộ tại xưởng."
  }
};

function makeVoucherNo(type: CashVoucherType) {
  const d = new Date();
  const yyyymm = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}`;
  return `${type}-${yyyymm}-${String(Date.now()).slice(-4)}`;
}

function createInitialForm(type: CashVoucherType = "BN"): CashFormState {
  const meta = VOUCHER_META[type];
  return {
    voucherType: type,
    voucherNo: makeVoucherNo(type),
    voucherDate: new Date().toISOString().slice(0, 10),
    cashBookCode: "QUY-XUONG",
    bankAccountCode: "VCB-001",
    selectedInvoiceNo: "",
    counterpartyName: "",
    taxCode: "",
    amount: "",
    debitAccount: meta.debit,
    creditAccount: meta.credit,
    content: ""
  };
}

export default function CashHubScreen() {
  const [period, setPeriod] = useState<PeriodFilterValue>("3M");
  const [dashboard, setDashboard] = useState<CashDashboardPayload | null>(null);
  const [vouchers, setVouchers] = useState<VoucherRecord[]>([]);
  const [unpaidInvoices, setUnpaidInvoices] = useState<UnpaidInvoiceOption[]>([]);
  const [loading, setLoading] = useState(true);

  const [form, setForm] = useState<CashFormState>(() => createInitialForm("BN"));
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [exportingCsv, setExportingCsv] = useState(false);

  // Table filters
  const [filterType, setFilterType] = useState<"ALL" | CashVoucherType>("ALL");
  const [filterSource, setFilterSource] = useState<"ALL" | "PURCHASING" | "SALES" | "STANDALONE">("ALL");
  const [filterTax, setFilterTax] = useState<"ALL" | "COMPLIANT_NON_CASH" | "WARNING_CASH_ON_VAT" | "VALID_SLIP_PAYMENT" | "STANDALONE">("ALL");
  const [filterQuery, setFilterQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 15;

  const loadAll = useCallback(async () => {
    try {
      setLoading(true);
      const [dashRes, vouchersRes, unpaidRes] = await Promise.all([
        fetchApi<CashDashboardPayload>("/cash/dashboard"),
        fetchApi<VoucherRecord[]>("/cash/vouchers"),
        fetchApi<UnpaidInvoiceOption[]>("/cash/unpaid-invoices")
      ]);
      setDashboard(dashRes);
      setVouchers(Array.isArray(vouchersRes) ? vouchersRes : []);
      setUnpaidInvoices(Array.isArray(unpaidRes) ? unpaidRes : []);
    } catch (err) {
      console.error("Failed to load Cash Hub:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const currentMeta = VOUCHER_META[form.voucherType];

  // Unpaid invoices matching current voucher direction (IN for PC/BN, OUT for PT/BC)
  const matchingUnpaidInvoices = useMemo(() => {
    return unpaidInvoices.filter((inv) => inv.direction === currentMeta.direction);
  }, [unpaidInvoices, currentMeta.direction]);

  const selectedInvoice = useMemo(() => {
    if (!form.selectedInvoiceNo) return null;
    return unpaidInvoices.find((inv) => inv.voucherNo === form.selectedInvoiceNo) ?? null;
  }, [unpaidInvoices, form.selectedInvoiceNo]);

  // Tax compliance inline warning when user picks Cash (PC) for a VAT input invoice (HDM)
  const isCashOnVatWarning = Boolean(
    selectedInvoice && selectedInvoice.requiresNonCashForTax && form.voucherType === "PC"
  );

  function handleSwitchType(nextType: CashVoucherType) {
    const meta = VOUCHER_META[nextType];
    const keepInvoice = selectedInvoice && selectedInvoice.direction === meta.direction;
    setForm((prev) => ({
      ...prev,
      voucherType: nextType,
      voucherNo: makeVoucherNo(nextType),
      debitAccount: meta.debit,
      creditAccount: meta.credit,
      ...(keepInvoice
        ? {}
        : {
            selectedInvoiceNo: "",
            counterpartyName: "",
            taxCode: "",
            amount: "",
            content: ""
          })
    }));
    setFeedback(null);
  }

  function handleSelectUnpaidInvoice(voucherNo: string) {
    if (!voucherNo) {
      setForm((prev) => ({ ...prev, selectedInvoiceNo: "" }));
      return;
    }
    const inv = unpaidInvoices.find((i) => i.voucherNo === voucherNo);
    if (!inv) return;

    const actionWord = inv.direction === "IN" ? "Thanh toán" : "Thu tiền";
    const docWord =
      inv.docType === "VAT_INVOICE"
        ? `HĐ GTGT ${inv.voucherNo}${inv.invoiceSeries ? ` (${inv.invoiceSeries})` : ""}`
        : inv.docType === "PURCHASE_SLIP"
          ? `Phiếu cân ${inv.voucherNo}`
          : `HĐ bán ${inv.voucherNo}`;

    setForm((prev) => ({
      ...prev,
      selectedInvoiceNo: inv.voucherNo,
      counterpartyName: inv.counterpartyName,
      taxCode: inv.taxCode || "",
      amount: String(Math.round(inv.remainingAmount)),
      content: `${actionWord} ${docWord} - ${inv.counterpartyName}`
    }));
    setFeedback(null);
  }

  function handleResetForm() {
    setForm(createInitialForm(form.voucherType));
    setFeedback(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const numericAmount = Number(form.amount);
    if (!form.voucherNo.trim() || !form.counterpartyName.trim() || !numericAmount || numericAmount <= 0) {
      setFeedback({ tone: "error", text: "Vui lòng nhập đầy đủ Số chứng từ, Đối tượng và Số tiền hợp lệ (> 0)." });
      return;
    }

    try {
      setIsSaving(true);
      setFeedback(null);
      const payload = {
        voucherType: form.voucherType,
        paymentChannel: currentMeta.channel,
        voucherNo: form.voucherNo.trim(),
        voucherDate: form.voucherDate,
        currency: "VND",
        cashBookCode: currentMeta.channel === "cash" ? form.cashBookCode || "QUY-XUONG" : undefined,
        bankAccountCode: currentMeta.channel === "bank" ? form.bankAccountCode || "VCB-001" : undefined,
        counterpartyName: form.counterpartyName.trim(),
        referenceInvoiceNo: form.selectedInvoiceNo || undefined,
        content: form.content.trim() || `${currentMeta.label} - ${form.counterpartyName.trim()}`,
        amount: numericAmount,
        status: "approved" as const,
        createdBy: "DEMO.TGD",
        lines: [
          {
            debitAccount: form.debitAccount.trim() || currentMeta.debit,
            creditAccount: form.creditAccount.trim() || currentMeta.credit,
            amount: numericAmount,
            description: form.content.trim() || `${currentMeta.label} - ${form.counterpartyName.trim()}`
          }
        ]
      };

      const created = await postApi<VoucherRecord>("/cash/vouchers", payload);
      setFeedback({
        tone: "success",
        text: `Đã lưu ${created.voucherNo} (${currency.format(numericAmount)})${form.selectedInvoiceNo ? ` và đồng bộ công nợ cho ${form.selectedInvoiceNo}` : ""}.`
      });
      setForm(createInitialForm(form.voucherType));
      await loadAll();
    } catch (err: any) {
      setFeedback({ tone: "error", text: err?.message || "Không thể lưu chứng từ thu chi." });
    } finally {
      setIsSaving(false);
    }
  }

  async function handleExportTaxCsv() {
    try {
      setExportingCsv(true);
      const params = new URLSearchParams();
      if (filterType !== "ALL") params.set("type", filterType);
      if (filterSource !== "ALL") params.set("sourceModule", filterSource);
      if (filterTax !== "ALL") params.set("taxCompliance", filterTax);
      if (filterQuery.trim()) params.set("q", filterQuery.trim());

      const { data } = await supabase.auth.getSession();
      const headers: Record<string, string> = {};
      if (data.session?.access_token) {
        headers.Authorization = `Bearer ${data.session.access_token}`;
      }
      const res = await fetch(`${API_BASE_URL}/cash/export-tax-ledger?${params.toString()}`, { headers });
      if (!res.ok) throw new Error("Không xuất được bảng kê thuế.");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `so-thu-chi-thue-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      alert(err?.message || "Lỗi xuất bảng kê thuế.");
    } finally {
      setExportingCsv(false);
    }
  }

  // Filter vouchers by period + filter controls
  const periodVouchers = useMemo(() => filterByPeriod(vouchers, (v) => v.voucherDate, period), [vouchers, period]);

  const filteredVouchers = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    return periodVouchers.filter((item) => {
      if (filterType !== "ALL" && item.voucherType !== filterType) return false;
      if (filterSource !== "ALL" && item.sourceModule !== filterSource) return false;
      if (filterTax !== "ALL" && item.taxComplianceStatus !== filterTax) return false;
      if (q) {
        const hay = [
          item.voucherNo,
          item.referenceInvoiceNo,
          item.invoiceSeries,
          item.taxCode,
          item.counterpartyName,
          item.content,
          item.cashBookCode,
          item.bankAccountCode
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [periodVouchers, filterType, filterSource, filterTax, filterQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredVouchers.length / pageSize));
  const pagedVouchers = filteredVouchers.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const taxComp = dashboard?.taxCompliance;
  const parsedAmount = Number(form.amount) || 0;

  return (
    <AppShell activeModule="cash">
      <div className="workspace">
        {/* Top Breadcrumb + Period Filter */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
          <div className="breadcrumb" style={{ margin: 0 }}>
            <Link className="breadcrumb-link" href="/dashboard">Trang chủ</Link>
            <span>/</span>
            <span>Thu chi, Thanh toán &amp; Đối soát Thuế</span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <Link className="button" href="/modules/cash/reconciliation" style={{ fontSize: 13 }}>
              <AppIcon name="ArrowLeftRight" size={15} />
              Đối chiếu sao kê NH
            </Link>
            <PeriodFilter
              value={period}
              onChange={(val) => {
                setPeriod(val);
                setCurrentPage(1);
              }}
            />
          </div>
        </div>

        {/* 4 Canonical KPI Cards */}
        <div className="kpi-grid" style={{ marginTop: 14 }}>
          <article className="kpi-card">
            <div className="kpi-label" style={{ display: "flex", alignItems: "center" }}>
              Số dư Quỹ tiền mặt
              <HelpTooltip
                align="left"
                text="Tồn quỹ tiền mặt thực tế tại xưởng = Tổng Phiếu thu (PT) + Góp vốn tiền mặt (GOP_VON) − Tổng Phiếu chi (PC)."
              />
            </div>
            <div
              className="kpi-value"
              style={{
                color: (dashboard?.rawCashBalance ?? 0) >= 0 ? "#15936b" : "#dc2626",
                fontVariantNumeric: "tabular-nums"
              }}
            >
              {currency.format(dashboard?.rawCashBalance ?? 0)}
            </div>
            <div className="kpi-delta">
              Thu PT: {currency.format(dashboard?.cashInTotal ?? 0)} • Chi PC: {currency.format(dashboard?.cashOutTotal ?? 0)}
            </div>
          </article>

          <article className="kpi-card">
            <div className="kpi-label" style={{ display: "flex", alignItems: "center" }}>
              Số dư Tiền gửi Ngân hàng
              <HelpTooltip
                text="Số dư tài khoản ngân hàng = Tổng Báo có (BC) + Góp vốn chuyển khoản (BC_VON) − Tổng Báo nợ/UNC (BN)."
              />
            </div>
            <div className="kpi-value" style={{ color: "#0f7bbf", fontVariantNumeric: "tabular-nums" }}>
              {currency.format(dashboard?.rawBankBalance ?? 0)}
            </div>
            <div className="kpi-delta">
              Báo có BC: {currency.format(dashboard?.bankInTotal ?? 0)} • Báo nợ BN: {currency.format(dashboard?.bankOutTotal ?? 0)}
            </div>
          </article>

          <article className="kpi-card">
            <div className="kpi-label" style={{ display: "flex", alignItems: "center" }}>
              Tuân thủ Thuế GTGT Đầu vào (HDM)
              <HelpTooltip
                text="Theo Luật Thuế GTGT, hóa đơn đầu vào có VAT (HDM) cần chứng từ thanh toán không dùng tiền mặt (Báo nợ/UNC ngân hàng) để đủ điều kiện khấu trừ thuế GTGT và tính chi phí được trừ TNDN."
              />
            </div>
            <div
              className="kpi-value"
              style={{
                color: (taxComp?.vatInputPaidByCashWarning ?? 0) > 0 ? "#dc2626" : "#0f766e",
                fontVariantNumeric: "tabular-nums"
              }}
            >
              {taxComp ? `${taxComp.vatInputPaidByBank}/${taxComp.totalVatInputInvoices} HĐ có UNC` : "..."}
            </div>
            <div className="kpi-delta">
              {(taxComp?.vatInputPaidByCashWarning ?? 0) > 0
                ? `${taxComp?.vatInputPaidByCashWarning} HĐ chi tiền mặt (Cảnh báo khấu trừ)`
                : `${taxComp?.vatInputUnpaid ?? 0} HĐ VAT chưa thanh toán ngân hàng`}
            </div>
          </article>

          <article className="kpi-card">
            <div className="kpi-label" style={{ display: "flex", alignItems: "center" }}>
              Hóa đơn chờ thanh toán
              <HelpTooltip
                align="right"
                text="Tổng số Hóa đơn Đầu vào (HDM/PNK) cần chi và Hóa đơn Đầu ra (HDB) cần thu còn số dư công nợ chưa tất toán."
              />
            </div>
            <div className="kpi-value" style={{ color: "#d97706", fontVariantNumeric: "tabular-nums" }}>
              {taxComp ? `${taxComp.unpaidPayablesCount + taxComp.unpaidReceivablesCount} HĐ` : "..."}
            </div>
            <div className="kpi-delta">
              Đầu vào: {taxComp?.unpaidPayablesCount ?? 0} HĐ • Đầu ra: {taxComp?.unpaidReceivablesCount ?? 0} HĐ
            </div>
          </article>
        </div>

        {/* Canonical Inline Entry Form (matching purchasing-screen.tsx) */}
        <section className="panel" style={{ marginTop: 18 }}>
          <div className="subsection" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
            <div>
              <h3 style={{ fontSize: 16, fontWeight: 700, margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
                <AppIcon name="WalletCards" size={18} style={{ color: "var(--brand)" }} />
                {currentMeta.label}
                <HelpTooltip align="left" text={currentMeta.desc} />
              </h3>
            </div>

            {/* 4-mode Voucher Type Switcher */}
            <div style={{ display: "flex", gap: 6, background: "#f1f5f9", padding: 4, borderRadius: 8, flexWrap: "wrap" }}>
              {(["BN", "PC", "BC", "PT"] as CashVoucherType[]).map((type) => {
                const active = form.voucherType === type;
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => handleSwitchType(type)}
                    className={active ? "button primary" : "button"}
                    style={{
                      padding: "6px 12px",
                      fontSize: 13,
                      border: active ? undefined : "1px solid transparent",
                      background: active ? undefined : "transparent"
                    }}
                  >
                    {VOUCHER_META[type].shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          <form onSubmit={handleSubmit}>
            <div className="form-grid">
              {/* Row 1: Voucher No (Read-only auto-numbered) | Date | Sync from Unpaid Invoice (span-6) */}
              <label className="form-field span-3">
                <span style={{ display: "flex", alignItems: "center" }}>
                  Số chứng từ *
                  <HelpTooltip
                    align="left"
                    text="Số chứng từ tự động cấp theo loại phiếu (BN/PC/BC/PT) và không cho sửa tay để tránh sai tiền tố hoặc trùng số."
                  />
                </span>
                <input
                  className="field"
                  required
                  readOnly
                  value={form.voucherNo}
                  style={{ background: "#f8fafc", color: "#475569", fontFamily: "var(--font-mono)", fontWeight: 600, cursor: "not-allowed" }}
                />
              </label>

              <label className="form-field span-3">
                <span>Ngày chứng từ *</span>
                <input
                  className="field"
                  type="date"
                  required
                  value={form.voucherDate}
                  onChange={(e) => setForm((p) => ({ ...p, voucherDate: e.target.value }))}
                />
              </label>

              <label className="form-field span-6">
                <span>
                  Đồng bộ từ Hóa đơn {currentMeta.direction === "IN" ? "Đầu vào / Thu mua" : "Đầu ra"} chưa tất toán ({matchingUnpaidInvoices.length} HĐ)
                </span>
                <select
                  className="field"
                  value={form.selectedInvoiceNo}
                  onChange={(e) => handleSelectUnpaidInvoice(e.target.value)}
                >
                  <option value="">-- Lập phiếu ngoài hóa đơn (Chi lương, nộp thuế, nội bộ...) --</option>
                  {matchingUnpaidInvoices.map((inv) => (
                    <option key={inv.id} value={inv.voucherNo}>
                      [{inv.voucherType}] {inv.voucherNo} — {inv.counterpartyName} — Còn nợ: {currency.format(inv.remainingAmount)}
                      {inv.requiresNonCashForTax ? " (VAT - Bắt buộc UNC)" : ""}
                    </option>
                  ))}
                </select>
              </label>

              {/* Tax Warning Banner if PC selected for VAT Input Invoice */}
              {isCashOnVatWarning && (
                <div
                  className="form-field span-12"
                  style={{
                    gridColumn: "1 / -1",
                    background: "#fef2f2",
                    border: "1px solid #fecaca",
                    borderRadius: 10,
                    padding: "10px 14px",
                    display: "flex",
                    flexDirection: "row",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 12,
                    flexWrap: "wrap"
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#991b1b", fontSize: 13 }}>
                    <AppIcon name="AlertTriangle" size={18} />
                    <span>
                      <strong>Cảnh báo tuân thủ Thuế GTGT:</strong> Hóa đơn <strong>{selectedInvoice?.voucherNo}</strong> là Hóa đơn GTGT đầu vào (HDM). Thanh toán bằng Tiền mặt (PC) có rủi ro không được khấu trừ thuế GTGT đầu vào!
                    </span>
                  </div>
                  <button
                    type="button"
                    className="button primary"
                    style={{ fontSize: 12, padding: "6px 12px", whiteSpace: "nowrap" }}
                    onClick={() => handleSwitchType("BN")}
                  >
                    <AppIcon name="Building2" size={14} />
                    Chuyển sang Báo nợ Ngân hàng (BN)
                  </button>
                </div>
              )}

              {/* Row 2: Counterparty (readOnly when synced from invoice) | Tax Code (readOnly when synced) | Cash Book / Bank Account */}
              <label className="form-field span-6">
                <span style={{ display: "flex", alignItems: "center" }}>
                  Tên Đối tượng (NCC / Thương lái / Khách hàng) *
                  {selectedInvoice && (
                    <HelpTooltip text="Tự động khóa theo Hóa đơn gốc đã chọn để đảm bảo khớp công nợ và hồ sơ Thuế." />
                  )}
                </span>
                <input
                  className="field"
                  required
                  readOnly={Boolean(selectedInvoice)}
                  value={form.counterpartyName}
                  onChange={(e) => setForm((p) => ({ ...p, counterpartyName: e.target.value }))}
                  placeholder="Nhập tên đối tác hoặc chọn từ hóa đơn phía trên"
                  style={selectedInvoice ? { background: "#f8fafc", color: "#334155", cursor: "not-allowed" } : undefined}
                />
              </label>

              <label className="form-field span-3">
                <span>Mã số thuế đối tác</span>
                <input
                  className="field"
                  readOnly={Boolean(selectedInvoice)}
                  value={form.taxCode}
                  onChange={(e) => setForm((p) => ({ ...p, taxCode: e.target.value }))}
                  placeholder="Tự điền khi chọn HĐ VAT"
                  style={selectedInvoice ? { background: "#f8fafc", color: "#475569", fontFamily: "var(--font-mono)", cursor: "not-allowed" } : undefined}
                />
              </label>

              {currentMeta.channel === "cash" ? (
                <label className="form-field span-3">
                  <span>Sổ quỹ tiền mặt *</span>
                  <select
                    className="field"
                    value={form.cashBookCode}
                    onChange={(e) => setForm((p) => ({ ...p, cashBookCode: e.target.value }))}
                  >
                    <option value="QUY-XUONG">QUY-XUONG (Quỹ xưởng)</option>
                    <option value="TM-01">TM-01 (Quỹ văn phòng)</option>
                  </select>
                </label>
              ) : (
                <label className="form-field span-3">
                  <span>Tài khoản ngân hàng *</span>
                  <select
                    className="field"
                    value={form.bankAccountCode}
                    onChange={(e) => setForm((p) => ({ ...p, bankAccountCode: e.target.value }))}
                  >
                    <option value="VCB-001">VCB-001 (Vietcombank Bến Tre)</option>
                    <option value="BIDV-001">BIDV-001 (BIDV Bến Tre)</option>
                  </select>
                </label>
              )}

              {/* Row 3: Debit | Credit (Locked by voucher type & invoice sync) | Amount | Highlight Total Box */}
              {(() => {
                const isDebitLocked = form.voucherType === "PT" || form.voucherType === "BC" || Boolean(selectedInvoice);
                const isCreditLocked = form.voucherType === "PC" || form.voucherType === "BN" || Boolean(selectedInvoice);
                const lockedStyle: React.CSSProperties = {
                  background: "#f8fafc",
                  color: "#475569",
                  fontFamily: "var(--font-mono)",
                  fontWeight: 600,
                  cursor: "not-allowed"
                };
                return (
                  <label className="form-field span-3">
                    <span style={{ display: "flex", alignItems: "center" }}>
                      TK Nợ / TK Có *
                      <HelpTooltip
                        align="left"
                        text="Tài khoản quỹ/ngân hàng (1111/1121) cố định theo loại phiếu. Khi chọn Hóa đơn gốc, cả TK Nợ & TK Có (331/131) đều khóa tự động để chống hạch toán nhầm."
                      />
                    </span>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                      <input
                        className="field"
                        readOnly={isDebitLocked}
                        value={form.debitAccount}
                        onChange={(e) => setForm((p) => ({ ...p, debitAccount: e.target.value }))}
                        placeholder="Nợ"
                        aria-label="TK Nợ"
                        style={isDebitLocked ? lockedStyle : { fontFamily: "var(--font-mono)", fontWeight: 600 }}
                      />
                      <input
                        className="field"
                        readOnly={isCreditLocked}
                        value={form.creditAccount}
                        onChange={(e) => setForm((p) => ({ ...p, creditAccount: e.target.value }))}
                        placeholder="Có"
                        aria-label="TK Có"
                        style={isCreditLocked ? lockedStyle : { fontFamily: "var(--font-mono)", fontWeight: 600 }}
                      />
                    </div>
                  </label>
                );
              })()}

              <label className="form-field span-3">
                <span>Số tiền thanh toán (VNĐ) *</span>
                <input
                  className="field"
                  type="number"
                  min={0}
                  required
                  value={form.amount}
                  onChange={(e) => setForm((p) => ({ ...p, amount: e.target.value }))}
                  style={{ fontWeight: 700, color: "#0f766e", fontVariantNumeric: "tabular-nums" }}
                  placeholder="0"
                />
              </label>

              <div className="form-field span-6">
                <span>TỔNG TIỀN THANH TOÁN (VNĐ) *</span>
                <div
                  style={{
                    background: "#ecfdf5",
                    border: "1px solid #a7f3d0",
                    color: "#065f46",
                    borderRadius: 8,
                    padding: "9px 14px",
                    fontSize: 16,
                    fontWeight: 800,
                    fontVariantNumeric: "tabular-nums"
                  }}
                >
                  {currency.format(parsedAmount)}
                </div>
              </div>

              {/* Row 4: Content / Notes */}
              <label className="form-field span-12">
                <span>Nội dung chi tiết / Diễn giải chứng từ</span>
                <input
                  className="field"
                  value={form.content}
                  onChange={(e) => setForm((p) => ({ ...p, content: e.target.value }))}
                  placeholder="VD: Chuyển khoản UNC thanh toán HĐ GTGT tiền điện xưởng ép tháng 11..."
                />
              </label>
            </div>

            {feedback && (
              <div
                style={{
                  marginTop: 12,
                  padding: "10px 14px",
                  borderRadius: 8,
                  fontSize: 13,
                  background: feedback.tone === "success" ? "#ecfdf5" : "#fef2f2",
                  border: `1px solid ${feedback.tone === "success" ? "#a7f3d0" : "#fecaca"}`,
                  color: feedback.tone === "success" ? "#065f46" : "#991b1b"
                }}
              >
                {feedback.text}
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 16 }}>
              <button type="button" className="button" onClick={handleResetForm}>
                Làm mới form
              </button>
              <button type="submit" className="button primary" disabled={isSaving}>
                <AppIcon name="Save" size={15} />
                {isSaving ? "Đang lưu..." : "Lưu vào hệ thống"}
              </button>
            </div>
          </form>
        </section>

        {/* Unified Ledger & Tax Compliance Table */}
        <section className="panel" style={{ marginTop: 18 }}>
          <div className="subsection" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
            <div>
              <h3 style={{ fontSize: 16, fontWeight: 700, margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
                <AppIcon name="FileSpreadsheet" size={18} style={{ color: "var(--brand)" }} />
                Sổ Thu chi &amp; Đối chiếu Chứng từ Thuế ({filteredVouchers.length} chứng từ)
                <HelpTooltip
                  align="left"
                  text="Đồng bộ tự động 2 chiều từ Hóa đơn Đầu vào (HDM/PNK) và Hóa đơn Đầu ra (HDB). Hỗ trợ lọc theo trạng thái tuân thủ Thuế và xuất Bảng kê Thuế CSV."
                />
              </h3>
            </div>

            <button type="button" className="button" onClick={handleExportTaxCsv} disabled={exportingCsv}>
              <AppIcon name="Download" size={15} />
              {exportingCsv ? "Đang xuất..." : "Xuất Bảng kê Thuế (CSV)"}
            </button>
          </div>

          {/* Filter Toolbar */}
          <div style={{ display: "flex", marginBottom: 14, flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            <input
              className="field"
              placeholder="Tìm số CT, số HĐ gốc, MST, đối tác..."
              value={filterQuery}
              onChange={(e) => {
                setFilterQuery(e.target.value);
                setCurrentPage(1);
              }}
              style={{ flex: "1 1 240px", minWidth: 220 }}
            />
            <select
              className="field"
              style={{ width: "auto", minWidth: 150 }}
              value={filterType}
              onChange={(e) => {
                setFilterType(e.target.value as any);
                setCurrentPage(1);
              }}
            >
              <option value="ALL">Tất cả loại CT</option>
              <option value="BN">BN - Báo nợ NH</option>
              <option value="PC">PC - Phiếu chi TM</option>
              <option value="BC">BC - Báo có NH</option>
              <option value="PT">PT - Phiếu thu TM</option>
            </select>
            <select
              className="field"
              style={{ width: "auto", minWidth: 190 }}
              value={filterSource}
              onChange={(e) => {
                setFilterSource(e.target.value as any);
                setCurrentPage(1);
              }}
            >
              <option value="ALL">Tất cả nguồn</option>
              <option value="PURCHASING">Từ HĐ Đầu vào / Thu mua</option>
              <option value="SALES">Từ HĐ Đầu ra / Bán hàng</option>
              <option value="STANDALONE">Thu chi ngoài hóa đơn</option>
            </select>
            <select
              className="field"
              style={{ width: "auto", minWidth: 210 }}
              value={filterTax}
              onChange={(e) => {
                setFilterTax(e.target.value as any);
                setCurrentPage(1);
              }}
            >
              <option value="ALL">Tất cả trạng thái Thuế</option>
              <option value="COMPLIANT_NON_CASH">Hợp lệ Thuế (UNC Ngân hàng)</option>
              <option value="WARNING_CASH_ON_VAT">Cảnh báo Thuế (Chi TM HĐ VAT)</option>
              <option value="VALID_SLIP_PAYMENT">Hợp lệ (Bảng kê / Bán lẻ)</option>
              <option value="STANDALONE">Nội bộ ngoài HĐ</option>
            </select>
          </div>

          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>CHỨNG TỪ &amp; NGÀY</th>
                  <th>KÊNH / SỔ QUỸ</th>
                  <th>HÓA ĐƠN GỐC &amp; MST</th>
                  <th>ĐỐI TƯỢNG &amp; DIỄN GIẢI</th>
                  <th>ĐỊNH KHOẢN</th>
                  <th style={{ textAlign: "right" }}>SỐ TIỀN (VNĐ)</th>
                  <th>TUÂN THỦ THUẾ</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: "center", padding: 24, color: "var(--muted)" }}>
                      Đang tải dữ liệu sổ thu chi &amp; đối chiếu thuế...
                    </td>
                  </tr>
                ) : pagedVouchers.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: "center", padding: 24, color: "var(--muted)" }}>
                      Không có chứng từ nào khớp bộ lọc hiện tại.
                    </td>
                  </tr>
                ) : (
                  pagedVouchers.map((v) => {
                    const isCashIn = v.voucherType === "PT" || v.voucherType === "BC";
                    const firstLine = v.lines?.[0];
                    const sourceHref =
                      v.sourceModule === "PURCHASING"
                        ? "/modules/purchasing"
                        : v.sourceModule === "SALES"
                          ? "/modules/sales"
                          : null;

                    return (
                      <tr key={v.id}>
                        <td>
                          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            <span
                              style={{
                                display: "inline-block",
                                padding: "2px 7px",
                                borderRadius: 6,
                                fontSize: 11,
                                fontWeight: 700,
                                background: isCashIn ? "#ecfdf5" : "#fef2f2",
                                color: isCashIn ? "#065f46" : "#991b1b"
                              }}
                            >
                              {v.voucherType}
                            </span>
                            <span style={{ fontFamily: "var(--font-mono)", fontWeight: 700, fontSize: 13 }}>{v.voucherNo}</span>
                          </div>
                          <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>{v.voucherDate}</div>
                        </td>

                        <td>
                          <div style={{ fontWeight: 600, fontSize: 13 }}>
                            {v.paymentChannel === "bank" ? "Ngân hàng" : "Tiền mặt"}
                          </div>
                          <div style={{ fontSize: 12, color: "var(--muted)", fontFamily: "var(--font-mono)" }}>
                            {v.bankAccountCode || v.cashBookCode || "-"}
                          </div>
                        </td>

                        <td>
                          {v.referenceInvoiceNo ? (
                            <>
                              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                {sourceHref ? (
                                  <Link
                                    href={sourceHref}
                                    style={{ fontFamily: "var(--font-mono)", fontWeight: 700, color: "#0f766e", textDecoration: "none" }}
                                  >
                                    {v.referenceInvoiceNo}
                                  </Link>
                                ) : (
                                  <span style={{ fontFamily: "var(--font-mono)", fontWeight: 700 }}>{v.referenceInvoiceNo}</span>
                                )}
                                {v.invoiceSeries && (
                                  <span style={{ fontSize: 11, background: "#f1f5f9", padding: "1px 5px", borderRadius: 4, color: "#475569" }}>
                                    {v.invoiceSeries}
                                  </span>
                                )}
                              </div>
                              <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>
                                {v.taxCode ? `MST: ${v.taxCode}` : v.sourceVoucherType === "PNK" ? "Bảng kê 01/TNDN" : "Không có MST"}
                              </div>
                            </>
                          ) : (
                            <span style={{ fontSize: 12, color: "var(--muted)" }}>Ngoài hóa đơn</span>
                          )}
                        </td>

                        <td>
                          <div style={{ fontWeight: 600, fontSize: 13 }}>{v.counterpartyName || "Chưa xác định"}</div>
                          <div style={{ fontSize: 12, color: "var(--muted)", maxWidth: 280, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={v.content}>
                            {v.content}
                          </div>
                        </td>

                        <td style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>
                          {firstLine ? `Nợ ${firstLine.debitAccount} / Có ${firstLine.creditAccount}` : "-"}
                        </td>

                        <td
                          style={{
                            textAlign: "right",
                            fontFamily: "var(--font-mono)",
                            fontWeight: 700,
                            fontVariantNumeric: "tabular-nums",
                            color: isCashIn ? "#065f46" : "#b91c1c"
                          }}
                        >
                          {isCashIn ? "+" : "-"}
                          {currency.format(v.amount)}
                        </td>

                        <td>
                          {v.taxComplianceStatus === "COMPLIANT_NON_CASH" && (
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "3px 8px", borderRadius: 999, fontSize: 11, fontWeight: 700, background: "#ecfdf5", color: "#065f46" }}>
                              <AppIcon name="CheckCircle2" size={13} />
                              Hợp lệ UNC
                            </span>
                          )}
                          {v.taxComplianceStatus === "WARNING_CASH_ON_VAT" && (
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "3px 8px", borderRadius: 999, fontSize: 11, fontWeight: 700, background: "#fef2f2", color: "#991b1b" }}>
                              <AppIcon name="AlertTriangle" size={13} />
                              Cảnh báo: TM/VAT
                            </span>
                          )}
                          {v.taxComplianceStatus === "VALID_SLIP_PAYMENT" && (
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "3px 8px", borderRadius: 999, fontSize: 11, fontWeight: 600, background: "#f0f9ff", color: "#0369a1" }}>
                              Hợp lệ bảng kê
                            </span>
                          )}
                          {v.taxComplianceStatus === "STANDALONE" && (
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "3px 8px", borderRadius: 999, fontSize: 11, fontWeight: 600, background: "#f1f5f9", color: "#475569" }}>
                              Nội bộ
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {filteredVouchers.length > pageSize && (
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 14, fontSize: 13 }}>
              <span style={{ color: "var(--muted)" }}>
                Hiển thị {(currentPage - 1) * pageSize + 1} - {Math.min(currentPage * pageSize, filteredVouchers.length)} / {filteredVouchers.length} chứng từ
              </span>
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  className="button"
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                >
                  Trước
                </button>
                <span style={{ padding: "6px 10px", fontWeight: 700 }}>
                  {currentPage} / {totalPages}
                </span>
                <button
                  type="button"
                  className="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                >
                  Sau
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
