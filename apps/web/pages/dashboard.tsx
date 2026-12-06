import React, { useEffect, useState } from "react";
import Head from "next/head";
import Link from "next/link";
import { AppShell } from "../components/app-shell";
import { AppIcon } from "../components/icons";
import { HelpTooltip } from "../components/help-tooltip";
import { PeriodFilter, PeriodFilterValue, filterByPeriod } from "../components/period-filter";
import { fetchApi } from "../lib/api";

interface DashboardData {
  purchasing: any[];
  batches: any[];
  sales: any[];
  cash: any;
  costSummary: any;
  supplierYields: any[];
}

function formatViNumber(value: number, decimals = 2): string {
  return value.toLocaleString("vi-VN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
}

function formatViMillions(value: number): string {
  return `${formatViNumber(value / 1_000_000, 1)} Tr`;
}

function formatViCompact(value: number): string {
  if (Math.abs(value) >= 1_000_000_000) {
    return `${formatViNumber(value / 1_000_000_000, 2)} Tỷ`;
  }
  return `${formatViNumber(value / 1_000_000, 1)} Tr`;
}

function getPeriodThreshold(period: PeriodFilterValue): Date | null {
  if (period === "ALL") return null;
  const anchor = new Date("2026-11-22T00:00:00.000Z");
  let monthsBack = 1;
  if (period === "3M") monthsBack = 3;
  if (period === "6M") monthsBack = 6;
  const threshold = new Date(anchor);
  threshold.setMonth(threshold.getMonth() - monthsBack);
  return threshold;
}

export default function DashboardPage() {
  const [period, setPeriod] = useState<PeriodFilterValue>("3M");
  const [loading, setLoading] = useState(true);
  const [rawData, setRawData] = useState<DashboardData>({
    purchasing: [],
    batches: [],
    sales: [],
    cash: null,
    costSummary: null,
    supplierYields: []
  });

  useEffect(() => {
    async function loadData() {
      try {
        setLoading(true);
        const [purchasingRes, batchesRes, salesRes, cashRes, costRes, yieldsRes] = await Promise.all([
          fetchApi<any[]>("/purchasing/invoices").catch(() => []),
          fetchApi<any[]>("/production/batches").catch(() => []),
          fetchApi<any[]>("/sales/invoices").catch(() => []),
          fetchApi<any>("/cash/dashboard").catch(() => null),
          fetchApi<any>("/cost-accounting/summary").catch(() => null),
          fetchApi<any[]>("/production/supplier-yields").catch(() => [])
        ]);

        setRawData({
          purchasing: Array.isArray(purchasingRes) ? purchasingRes : [],
          batches: Array.isArray(batchesRes) ? batchesRes : [],
          sales: Array.isArray(salesRes) ? salesRes : [],
          cash: cashRes,
          costSummary: costRes,
          supplierYields: Array.isArray(yieldsRes) ? yieldsRes : []
        });
      } catch (err) {
        console.error("Dashboard data load error:", err);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, []);

  // Filter items by period
  const filteredPurchasing = filterByPeriod(rawData.purchasing, (i) => i.voucherDate, period);
  const filteredBatches = filterByPeriod(rawData.batches, (b) => b.batchDate, period);
  const filteredSales = filterByPeriod(rawData.sales, (s) => s.voucherDate, period);

  // Explicit descending sort for recent activity tables
  const sortedBatches = [...filteredBatches].sort((a, b) => {
    const dateDiff = new Date(b.batchDate).getTime() - new Date(a.batchDate).getTime();
    if (dateDiff !== 0) return dateDiff;
    return String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
  });

  const sortedSales = [...filteredSales].sort((a, b) => {
    const dateDiff = new Date(b.voucherDate).getTime() - new Date(a.voucherDate).getTime();
    if (dateDiff !== 0) return dateDiff;
    return String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
  });

  // Compute Opening & Closing Raw Material Inventory (Cơm dừa)
  const threshold = getPeriodThreshold(period);
  const priorRawPurchasedKg = threshold
    ? rawData.purchasing
        .filter((p) => p.costCategory === "RAW_MATERIAL" && new Date(p.voucherDate) < threshold)
        .reduce((sum, p) => sum + Number(p.netWeightKg || 0), 0)
    : 0;
  const priorRawProcessedKg = threshold
    ? rawData.batches
        .filter((b) => new Date(b.batchDate) < threshold)
        .reduce((sum, b) => sum + Number(b.rawMaterialKg || 0), 0)
    : 0;
  const openingRawKg = priorRawPurchasedKg - priorRawProcessedKg;

  // Compute Period Purchasing KPIs
  const totalRawPurchasedKg = filteredPurchasing
    .filter((p) => p.costCategory === "RAW_MATERIAL")
    .reduce((sum, p) => sum + Number(p.netWeightKg || 0), 0);
  const totalPurchasingCost = filteredPurchasing.reduce((sum, p) => sum + Number(p.totalAmount || 0), 0);
  const unpaidPurchasing = filteredPurchasing
    .filter((p) => p.paymentStatus === "UNPAID")
    .reduce((sum, p) => sum + Number(p.totalAmount || 0), 0);

  // Compute Production KPIs
  const totalRawMaterialProcessedKg = filteredBatches.reduce((sum, b) => sum + Number(b.rawMaterialKg || 0), 0);
  const closingRawKg = openingRawKg + totalRawPurchasedKg - totalRawMaterialProcessedKg;
  const totalCrudeOilKg = filteredBatches.reduce((sum, b) => sum + Number(b.crudeOilKg || 0), 0);
  const totalCrudeOilLiters = totalCrudeOilKg / 0.915;
  const totalByproductKg = filteredBatches.reduce((sum, b) => sum + Number(b.byproductKg || 0), 0);
  const avgYieldRate = totalRawMaterialProcessedKg > 0 ? (totalCrudeOilKg / totalRawMaterialProcessedKg) * 100 : 0;
  const avgByproductRate = totalRawMaterialProcessedKg > 0 ? (totalByproductKg / totalRawMaterialProcessedKg) * 100 : 0;

  // Compute Sales KPIs (reconciled with Sales Invoice Screen: includes CRUDE_OIL + FILTERED_OIL, all MEAL_* types, and PARTIAL payments)
  const totalSalesRevenue = filteredSales.reduce((sum, s) => sum + Number(s.totalAmount || 0), 0);
  const totalSalesCollected = filteredSales.reduce((sum, s) => {
    if (s.paidAmount !== undefined && s.paidAmount !== null) {
      return sum + Number(s.paidAmount);
    }
    return sum + (s.paymentStatus === "PAID" ? Number(s.totalAmount || 0) : 0);
  }, 0);
  const unpaidSalesRevenue = Math.max(0, totalSalesRevenue - totalSalesCollected);
  const salesCollectedPct = totalSalesRevenue > 0 ? Math.min(100, (totalSalesCollected / totalSalesRevenue) * 100) : 0;

  const isOilType = (pt?: string) => pt === "CRUDE_OIL" || pt === "FILTERED_OIL";
  const isMealType = (pt?: string) =>
    pt === "BYPRODUCT" || pt === "MEAL_BROWN" || pt === "MEAL_WHITE" || pt === "MEAL_WHOLE";

  const totalOilSoldKg = filteredSales
    .filter((s) => isOilType(s.productType))
    .reduce((sum, s) => sum + Number(s.quantity || 0), 0);
  const totalMealSoldKg = filteredSales
    .filter((s) => isMealType(s.productType))
    .reduce((sum, s) => sum + Number(s.quantity || 0), 0);

  // Finished Goods Inventory Balance (Thu hồi - Đã xuất bán)
  const oilStockKg = totalCrudeOilKg - totalOilSoldKg;
  const mealStockKg = totalByproductKg - totalMealSoldKg;

  // Estimated Net Profit & Unit Cost
  const netProfit = totalSalesRevenue - totalPurchasingCost;
  const estUnitCostPerKg = totalCrudeOilKg > 0 ? Math.round(totalPurchasingCost / totalCrudeOilKg) : 18115;

  // Cash & Bank Balances
  const rawCashBalance: number | null =
    typeof rawData.cash?.rawCashBalance === "number" ? rawData.cash.rawCashBalance : null;
  const rawBankBalance: number | null =
    typeof rawData.cash?.rawBankBalance === "number" ? rawData.cash.rawBankBalance : null;

  const cashDisplay = rawCashBalance !== null ? formatViCompact(rawCashBalance) : rawData.cash?.metrics?.[0]?.value || "-";
  const bankDisplay = rawBankBalance !== null ? formatViCompact(rawBankBalance) : rawData.cash?.metrics?.[1]?.value || "-";
  const isCashNeg = rawCashBalance !== null ? rawCashBalance < 0 : cashDisplay.trim().startsWith("-");
  const isBankNeg = rawBankBalance !== null ? rawBankBalance < 0 : bankDisplay.trim().startsWith("-");

  const periodLabel =
    period === "1M"
      ? "Kỳ 1 Tháng (T11/2026)"
      : period === "3M"
      ? "Kỳ 3 Tháng (T9 - T11/2026)"
      : period === "6M"
      ? "Kỳ 6 Tháng (T6 - T11/2026)"
      : "Toàn bộ lịch sử";

  return (
    <AppShell activeModule="dashboard">
      <Head>
        <title>Trung tâm Điều hành &amp; Data Insights | Dầu Dừa</title>
      </Head>

      <div className="workspace">
        {/* Compact Above-the-fold Header Row */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 12,
            background: "#ffffff",
            border: "1px solid var(--line)",
            borderRadius: 12,
            padding: "12px 18px",
            boxShadow: "0 1px 2px rgba(15, 23, 42, 0.04)"
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: 10,
                background: "#ecfdf5",
                border: "1px solid #a7f3d0",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#059669",
                flexShrink: 0
              }}
            >
              <AppIcon name="LayoutGrid" size={20} />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: "#0f172a", lineHeight: 1.25 }}>
                Dữ liệu Insights &amp; Chỉ số Vận hành Xưởng Ép
              </h2>
              <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 2 }}>
                Dòng nguyên liệu cơm dừa, hiệu suất ép/lọc, giá thành thực tế &amp; doanh thu xuất bán
              </div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <div
              className="tabular-nums"
              style={{
                background: "var(--sync-bg)",
                color: "var(--sidebar-ink)",
                padding: "6px 12px",
                borderRadius: 8,
                fontSize: 12.5,
                fontWeight: 600,
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                whiteSpace: "nowrap"
              }}
            >
              <strong style={{ color: "var(--brand-gold)", fontWeight: 800 }}>
                {loading ? "..." : `${filteredBatches.length} Mẻ ép`}
              </strong>
              <span style={{ opacity: 0.45 }}>|</span>
              <span>{periodLabel}</span>
            </div>

            <PeriodFilter value={period} onChange={setPeriod} />
          </div>
        </div>

        {/* 4 CORE KPI METRICS */}
        <div className="kpi-grid" style={{ marginTop: 14 }}>
          <article className="kpi-card">
            <div className="kpi-label" style={{ display: "flex", alignItems: "center" }}>
              Tổng Doanh thu Bán hàng
              <HelpTooltip
                align="left"
                text="Tổng giá trị hóa đơn đầu ra (dầu dừa thô, dầu lọc & cám dừa) phát sinh trong kỳ báo cáo đang chọn."
              />
            </div>
            <div className="kpi-value tabular-nums" style={{ color: "#0f172a" }}>
              {formatViMillions(totalSalesRevenue)}
            </div>
            {/* Stacked progress bar: Đã thu vs Chưa thu */}
            <div
              title={`Đã thu: ${formatViNumber(salesCollectedPct, 2)}% | Chưa thu: ${formatViNumber(100 - salesCollectedPct, 2)}%`}
              style={{
                height: 6,
                width: "100%",
                background: "#e2e8f0",
                borderRadius: 999,
                overflow: "hidden",
                marginTop: 8,
                marginBottom: 6,
                display: "flex"
              }}
            >
              <div
                style={{
                  width: `${salesCollectedPct}%`,
                  background: "#059669",
                  height: "100%",
                  transition: "width 0.3s ease"
                }}
              />
            </div>
            <div className="kpi-delta tabular-nums">
              Đã thu: <strong style={{ color: "#059669" }}>{formatViMillions(totalSalesCollected)}</strong> ({formatViNumber(salesCollectedPct, 2)}%) | Chưa thu: <strong>{formatViMillions(unpaidSalesRevenue)}</strong>
            </div>
          </article>

          <article className="kpi-card">
            <div className="kpi-label" style={{ display: "flex", alignItems: "center" }}>
              Tổng Chi phí &amp; Mua vào
              <HelpTooltip
                text="Tổng giá trị thu mua cơm dừa nguyên liệu và các chi phí vận hành/quản lý xưởng đầu vào trong kỳ."
              />
            </div>
            <div className="kpi-value tabular-nums" style={{ color: "#0f172a" }}>
              {formatViMillions(totalPurchasingCost)}
            </div>
            <div className="kpi-delta tabular-nums" style={{ marginTop: 14 }}>
              Đã trả: <strong>{formatViMillions(totalPurchasingCost - unpaidPurchasing)}</strong> | Công nợ: <strong>{formatViMillions(unpaidPurchasing)}</strong>
            </div>
          </article>

          <article className="kpi-card">
            <div className="kpi-label" style={{ display: "flex", alignItems: "center" }}>
              Sản lượng Dầu thô Thu hồi
              <HelpTooltip
                text="Tổng khối lượng dầu dừa thu hồi từ các mẻ ép/lọc trong kỳ cùng tỷ lệ thu hồi trung bình (% Yield)."
              />
            </div>
            <div className="kpi-value tabular-nums" style={{ color: "#0f172a" }}>
              {formatViNumber(totalCrudeOilKg / 1000, 1)} Tấn
            </div>
            <div className="kpi-delta tabular-nums" style={{ marginTop: 14 }}>
              ~{Math.round(totalCrudeOilLiters).toLocaleString("vi-VN")} Lít | Tỷ lệ thu hồi: <strong>{formatViNumber(avgYieldRate, 2)}%</strong>
            </div>
          </article>

          <article className="kpi-card">
            <div className="kpi-label" style={{ display: "flex", alignItems: "center" }}>
              Lợi nhuận Gộp Tạm tính
              <HelpTooltip
                align="right"
                text="Chênh lệch tạm tính giữa Tổng Doanh thu Bán hàng và Tổng Chi phí & Mua vào trong kỳ (chưa trừ khấu hao TSCĐ)."
              />
            </div>
            <div className="kpi-value tabular-nums" style={{ color: netProfit >= 0 ? "#059669" : "#dc2626" }}>
              {netProfit >= 0 ? "+" : ""}{formatViMillions(netProfit)}
            </div>
            <div className="kpi-delta tabular-nums" style={{ marginTop: 14 }}>
              Giá thành bình quân: <strong>{estUnitCostPerKg.toLocaleString("vi-VN")} đ/kg</strong>
            </div>
          </article>
        </div>

        {/* 3 INSIGHT PANELS GRID */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))", gap: 16, marginTop: 16 }}>
          {/* INSIGHT 1: CÂN ĐỐI VẬT TƯ & SẢN XUẤT KỲ */}
          <div className="panel" style={{ padding: 16 }}>
            <h3 style={{ margin: "0 0 12px", fontSize: 15.5, fontWeight: 700, display: "flex", alignItems: "center", gap: 8 }}>
              <AppIcon name="Droplet" size={18} style={{ color: "#059669" }} />
              Cân đối Vật tư &amp; Sản xuất Kỳ
            </h3>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: 13 }}>
              {/* Nguyên liệu Cơm dừa: Tồn đầu + Nhập - Ép = Tồn cuối */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                <span style={{ color: "var(--muted)", display: "flex", alignItems: "center", gap: 7 }}>
                  <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#cbd5e1", flexShrink: 0 }} />
                  Cơm dừa tồn đầu kỳ:
                </span>
                <strong className="tabular-nums" style={{ color: "#475569", whiteSpace: "nowrap" }}>
                  {formatViNumber(openingRawKg / 1000, 2)} Tấn
                </strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                <span style={{ color: "var(--muted)", display: "flex", alignItems: "center", gap: 7 }}>
                  <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#94a3b8", flexShrink: 0 }} />
                  Cơm dừa thu mua nhập xưởng:
                </span>
                <strong className="tabular-nums" style={{ color: "#0f172a", whiteSpace: "nowrap" }}>
                  +{formatViNumber(totalRawPurchasedKg / 1000, 2)} Tấn
                </strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                <span style={{ color: "var(--muted)", display: "flex", alignItems: "center", gap: 7 }}>
                  <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#64748b", flexShrink: 0 }} />
                  Cơm dừa đã đưa vào máy ép:
                </span>
                <strong className="tabular-nums" style={{ color: "#0f172a", whiteSpace: "nowrap" }}>
                  -{formatViNumber(totalRawMaterialProcessedKg / 1000, 2)} Tấn
                </strong>
              </div>
              <div
                title="Công thức: Tồn đầu kỳ + Nhập xưởng - Đưa vào máy ép"
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 10,
                  borderBottom: "1px dashed var(--line)",
                  paddingBottom: 8
                }}
              >
                <span style={{ color: "#0f172a", fontWeight: 600, display: "flex", alignItems: "center", gap: 7 }}>
                  <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#0f172a", flexShrink: 0 }} />
                  Cơm dừa tồn cuối kỳ:
                </span>
                <strong
                  className="tabular-nums"
                  style={{ color: closingRawKg < 0 ? "#dc2626" : "#0f172a", whiteSpace: "nowrap" }}
                >
                  {formatViNumber(closingRawKg / 1000, 2)} Tấn
                </strong>
              </div>

              {/* Thành phẩm & Hiệu suất chuyển đổi */}
              <div style={{ paddingTop: 2 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                  <span style={{ color: "var(--muted)", display: "flex", alignItems: "center", gap: 7 }}>
                    <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#059669", flexShrink: 0 }} />
                    Dầu dừa thu hồi (Thô &amp; Lọc):
                  </span>
                  <strong className="tabular-nums" style={{ color: "#0f172a", whiteSpace: "nowrap" }}>
                    {formatViNumber(totalCrudeOilKg / 1000, 2)} Tấn <span style={{ fontSize: 11.5, color: "#059669" }}>({formatViNumber(avgYieldRate, 2)}%)</span>
                  </strong>
                </div>
                <div style={{ height: 4, background: "#f1f5f9", borderRadius: 999, overflow: "hidden", marginTop: 4 }}>
                  <div style={{ width: `${Math.min(100, avgYieldRate)}%`, background: "#059669", height: "100%" }} />
                </div>
              </div>

              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                  <span style={{ color: "var(--muted)", display: "flex", alignItems: "center", gap: 7 }}>
                    <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#d97706", flexShrink: 0 }} />
                    Cám dừa thành phẩm (3 loại):
                  </span>
                  <strong className="tabular-nums" style={{ color: "#0f172a", whiteSpace: "nowrap" }}>
                    {formatViNumber(totalByproductKg / 1000, 2)} Tấn <span style={{ fontSize: 11.5, color: "#b45309" }}>({formatViNumber(avgByproductRate, 2)}%)</span>
                  </strong>
                </div>
                <div style={{ height: 4, background: "#f1f5f9", borderRadius: 999, overflow: "hidden", marginTop: 4, borderBottom: "1px dashed var(--line)" }}>
                  <div style={{ width: `${Math.min(100, avgByproductRate)}%`, background: "#d97706", height: "100%" }} />
                </div>
              </div>

              {/* Xuất bán & Tồn kho thành phẩm */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, paddingTop: 2 }}>
                <span style={{ color: "var(--muted)", display: "flex", alignItems: "center", gap: 7 }}>
                  <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#0284c7", flexShrink: 0 }} />
                  Dầu dừa đã xuất bán:
                </span>
                <strong className="tabular-nums" style={{ color: "#0f172a", whiteSpace: "nowrap" }}>
                  {formatViNumber(totalOilSoldKg / 1000, 2)} Tấn
                </strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                <span style={{ color: "var(--muted)", display: "flex", alignItems: "center", gap: 7 }}>
                  <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#d97706", flexShrink: 0 }} />
                  Cám dừa đã xuất bán:
                </span>
                <strong className="tabular-nums" style={{ color: "#0f172a", whiteSpace: "nowrap" }}>
                  {formatViNumber(totalMealSoldKg / 1000, 2)} Tấn
                </strong>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: 8,
                  marginTop: 4,
                  padding: "8px 10px",
                  background: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  borderRadius: 8
                }}
              >
                <div>
                  <div style={{ fontSize: 11, color: "var(--muted)" }}>Dầu dừa tồn kho kỳ</div>
                  <strong className="tabular-nums" style={{ fontSize: 13, color: oilStockKg < 0 ? "#dc2626" : "#059669" }}>
                    {formatViNumber(oilStockKg / 1000, 2)} Tấn
                  </strong>
                </div>
                <div style={{ borderLeft: "1px solid #e2e8f0", paddingLeft: 8 }}>
                  <div style={{ fontSize: 11, color: "var(--muted)" }}>Cám dừa tồn kho kỳ</div>
                  <strong className="tabular-nums" style={{ fontSize: 13, color: mealStockKg < 0 ? "#dc2626" : "#b45309" }}>
                    {formatViNumber(mealStockKg / 1000, 2)} Tấn
                  </strong>
                </div>
              </div>
            </div>

            <div style={{ marginTop: 14 }}>
              <Link href="/modules/inventory" className="button" style={{ width: "100%", justifyContent: "center" }}>
                <AppIcon name="Warehouse" size={16} />
                Xem Chi tiết Kho &amp; Mẻ ép
              </Link>
            </div>
          </div>

          {/* INSIGHT 2: DÒNG TIỀN QUỸ & NGÂN HÀNG */}
          <div className="panel" style={{ padding: 16, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
            <div>
              <h3 style={{ margin: "0 0 12px", fontSize: 15.5, fontWeight: 700, display: "flex", alignItems: "center", gap: 8 }}>
                <AppIcon name="WalletCards" size={18} style={{ color: "#0284c7" }} />
                Thực trạng Dòng tiền &amp; Thanh toán
              </h3>
              <div style={{ display: "flex", flexDirection: "column", gap: 11, fontSize: 13 }}>
                <div style={{ borderBottom: "1px dashed var(--line)", paddingBottom: 8 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ color: "var(--muted)" }}>Số dư Quỹ tiền mặt xưởng:</span>
                    <strong className="tabular-nums" style={{ color: isCashNeg ? "#dc2626" : "#059669", whiteSpace: "nowrap", fontWeight: 700 }}>
                      {cashDisplay}
                    </strong>
                  </div>
                  {isCashNeg && (
                    <div
                      title="Cảnh báo: Chi vượt tồn quỹ hoặc chưa hạch toán phiếu rút tiền NH nhập quỹ"
                      style={{
                        marginTop: 6,
                        padding: "5px 8px",
                        borderRadius: 6,
                        background: "#fef2f2",
                        border: "1px solid #fecaca",
                        color: "#b91c1c",
                        fontSize: 11,
                        display: "flex",
                        alignItems: "flex-start",
                        gap: 6,
                        lineHeight: 1.35
                      }}
                    >
                      <AppIcon name="AlertTriangle" size={13} style={{ flexShrink: 0, marginTop: 1 }} />
                      <span>Cảnh báo: Chi vượt tồn quỹ hoặc chưa hạch toán phiếu rút tiền NH nhập quỹ</span>
                    </div>
                  )}
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px dashed var(--line)", paddingBottom: 8 }}>
                  <span style={{ color: "var(--muted)" }}>Số dư Tài khoản Ngân hàng:</span>
                  <strong className="tabular-nums" style={{ color: isBankNeg ? "#dc2626" : "#059669", whiteSpace: "nowrap", fontWeight: 700 }}>
                    {bankDisplay}
                  </strong>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px dashed var(--line)", paddingBottom: 8 }}>
                  <span style={{ color: "var(--muted)" }}>Số chứng từ Phiếu thu (PT):</span>
                  <strong className="tabular-nums" style={{ color: "#0f172a", whiteSpace: "nowrap" }}>
                    {rawData.cash?.vouchersByType?.find((v: any) => v.type === "PT")?.count || 0} phiếu
                  </strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px dashed var(--line)", paddingBottom: 8 }}>
                  <span style={{ color: "var(--muted)" }}>Số chứng từ Phiếu chi (PC):</span>
                  <strong className="tabular-nums" style={{ color: "#0f172a", whiteSpace: "nowrap" }}>
                    {rawData.cash?.vouchersByType?.find((v: any) => v.type === "PC")?.count || 0} phiếu
                  </strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px dashed var(--line)", paddingBottom: 8 }}>
                  <span style={{ color: "var(--muted)" }}>Giao dịch Báo có NH (BC):</span>
                  <strong className="tabular-nums" style={{ color: "#0f172a", whiteSpace: "nowrap" }}>
                    {rawData.cash?.vouchersByType?.find((v: any) => v.type === "BC")?.count || 0} món
                  </strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 2 }}>
                  <span style={{ color: "var(--muted)" }}>Giao dịch Báo nợ NH (BN):</span>
                  <strong className="tabular-nums" style={{ color: "#0f172a", whiteSpace: "nowrap" }}>
                    {rawData.cash?.vouchersByType?.find((v: any) => v.type === "BN")?.count || 0} món
                  </strong>
                </div>
              </div>
            </div>
            <div style={{ marginTop: 14 }}>
              <Link href="/modules/cash" className="button" style={{ width: "100%", justifyContent: "center" }}>
                <AppIcon name="WalletCards" size={16} />
                Xem Sổ quỹ &amp; Ngân hàng
              </Link>
            </div>
          </div>

          {/* INSIGHT 3: HIỆU SUẤT THƯƠNG LÁI ĐẦU VÀO */}
          <div className="panel" style={{ padding: 16, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
            <div>
              <h3 style={{ margin: "0 0 12px", fontSize: 15.5, fontWeight: 700, display: "flex", alignItems: "center", gap: 8 }}>
                <AppIcon name="Award" size={18} style={{ color: "#059669" }} />
                Top Thương Lái Hiệu Quả Nhất
              </h3>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {rawData.supplierYields.slice(0, 4).map((sup: any, idx: number) => {
                  const isChampion = idx === 0;
                  return (
                    <div
                      key={sup.supplierName}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        padding: "8px 10px",
                        borderRadius: "8px",
                        background: isChampion ? "#ecfdf5" : "#f8fafc",
                        border: isChampion ? "1px solid #a7f3d0" : "1px solid #e2e8f0"
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 13, color: isChampion ? "#065f46" : "#1e293b", display: "flex", alignItems: "center", gap: 5 }}>
                          {isChampion && <AppIcon name="Medal" size={14} style={{ color: "#059669" }} />}
                          #{idx + 1} {sup.supplierName}
                        </div>
                        <div className="tabular-nums" style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 2 }}>
                          {sup.batchCount} mẻ | {formatViNumber(sup.totalRawKg / 1000, 1)} Tấn cơm dừa
                        </div>
                      </div>
                      <div style={{ textAlign: "right" }}>
                        <span
                          className="tabular-nums"
                          style={{
                            padding: "2px 8px",
                            borderRadius: "12px",
                            fontSize: 12,
                            fontWeight: 700,
                            background: isChampion ? "#dcfce7" : "#f1f5f9",
                            color: isChampion ? "#166534" : "#334155",
                            border: isChampion ? "1px solid #bbf7d0" : "1px solid #e2e8f0",
                            whiteSpace: "nowrap"
                          }}
                        >
                          {formatViNumber(Number(sup.avgYieldRate || 0), 2)}% Dầu
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            <div style={{ marginTop: 14 }}>
              <Link href="/modules/inventory" className="button" style={{ width: "100%", justifyContent: "center" }}>
                <AppIcon name="Trophy" size={16} />
                Bảng Xếp hạng Thương lái Đầy đủ
              </Link>
            </div>
          </div>
        </div>

        {/* RECENT BATCHES & SALES ACTIVITY STREAM */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 420px), 1fr))", gap: 16, marginTop: 16 }}>
          {/* MẺ ÉP GẦN ĐÂY */}
          <div className="panel table-scroll">
            <div style={{ padding: "12px 16px", borderBottom: "1px solid var(--line)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Mẻ ép &amp; Lọc dầu mới nhất trong kỳ</h3>
              <span className="tabular-nums" style={{ fontSize: 12, color: "var(--muted)" }}>{sortedBatches.length} mẻ</span>
            </div>
            <table className="data-table compact" style={{ width: "100%" }}>
              <thead>
                <tr>
                  <th style={{ whiteSpace: "nowrap", padding: "7px 6px" }}>Mã mẻ</th>
                  <th style={{ whiteSpace: "nowrap", padding: "7px 6px" }}>Ngày</th>
                  <th style={{ padding: "7px 6px" }}>Thương lái</th>
                  <th className="text-right" style={{ whiteSpace: "nowrap", padding: "7px 6px" }}>Cơm dừa</th>
                  <th className="text-right" style={{ whiteSpace: "nowrap", padding: "7px 6px" }}>Dầu thô</th>
                  <th className="text-center" style={{ whiteSpace: "nowrap", padding: "7px 6px" }}>% Dầu</th>
                </tr>
              </thead>
              <tbody>
                {sortedBatches.slice(0, 6).map((b) => {
                  const yieldVal = Number(b.oilYieldRate || 0);
                  const isLowYieldQC = yieldVal < 19.5;
                  const shortSupplier = String(b.supplierName || "").replace(/^Thương lái\s+/i, "");
                  return (
                    <tr
                      key={b.id || b.batchCode}
                      style={{ background: isLowYieldQC ? "#fef2f2" : undefined }}
                    >
                      <td className="font-mono" style={{ fontWeight: 700, color: isLowYieldQC ? "#b91c1c" : "var(--brand)", whiteSpace: "nowrap", padding: "6px", fontSize: 11.5 }}>
                        {b.batchCode}
                      </td>
                      <td className="tabular-nums" style={{ whiteSpace: "nowrap", padding: "6px", fontSize: 11.5 }}>
                        {new Date(b.batchDate).toLocaleDateString("vi-VN")}
                      </td>
                      <td style={{ padding: "6px", fontSize: 11.5, maxWidth: 105, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={b.supplierName}>
                        {shortSupplier}
                      </td>
                      <td className="text-right tabular-nums" style={{ whiteSpace: "nowrap", padding: "6px", fontSize: 11.5 }}>
                        {Number(b.rawMaterialKg).toLocaleString("vi-VN")} kg
                      </td>
                      <td className="text-right tabular-nums" style={{ fontWeight: 600, whiteSpace: "nowrap", padding: "6px", fontSize: 11.5 }}>
                        {Number(b.crudeOilKg).toLocaleString("vi-VN")} kg
                      </td>
                      <td className="text-center tabular-nums" style={{ whiteSpace: "nowrap", padding: "6px", fontSize: 11.5 }}>
                        <span
                          title={isLowYieldQC ? "Cảnh báo QC: Tỷ lệ dầu dưới định mức 19,50%" : undefined}
                          style={{
                            fontWeight: 700,
                            color: yieldVal >= 22 ? "#059669" : isLowYieldQC ? "#dc2626" : "#0f172a",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 3
                          }}
                        >
                          {formatViNumber(yieldVal, 2)}%
                          {isLowYieldQC && (
                            <span
                              style={{
                                fontSize: 9.5,
                                fontWeight: 800,
                                padding: "1px 4px",
                                borderRadius: 4,
                                background: "#fee2e2",
                                color: "#b91c1c",
                                border: "1px solid #fca5a5"
                              }}
                            >
                              QC
                            </span>
                          )}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* HÓA ĐƠN XUẤT BÁN GẦN ĐÂY */}
          <div className="panel table-scroll">
            <div style={{ padding: "12px 16px", borderBottom: "1px solid var(--line)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Hóa đơn xuất bán dầu dừa &amp; cám dừa mới nhất</h3>
              <span className="tabular-nums" style={{ fontSize: 12, color: "var(--muted)" }}>{sortedSales.length} hóa đơn</span>
            </div>
            <table className="data-table compact" style={{ width: "100%" }}>
              <thead>
                <tr>
                  <th style={{ whiteSpace: "nowrap", padding: "7px 6px" }}>Số HĐ</th>
                  <th style={{ whiteSpace: "nowrap", padding: "7px 6px" }}>Ngày</th>
                  <th style={{ padding: "7px 6px" }}>Khách hàng</th>
                  <th style={{ whiteSpace: "nowrap", padding: "7px 6px" }}>Sản phẩm</th>
                  <th className="text-right" style={{ whiteSpace: "nowrap", padding: "7px 6px" }}>SL</th>
                  <th className="text-right" style={{ whiteSpace: "nowrap", padding: "7px 6px" }}>Tổng tiền</th>
                </tr>
              </thead>
              <tbody>
                {sortedSales.slice(0, 6).map((s) => {
                  const isOilProduct = isOilType(s.productType);
                  const label =
                    s.productType === "CRUDE_OIL"
                      ? "Dầu thô"
                      : s.productType === "FILTERED_OIL"
                      ? "Dầu lọc"
                      : s.productType === "MEAL_BROWN"
                      ? "Cám nâu"
                      : s.productType === "MEAL_WHITE"
                      ? "Cám trắng"
                      : s.productType === "MEAL_WHOLE"
                      ? "Cám nguyên"
                      : "Cám";
                  return (
                    <tr key={s.id || s.voucherNo}>
                      <td className="font-mono" style={{ fontWeight: 700, color: "#0369a1", whiteSpace: "nowrap", padding: "6px", fontSize: 11.5 }}>
                        {s.voucherNo}
                      </td>
                      <td className="tabular-nums" style={{ whiteSpace: "nowrap", padding: "6px", fontSize: 11.5 }}>
                        {new Date(s.voucherDate).toLocaleDateString("vi-VN")}
                      </td>
                      <td style={{ fontWeight: 600, padding: "6px", fontSize: 11.5, maxWidth: 105, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={s.customerName}>
                        {s.customerName}
                      </td>
                      <td style={{ padding: "6px" }}>
                        <span
                          style={{
                            padding: "2px 6px",
                            borderRadius: 6,
                            fontSize: 10.5,
                            fontWeight: 700,
                            whiteSpace: "nowrap",
                            background: isOilProduct ? "#e0f2fe" : "#fef3c7",
                            color: isOilProduct ? "#0369a1" : "#92400e"
                          }}
                        >
                          {label}
                        </span>
                      </td>
                      <td className="text-right tabular-nums" style={{ whiteSpace: "nowrap", padding: "6px", fontSize: 11.5 }}>
                        {Number(s.quantity).toLocaleString("vi-VN")} {s.unit}
                      </td>
                      <td className="text-right tabular-nums" style={{ fontWeight: 700, color: "#0f172a", whiteSpace: "nowrap", padding: "6px", fontSize: 11.5 }}>
                        {Number(s.totalAmount).toLocaleString("vi-VN")} đ
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
