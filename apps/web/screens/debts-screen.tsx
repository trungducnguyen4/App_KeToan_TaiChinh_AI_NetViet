import Link from "next/link";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { AppShell } from "../components/app-shell";
import { HelpTooltip } from "../components/help-tooltip";
import { AppIcon } from "../components/icons";
import { PeriodFilter, PeriodFilterValue } from "../components/period-filter";
import { fetchApi, postApi } from "../lib/api";

interface DebtInvoiceItem {
  id: string;
  voucherNo: string;
  voucherDate: string;
  dueDate: string;
  docType: string;
  side: "AR" | "AP";
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  overdueDays: number;
  isOverdue: boolean;
  paymentStatus: "PAID" | "PARTIAL" | "UNPAID";
  description: string;
}

interface CounterpartyRow {
  key: string;
  side: "AR" | "AP";
  name: string;
  taxCode?: string;
  invoiceCount: number;
  unpaidInvoiceCount: number;
  totalInvoiced: number;
  totalPaid: number;
  remainingAmount: number;
  overdueAmount: number;
  maxOverdueDays: number;
  invoices: DebtInvoiceItem[];
}

interface AgingBucket {
  key: string;
  label: string;
  arAmount: number;
  arCount: number;
  apAmount: number;
  apCount: number;
}

interface DebtsSummaryResponse {
  period: string;
  kpis: {
    totalReceivable: number;
    overdueReceivable: number;
    unpaidArCount: number;
    totalPayable: number;
    overduePayable: number;
    unpaidApCount: number;
    netDebtPosition: number;
  };
  agingBuckets: AgingBucket[];
  counterparties: CounterpartyRow[];
}

function formatMoney(val: number): string {
  return `${Math.round(val).toLocaleString("vi-VN")} ₫`;
}

export default function DebtsScreen() {
  const [period, setPeriod] = useState<PeriodFilterValue>("3M");
  const [activeTab, setActiveTab] = useState<"AR" | "AP" | "AGING">("AR");
  const [search, setSearch] = useState("");
  const [onlyUnpaid, setOnlyUnpaid] = useState(true);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [data, setData] = useState<DebtsSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [payingInvoiceId, setPayingInvoiceId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadData = useCallback(async (selectedPeriod: PeriodFilterValue) => {
    setLoading(true);
    try {
      const res = await fetchApi<DebtsSummaryResponse>(`/debts/summary?period=${selectedPeriod}`);
      setData(res);
    } catch (err) {
      console.error("Failed to fetch debts summary:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData(period);
  }, [period, loadData]);

  const filteredCounterparties = useMemo(() => {
    if (!data) return [];
    const side = activeTab === "AP" ? "AP" : "AR";
    const q = search.trim().toLowerCase();
    return data.counterparties.filter((cp) => {
      if (cp.side !== side) return false;
      if (onlyUnpaid && cp.remainingAmount <= 0) return false;
      if (!q) return true;
      return (
        cp.name.toLowerCase().includes(q) ||
        (cp.taxCode || "").toLowerCase().includes(q) ||
        cp.invoices.some((inv) => inv.voucherNo.toLowerCase().includes(q))
      );
    });
  }, [data, activeTab, search, onlyUnpaid]);

  async function handleQuickSettle(inv: DebtInvoiceItem, channel: "bank" | "cash") {
    setPayingInvoiceId(inv.id);
    setMessage(null);
    try {
      if (inv.side === "AR") {
        await postApi(`/sales/invoices/${inv.id}/payment`, {
          paymentChannel: channel,
          amount: inv.remainingAmount
        });
        setMessage({
          type: "ok",
          text: `Đã ghi nhận ${channel === "bank" ? "Báo có NH (BC)" : "Phiếu thu (PT)"} tất toán HĐ ${inv.voucherNo} (${formatMoney(inv.remainingAmount)}).`
        });
      } else {
        await postApi(`/purchasing/invoices/${inv.id}/create-payment`, {
          paymentChannel: channel
        });
        setMessage({
          type: "ok",
          text: `Đã lập ${channel === "bank" ? "Báo nợ NH / UNC (BN)" : "Phiếu chi (PC)"} thanh toán chứng từ ${inv.voucherNo} (${formatMoney(inv.remainingAmount)}).`
        });
      }
      await loadData(period);
    } catch (err: any) {
      setMessage({
        type: "err",
        text: err?.message || `Không thể tất toán chứng từ ${inv.voucherNo}.`
      });
    } finally {
      setPayingInvoiceId(null);
    }
  }

  function handleExportCsv() {
    if (!data) return;
    const headers = [
      "Tài khoản",
      "Đối tác",
      "MST",
      "Số chứng từ",
      "Chứng từ còn nợ",
      "Tổng phát sinh (VNĐ)",
      "Đã thanh toán (VNĐ)",
      "Còn nợ (VNĐ)",
      "Nợ quá hạn (VNĐ)",
      "Quá hạn tối đa (Ngày)"
    ];
    const rows = data.counterparties.map((cp) => [
      cp.side === "AR" ? "TK 131 (Phải thu KH)" : "TK 331 (Phải trả NCC/Thương lái)",
      cp.name,
      cp.taxCode || "",
      cp.invoiceCount,
      cp.unpaidInvoiceCount,
      cp.totalInvoiced,
      cp.totalPaid,
      cp.remainingAmount,
      cp.overdueAmount,
      cp.maxOverdueDays
    ]);

    const csv =
      "\uFEFF" +
      [headers, ...rows]
        .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
        .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `So_Cong_No_TK131_TK331_${period}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const kpis = data?.kpis;
  const totalAgingAr = (data?.agingBuckets || []).reduce((s, b) => s + b.arAmount, 0);
  const totalAgingAp = (data?.agingBuckets || []).reduce((s, b) => s + b.apAmount, 0);

  return (
    <AppShell activeModule="receivables">
      <div className="workspace">
      {/* Top Bar: Breadcrumb + PeriodFilter */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "12px",
          flexWrap: "wrap",
          gap: "12px"
        }}
      >
        <div className="breadcrumb" style={{ margin: 0, display: "flex", alignItems: "center", gap: 6 }}>
          <Link href="/dashboard" className="breadcrumb-link">Trang chủ</Link>
          <span>/</span>
          <span>Công nợ Thương lái &amp; KH</span>
          <HelpTooltip text="Theo dõi trực tiếp công nợ phải thu Khách hàng (TK 131 từ Hóa đơn Đầu ra) và công nợ phải trả Thương lái / NCC (TK 331 từ Hóa đơn Đầu vào), tự động khấu trừ khi lập Phiếu thu/chi hoặc Báo có/Báo nợ ngân hàng." />
        </div>
        <PeriodFilter value={period} onChange={setPeriod} />
      </div>

      {/* 4 KPI Cards chuẩn Canonical UI */}
      <div className="kpi-grid">
        <article className="kpi-card">
          <div className="kpi-label">
            Phải thu Khách hàng (TK 131)
            <HelpTooltip text="Tổng số tiền khách mua dầu dừa & cám dừa còn nợ trên các hóa đơn Đầu ra (HDB) chưa tất toán trong kỳ." />
          </div>
          <div className="kpi-value" style={{ color: "#0f7bbf", fontVariantNumeric: "tabular-nums" }}>
            {loading || !kpis ? "..." : formatMoney(kpis.totalReceivable)}
          </div>
          <div style={{ fontSize: "12px", color: "#64748b", marginTop: "4px" }}>
            {kpis ? `${kpis.unpaidArCount} hóa đơn đầu ra chưa thu đủ` : "Đang tổng hợp..."}
          </div>
        </article>

        <article className="kpi-card">
          <div className="kpi-label">
            Nợ phải thu Quá hạn
            <HelpTooltip text="Các khoản phải thu TK 131 đã vượt quá hạn thanh toán (Due Date). Cần ưu tiên gọi thu hồi công nợ." />
          </div>
          <div className="kpi-value" style={{ color: "#dc2626", fontVariantNumeric: "tabular-nums" }}>
            {loading || !kpis ? "..." : formatMoney(kpis.overdueReceivable)}
          </div>
          <div style={{ fontSize: "12px", color: "#64748b", marginTop: "4px" }}>
            {kpis && kpis.totalReceivable > 0
              ? `Chiếm ${((kpis.overdueReceivable / kpis.totalReceivable) * 100).toFixed(1)}% tổng dư nợ TK 131`
              : "Không có nợ quá hạn"}
          </div>
        </article>

        <article className="kpi-card">
          <div className="kpi-label">
            Phải trả Thương lái &amp; NCC (TK 331)
            <HelpTooltip text="Tổng tiền cơm dừa (PNK) và hóa đơn chi phí VAT (HDM) còn phải thanh toán cho thương lái và nhà cung cấp." />
          </div>
          <div className="kpi-value" style={{ color: "#d97706", fontVariantNumeric: "tabular-nums" }}>
            {loading || !kpis ? "..." : formatMoney(kpis.totalPayable)}
          </div>
          <div style={{ fontSize: "12px", color: "#64748b", marginTop: "4px" }}>
            {kpis ? `${kpis.unpaidApCount} chứng từ đầu vào chưa tất toán` : "Đang tổng hợp..."}
          </div>
        </article>

        <article className="kpi-card">
          <div className="kpi-label">
            Vị thế Công nợ Ròng (131 − 331)
            <HelpTooltip text="Chênh lệch giữa tổng Phải thu (TK 131) và Phải trả (TK 331). Số dương nghĩa là dòng tiền sắp thu về lớn hơn nghĩa vụ phải trả." />
          </div>
          <div
            className="kpi-value"
            style={{
              color: (kpis?.netDebtPosition || 0) >= 0 ? "#15936b" : "#dc2626",
              fontVariantNumeric: "tabular-nums"
            }}
          >
            {loading || !kpis
              ? "..."
              : `${kpis.netDebtPosition >= 0 ? "+" : ""}${formatMoney(kpis.netDebtPosition)}`}
          </div>
          <div style={{ fontSize: "12px", color: "#64748b", marginTop: "4px" }}>
            Đồng bộ thời gian thực với Thu chi
          </div>
        </article>
      </div>

      {message && (
        <div
          style={{
            marginTop: "14px",
            padding: "10px 14px",
            borderRadius: "8px",
            fontSize: "13px",
            fontWeight: 600,
            background: message.type === "ok" ? "#ecfdf5" : "#fef2f2",
            color: message.type === "ok" ? "#065f46" : "#b91c1c",
            border: `1px solid ${message.type === "ok" ? "#a7f3d0" : "#fecaca"}`,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center"
          }}
        >
          <span>{message.text}</span>
          <button
            type="button"
            onClick={() => setMessage(null)}
            style={{ background: "none", border: "none", cursor: "pointer", fontWeight: 700, color: "inherit" }}
          >
            ×
          </button>
        </div>
      )}

      {/* Main Canonical Panel */}
      <section className="panel" style={{ marginTop: "18px" }}>
        {/* Header + Segmented Switcher */}
        <div
          className="subsection"
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "12px",
            marginBottom: "16px",
            paddingBottom: "12px",
            borderBottom: "1px solid #e2e8f0"
          }}
        >
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <AppIcon
                name={activeTab === "AR" ? "TrendingUp" : activeTab === "AP" ? "Truck" : "Clock"}
                size={18}
                style={{ color: "var(--brand-strong)" }}
              />
              <h3 style={{ margin: 0, fontSize: "15px", fontWeight: 700, color: "var(--brand-strong)" }}>
                {activeTab === "AR"
                  ? "Sổ Công nợ Phải thu Khách hàng (TK 131)"
                  : activeTab === "AP"
                    ? "Sổ Công nợ Phải trả Thương lái & NCC (TK 331)"
                    : "Phân tích Tuổi nợ (Aging Report — TK 131 & TK 331)"}
              </h3>
              <HelpTooltip text="Bấm vào từng đối tác để xem danh sách hóa đơn còn nợ và thực hiện Thu tiền / Thanh toán nhanh 1-click (tự sinh Phiếu thu/chi hoặc Báo có/Báo nợ ngân hàng)." />
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
              <div
                style={{
                  display: "inline-flex",
                  background: "#f1f5f9",
                  padding: "3px",
                  borderRadius: "8px",
                  border: "1px solid #e2e8f0"
                }}
              >
                {[
                  { id: "AR" as const, label: `Phải thu KH (${kpis?.unpaidArCount ?? 0})` },
                  { id: "AP" as const, label: `Phải trả NCC (${kpis?.unpaidApCount ?? 0})` },
                  { id: "AGING" as const, label: "Phân tích Tuổi nợ" }
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(tab.id);
                      setExpandedKey(null);
                    }}
                    style={{
                      padding: "6px 12px",
                      borderRadius: "6px",
                      border: "none",
                      fontSize: "12.5px",
                      fontWeight: activeTab === tab.id ? 700 : 500,
                      background: activeTab === tab.id ? "var(--brand)" : "transparent",
                      color: activeTab === tab.id ? "#ffffff" : "var(--muted)",
                      cursor: "pointer"
                    }}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                className="button"
                onClick={handleExportCsv}
                style={{ display: "inline-flex", alignItems: "center", gap: "6px", padding: "6px 12px", fontSize: "12.5px" }}
              >
                <AppIcon name="Download" size={14} /> Xuất Sổ Công nợ (CSV)
              </button>
            </div>
          </div>

          {loading ? (
            <div style={{ padding: "36px", textAlign: "center", color: "#64748b" }}>
              Đang tổng hợp sổ công nợ từ dữ liệu chứng từ...
            </div>
          ) : activeTab === "AGING" ? (
            /* TAB 3: AGING REPORT */
            <div className="table-scroll">
              <table className="data-table compact tabular-nums" style={{ width: "100%" }}>
                  <thead>
                    <tr>
                      <th>NHÓM TUỔI NỢ</th>
                      <th style={{ textAlign: "right" }}>PHẢI THU KH (TK 131)</th>
                      <th style={{ textAlign: "right" }}>SỐ HĐ THU</th>
                      <th style={{ textAlign: "right" }}>TỶ TRỌNG 131</th>
                      <th style={{ textAlign: "right" }}>PHẢI TRẢ NCC (TK 331)</th>
                      <th style={{ textAlign: "right" }}>SỐ HĐ TRẢ</th>
                      <th style={{ textAlign: "right" }}>TỶ TRỌNG 331</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data?.agingBuckets || []).map((b) => {
                      const isOver = b.key !== "CURRENT";
                      const arPct = totalAgingAr > 0 ? ((b.arAmount / totalAgingAr) * 100).toFixed(1) : "0.0";
                      const apPct = totalAgingAp > 0 ? ((b.apAmount / totalAgingAp) * 100).toFixed(1) : "0.0";
                      return (
                        <tr key={b.key}>
                          <td style={{ fontWeight: 700, color: isOver ? "#b91c1c" : "#065f46" }}>
                            {b.label}
                          </td>
                          <td style={{ textAlign: "right", fontWeight: 700, color: "#0f7bbf", fontVariantNumeric: "tabular-nums" }}>
                            {formatMoney(b.arAmount)}
                          </td>
                          <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{b.arCount}</td>
                          <td style={{ textAlign: "right", color: "#64748b", fontVariantNumeric: "tabular-nums" }}>
                            {arPct}%
                          </td>
                          <td style={{ textAlign: "right", fontWeight: 700, color: "#d97706", fontVariantNumeric: "tabular-nums" }}>
                            {formatMoney(b.apAmount)}
                          </td>
                          <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{b.apCount}</td>
                          <td style={{ textAlign: "right", color: "#64748b", fontVariantNumeric: "tabular-nums" }}>
                            {apPct}%
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr style={{ background: "#ecfdf5", fontWeight: 800 }}>
                      <td style={{ color: "#065f46" }}>TỔNG CÔNG NỢ CÒN LẠI</td>
                      <td style={{ textAlign: "right", color: "#0f7bbf", fontVariantNumeric: "tabular-nums" }}>
                        {formatMoney(totalAgingAr)}
                      </td>
                      <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                        {kpis?.unpaidArCount ?? 0}
                      </td>
                      <td style={{ textAlign: "right" }}>100%</td>
                      <td style={{ textAlign: "right", color: "#d97706", fontVariantNumeric: "tabular-nums" }}>
                        {formatMoney(totalAgingAp)}
                      </td>
                      <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                        {kpis?.unpaidApCount ?? 0}
                      </td>
                      <td style={{ textAlign: "right" }}>100%</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
          ) : (
            /* TAB 1 & TAB 2: AR / AP COUNTERPARTY LEDGER */
            <div>
              {/* Filter bar */}
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "12px",
                  marginBottom: "14px",
                  flexWrap: "wrap"
                }}
              >
                <div style={{ flex: "1 1 280px", maxWidth: "420px" }}>
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Tìm tên đối tác, MST hoặc số hóa đơn..."
                    style={{
                      width: "100%",
                      padding: "8px 12px",
                      borderRadius: "8px",
                      border: "1px solid #cbd5e1",
                      fontSize: "13px"
                    }}
                  />
                </div>
                <label
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "8px",
                    fontSize: "13px",
                    fontWeight: 500,
                    color: "#334155",
                    cursor: "pointer",
                    whiteSpace: "nowrap"
                  }}
                >
                  <input
                    type="checkbox"
                    checked={onlyUnpaid}
                    onChange={(e) => setOnlyUnpaid(e.target.checked)}
                    style={{ width: 16, height: 16, margin: 0, cursor: "pointer", accentColor: "#0f766e" }}
                  />
                  Chỉ hiện đối tác còn dư nợ
                </label>
              </div>

              {filteredCounterparties.length === 0 ? (
                <div style={{ padding: "32px", textAlign: "center", color: "#64748b", background: "#f8fafc", borderRadius: "8px" }}>
                  Không có công nợ nào khớp điều kiện lọc trong kỳ này.
                </div>
              ) : (
                <div className="table-scroll">
                  <table className="data-table compact tabular-nums" style={{ width: "100%" }}>
                    <thead>
                      <tr>
                        <th>ĐỐI TÁC ({activeTab === "AR" ? "KHÁCH HÀNG" : "THƯƠNG LÁI / NCC"})</th>
                        <th>MST</th>
                        <th style={{ textAlign: "right" }}>SỐ HĐ NỢ</th>
                        <th style={{ textAlign: "right" }}>TỔNG PHÁT SINH</th>
                        <th style={{ textAlign: "right" }}>ĐÃ THANH TOÁN</th>
                        <th style={{ textAlign: "right" }}>CÒN NỢ</th>
                        <th style={{ textAlign: "center" }}>TÌNH TRẠNG HẠN</th>
                        <th style={{ textAlign: "right" }}>THAO TÁC</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredCounterparties.map((cp) => {
                        const isExpanded = expandedKey === cp.key;
                        return (
                          <Fragment key={cp.key}>
                            <tr
                              style={{
                                background: isExpanded ? "#f0fdf4" : undefined,
                                cursor: "pointer"
                              }}
                              onClick={() => setExpandedKey(isExpanded ? null : cp.key)}
                            >
                              <td>
                                <div style={{ fontWeight: 700, color: "#0f172a" }}>{cp.name}</div>
                                <div style={{ fontSize: "11.5px", color: "#64748b" }}>
                                  Tổng {cp.invoiceCount} chứng từ trong kỳ
                                </div>
                              </td>
                              <td style={{ fontFamily: "monospace", fontSize: "12.5px", color: "#475569" }}>
                                {cp.taxCode || "—"}
                              </td>
                              <td style={{ textAlign: "right", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
                                {cp.unpaidInvoiceCount}
                              </td>
                              <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                                {formatMoney(cp.totalInvoiced)}
                              </td>
                              <td style={{ textAlign: "right", color: "#15936b", fontVariantNumeric: "tabular-nums" }}>
                                {formatMoney(cp.totalPaid)}
                              </td>
                              <td
                                style={{
                                  textAlign: "right",
                                  fontWeight: 800,
                                  color: cp.remainingAmount > 0 ? (activeTab === "AR" ? "#0f7bbf" : "#d97706") : "#64748b",
                                  fontVariantNumeric: "tabular-nums"
                                }}
                              >
                                {formatMoney(cp.remainingAmount)}
                              </td>
                              <td style={{ textAlign: "center" }}>
                                {cp.remainingAmount === 0 ? (
                                  <span style={{ display: "inline-block", padding: "3px 8px", borderRadius: 999, fontSize: 11.5, fontWeight: 700, background: "#dcfce7", color: "#166534" }}>
                                    Đã tất toán
                                  </span>
                                ) : cp.maxOverdueDays > 0 ? (
                                  <span style={{ display: "inline-block", padding: "3px 8px", borderRadius: 999, fontSize: 11.5, fontWeight: 700, background: "#fee2e2", color: "#b91c1c" }}>
                                    Quá hạn {cp.maxOverdueDays} ngày
                                  </span>
                                ) : (
                                  <span style={{ display: "inline-block", padding: "3px 8px", borderRadius: 999, fontSize: 11.5, fontWeight: 700, background: "#ecfdf5", color: "#065f46" }}>
                                    Trong hạn
                                  </span>
                                )}
                              </td>
                              <td style={{ textAlign: "right" }}>
                                <button
                                  type="button"
                                  className="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setExpandedKey(isExpanded ? null : cp.key);
                                  }}
                                  style={{ padding: "4px 10px", fontSize: "12px" }}
                                >
                                  {isExpanded ? "Thu gọn" : `Xem ${cp.unpaidInvoiceCount} HĐ`}
                                </button>
                              </td>
                            </tr>

                            {isExpanded && cp.invoices.length > 0 && (
                              <tr key={`${cp.key}-detail`}>
                                <td colSpan={8} style={{ padding: "12px 16px", background: "#f8fafc" }}>
                                  <div style={{ fontSize: "12.5px", fontWeight: 700, color: "#0f766e", marginBottom: "8px" }}>
                                    Chi tiết chứng từ chưa tất toán — {cp.name}
                                  </div>
                                  <table className="data-table compact tabular-nums" style={{ width: "100%", background: "#ffffff", margin: 0 }}>
                                    <thead>
                                      <tr>
                                        <th>SỐ CHỨNG TỪ</th>
                                        <th>NGÀY LẬP</th>
                                        <th>HẠN THANH TOÁN</th>
                                        <th style={{ textAlign: "right" }}>TỔNG TIỀN</th>
                                        <th style={{ textAlign: "right" }}>CÒN NỢ</th>
                                        <th style={{ textAlign: "right" }}>TẤT TOÁN NHANH (ĐỒNG BỘ THU CHI)</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {cp.invoices.map((inv) => {
                                        const isBusy = payingInvoiceId === inv.id;
                                        const requireUnc = inv.side === "AP" && inv.docType === "VAT_INVOICE" && inv.totalAmount >= 5_000_000;
                                        return (
                                          <tr key={inv.id}>
                                            <td style={{ fontWeight: 700, fontFamily: "monospace" }}>
                                              {inv.voucherNo}
                                              {requireUnc && (
                                                <span
                                                  style={{
                                                    marginLeft: "6px",
                                                    fontSize: "11px",
                                                    padding: "1px 6px",
                                                    borderRadius: "4px",
                                                    background: "#fef3c7",
                                                    color: "#92400e",
                                                    fontFamily: "sans-serif"
                                                  }}
                                                >
                                                  Bắt buộc UNC
                                                </span>
                                              )}
                                            </td>
                                            <td>{inv.voucherDate}</td>
                                            <td>
                                              {inv.dueDate}{" "}
                                              {inv.isOverdue && (
                                                <span style={{ color: "#dc2626", fontWeight: 700, fontSize: "11.5px" }}>
                                                  (Trễ {inv.overdueDays}N)
                                                </span>
                                              )}
                                            </td>
                                            <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                                              {formatMoney(inv.totalAmount)}
                                            </td>
                                            <td style={{ textAlign: "right", fontWeight: 700, color: "#b91c1c", fontVariantNumeric: "tabular-nums" }}>
                                              {formatMoney(inv.remainingAmount)}
                                            </td>
                                            <td style={{ textAlign: "right" }}>
                                              <div style={{ display: "inline-flex", gap: "6px" }}>
                                                <button
                                                  type="button"
                                                  disabled={isBusy}
                                                  onClick={() => handleQuickSettle(inv, "bank")}
                                                  className="button primary"
                                                  style={{ padding: "4px 10px", fontSize: "12px" }}
                                                >
                                                  {isBusy
                                                    ? "Đang lưu..."
                                                    : inv.side === "AR"
                                                      ? "Thu CK (Báo có)"
                                                      : "Trả UNC (Báo nợ)"}
                                                </button>
                                                {!requireUnc && (
                                                  <button
                                                    type="button"
                                                    disabled={isBusy}
                                                    onClick={() => handleQuickSettle(inv, "cash")}
                                                    className="button"
                                                    style={{ padding: "4px 10px", fontSize: "12px" }}
                                                  >
                                                    {inv.side === "AR" ? "Thu TM (PT)" : "Chi TM (PC)"}
                                                  </button>
                                                )}
                                              </div>
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
      </section>
      </div>
    </AppShell>
  );
}
