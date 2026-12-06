import React, { useEffect, useState } from "react";
import { AppShell } from "../components/app-shell";
import { AppIcon } from "../components/icons";
import { HelpTooltip } from "../components/help-tooltip";
import { PeriodFilter, PeriodFilterValue } from "../components/period-filter";
import { fetchApi } from "../lib/api";
import { FinancialReportModalData, FinancialReportPrintModal } from "../components/financial-report-print-modal";

type CostKpis = {
  totalNetCost: number;
  totalCrudeOilKg: number;
  totalCrudeOilLiters: number;
  totalRawKg: number;
  totalByproductKg: number;
  unitCostPerKg: number;
  unitCostPerLiter: number;
  targetUnitCost: number;
  unitCostVariance: number;
  varianceStatus: "EXCELLENT" | "NORMAL" | "WARNING" | "DANGER";
  rawMaterialCostTotal: number;
  processingCostTotal: number;
  overheadCostTotal: number;
  byproductRecoveryTotal: number;
  oilYieldRateAvg: number;
  batchCount: number;
};

type CostElement = {
  id: string;
  code: string;
  name: string;
  category: string;
  actualAmount: number;
  targetAmount: number;
  unitRate: number;
  targetUnitRate: number;
  description: string;
  note: string;
};

type ProductionBatchSummary = {
  id: string;
  batchCode: string;
  batchDate: string;
  supplierName: string;
  rawMaterialKg: number;
  crudeOilKg: number;
  crudeOilLiters: number;
  oilYieldRate: number;
  rawMaterialCost: number;
  processingCost: number;
  totalCost: number;
  unitCostPerKg: number;
};

type PnlSummary = {
  crudeOilRevenue: number;
  crudeOilKgSold: number;
  filteredOilRevenue: number;
  filteredOilKgSold: number;
  byproductRevenue: number;
  byproductKgSold: number;
  totalRevenue: number;
  rawMaterialCost: number;
  processingCostEp: number;
  processingCostLoc: number;
  processingCostOther: number;
  processingCostTotal: number;
  overheadCost: number;
  totalOperatingCost: number;
  grossProfit: number;
  ebitda: number;
  monthlyDepreciation: number;
  depreciationMonths: number;
  periodDepreciation: number;
  ebt: number;
  netMarginPct: number;
};

type VatSummary = {
  outputVatSubtotal: number;
  outputVatTotal: number;
  outputVatCount: number;
  inputVatSubtotal: number;
  inputVatTotal: number;
  inputVatEligible: number;
  inputVatPendingUnc: number;
  inputVatCount: number;
  inputVatPendingCount: number;
  netVatPayable: number;
  inputVatPendingList: Array<{
    id: string;
    voucherNo: string;
    voucherDate: string;
    supplierName: string;
    taxCode?: string;
    subtotal: number;
    vatAmount: number;
    totalAmount: number;
  }>;
};

export default function CostAccountingScreen() {
  const [activeTab, setActiveTab] = useState<"detail" | "batches" | "pnl" | "vat" | "export">("detail");
  const [period, setPeriod] = useState<PeriodFilterValue>("3M");
  const [kpis, setKpis] = useState<CostKpis | null>(null);
  const [costElements, setCostElements] = useState<CostElement[]>([]);
  const [batches, setBatches] = useState<ProductionBatchSummary[]>([]);
  const [pnl, setPnl] = useState<PnlSummary | null>(null);
  const [vatSummary, setVatSummary] = useState<VatSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [exportData, setExportData] = useState<any>(null);
  const [exportMessage, setExportMessage] = useState<string | null>(null);
  const [reportModalData, setReportModalData] = useState<FinancialReportModalData | null>(null);

  const loadData = async (selectedPeriod: PeriodFilterValue) => {
    try {
      setLoading(true);
      const res = await fetchApi<{
        period: string;
        kpis: CostKpis;
        costElements: CostElement[];
        pnl: PnlSummary;
        vatSummary: VatSummary;
        recentBatches: ProductionBatchSummary[];
      }>(`/cost-accounting/summary?period=${selectedPeriod}`);

      setKpis(res.kpis);
      setCostElements(res.costElements);
      setPnl(res.pnl);
      setVatSummary(res.vatSummary);
      setBatches(res.recentBatches);
    } catch (err) {
      console.error("Failed to load cost accounting data:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData(period);
  }, [period]);

  const handleExportPackage = async () => {
    try {
      const data = await fetchApi<any>(`/cost-accounting/export-package?period=${period}`);
      setExportData(data);
      setExportMessage("Đã tạo gói đóng gói báo cáo hoàn tất! Dữ liệu đã sẵn sàng để xuất hoặc in nộp.");
    } catch (err: any) {
      alert("Lỗi xuất gói báo cáo: " + err.message);
    }
  };

  const downloadCsv = (filename: string, content: string) => {
    const blob = new Blob(["\uFEFF" + content], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const exportCostSheetCsv = () => {
    if (!costElements.length) return;
    let csv = "Mã Yếu Tố,Khoản Mục Chi Phí,Phân Loại,Chi Phí Thực Tế (VND),Định Mức Mục Tiêu (VND),Đơn Giá Thực Tế (đ/kg dầu),Định Mức (đ/kg dầu),Chênh Lệch (đ/kg),Ghi Chú\n";
    costElements.forEach((e) => {
      csv += `"${e.code}","${e.name}","${e.category}",${e.actualAmount},${e.targetAmount},${e.unitRate},${e.targetUnitRate},${e.unitRate - e.targetUnitRate},"${e.note}"\n`;
    });
    downloadCsv(`Bang_Tinh_Gia_Thanh_Dau_Dua_${new Date().toISOString().slice(0, 10)}.csv`, csv);
  };

  const exportBatchesCsv = () => {
    if (!batches.length) return;
    let csv = "Mã Mẻ Ép,Ngày Sản Xuất,Thương Lái Cung Cấp,Cơm Dừa Ép (kg),Dầu Dừa Thô (kg),Dầu Dừa Thô (lít),Tỷ Lệ Thu Hồi (%),CP Nguyên Liệu (VND),CP Ép & Lọc (VND),Tổng CP Mẻ (VND),Giá Thành 1 kg Dầu (đ/kg)\n";
    batches.forEach((b) => {
      csv += `"${b.batchCode}","${b.batchDate}","${b.supplierName}",${b.rawMaterialKg},${b.crudeOilKg},${b.crudeOilLiters},${b.oilYieldRate},${b.rawMaterialCost},${b.processingCost},${b.totalCost},${b.unitCostPerKg}\n`;
    });
    downloadCsv(`Danh_Sach_Me_Ep_Gia_Thanh_${new Date().toISOString().slice(0, 10)}.csv`, csv);
  };

  const exportPnlAndVatCsv = () => {
    const p = exportData?.pnl || pnl;
    const v = exportData?.vatSummary || vatSummary;
    if (!p || !v) return;
    const rows = [
      ["PHẦN 1: BÁO CÁO KẾT QUẢ KINH DOANH (P&L)", `Kỳ ${period}`, ""],
      ["Chỉ tiêu", "Sản lượng / Cơ sở", "Giá trị (VNĐ)"],
      ["Doanh thu Dầu dừa thô", `${p.crudeOilKgSold} kg`, p.crudeOilRevenue],
      ["Doanh thu Dầu dừa tinh lọc", `${p.filteredOilKgSold} kg`, p.filteredOilRevenue],
      ["Doanh thu Cám dừa (Phụ phẩm)", `${p.byproductKgSold} kg`, p.byproductRevenue],
      ["TỔNG DOANH THU THUẦN", "", p.totalRevenue],
      ["Chi phí Nguyên liệu cơm dừa", "TK 152 / 621", -p.rawMaterialCost],
      ["Chi phí Công đoạn Ép & Lọc", "TK 154", -p.processingCostTotal],
      ["LỢI NHUẬN GỘP", "", p.grossProfit],
      ["Chi phí Vận hành chung", "TK 642", -p.overheadCost],
      ["EBITDA", "", p.ebitda],
      ["Khấu hao TSCĐ kỳ", `${p.depreciationMonths} tháng`, -p.periodDepreciation],
      ["LỢI NHUẬN TRƯỚC THUẾ (EBT)", `Biên ròng ${p.netMarginPct}%`, p.ebt],
      ["", "", ""],
      ["PHẦN 2: TỔNG HỢP THUẾ GTGT (NĐ 181/2025)", `Kỳ ${period}`, ""],
      ["Thuế GTGT Đầu ra (TK 3331)", `${v.outputVatCount} HĐ`, v.outputVatTotal],
      ["Tổng VAT Đầu vào phát sinh (TK 1331)", `${v.inputVatCount} HĐ`, v.inputVatTotal],
      ["VAT Đầu vào đủ ĐK khấu trừ", `${v.inputVatCount - v.inputVatPendingCount} HĐ`, -v.inputVatEligible],
      ["VAT Đầu vào ≥ 5Tr chưa có UNC", `${v.inputVatPendingCount} HĐ`, v.inputVatPendingUnc],
      ["THUẾ GTGT DỰ KIẾN PHẢI NỘP", "", v.netVatPayable]
    ];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    downloadCsv(`Bao_Cao_Tai_Chinh_PnL_VAT_${period}_${new Date().toISOString().slice(0, 10)}.csv`, csv);
  };

  const downloadExportPackageJson = () => {
    if (!exportData) return;
    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: "application/json;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `Goi_Bao_Cao_Tai_Chinh_${period}_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const openFinancialReportModal = () => {
    const pkg: FinancialReportModalData | null =
      exportData && exportData.summary && exportData.pnl && exportData.vatSummary
        ? {
            period: exportData.period || period,
            exportTimestamp: exportData.exportTimestamp || new Date().toISOString(),
            workshop: exportData.workshop,
            summary: exportData.summary,
            costElements: exportData.costElements || costElements,
            pnl: exportData.pnl,
            vatSummary: exportData.vatSummary
          }
        : kpis && pnl && vatSummary
          ? {
              period,
              exportTimestamp: new Date().toISOString(),
              workshop: {
                name: "CÔNG TY TNHH PHÚ HẢI OIL",
                taxCode: "1300999888",
                address: "Ấp Tân Phú, Xã Sơn Định, Huyện Chợ Lách, Tỉnh Bến Tre",
                manager: "Nguyễn Văn Đạt - Quản đốc Xưởng"
              },
              summary: kpis,
              costElements,
              pnl,
              vatSummary
            }
          : null;

    if (pkg) {
      setReportModalData(pkg);
    }
  };

  return (
    <AppShell activeModule="accounting">
      <div className="workspace">
        {/* Breadcrumb & Period Filter (Chuẩn Canonical purchasing-screen) */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
          <div className="breadcrumb" style={{ margin: 0 }}>
            <a className="breadcrumb-link" href="/dashboard">Trang chủ</a>
            <span>/</span>
            <span>Tổng hợp Chi phí &amp; Tính Giá thành</span>
          </div>
          <PeriodFilter value={period} onChange={setPeriod} />
        </div>

        {/* 4 Canonical KPI Cards (Đồng bộ 100% với purchasing-screen) */}
        <div className="kpi-grid" style={{ marginTop: 14, marginBottom: 18 }}>
          <article className="kpi-card">
            <div className="kpi-label" style={{ display: "flex", alignItems: "center" }}>
              Giá thành 1 kg dầu thô
              <HelpTooltip
                align="left"
                title="Công thức Giá thành Thời gian thực"
                text="(CP Cơm dừa thu mua + Điện, Màng lọc, Bảo trì ép/lọc + CP Quản lý xưởng − Thu hồi bán Cám dừa) ÷ Tổng kg Dầu dừa."
              />
            </div>
            <div className="kpi-value tabular-nums" style={{ color: "#15936b" }}>
              {kpis ? `${kpis.unitCostPerKg.toLocaleString("vi-VN")} đ` : "..."}
            </div>
            <div className="kpi-delta tabular-nums">
              {kpis ? `~${kpis.unitCostPerLiter.toLocaleString("vi-VN")} đ/Lít` : ""}
              {kpis && kpis.unitCostVariance <= 0
                ? ` • Dưới định mức ${Math.abs(kpis.unitCostVariance).toLocaleString("vi-VN")} đ`
                : kpis
                  ? ` • Vượt định mức ${kpis.unitCostVariance.toLocaleString("vi-VN")} đ`
                  : ""}
            </div>
          </article>

          <article className="kpi-card">
            <div className="kpi-label" style={{ display: "flex", alignItems: "center" }}>
              Tổng CP sản xuất kỳ
              <HelpTooltip text="Tổng chi phí sản xuất ròng (TK 154) sau khi đã giảm trừ doanh thu thu hồi phụ phẩm cám dừa." />
            </div>
            <div className="kpi-value tabular-nums" style={{ color: "#0f172a" }}>
              {kpis ? `${(kpis.totalNetCost / 1000000).toFixed(1)} Tr` : "..."}
            </div>
            <div className="kpi-delta tabular-nums">
              Đã trừ {kpis ? (kpis.byproductRecoveryTotal / 1000000).toFixed(1) : 0} Tr thu hồi cám dừa
            </div>
          </article>

          <article className="kpi-card">
            <div className="kpi-label" style={{ display: "flex", alignItems: "center" }}>
              Sản lượng dầu thu hồi
              <HelpTooltip text="Tổng khối lượng dầu dừa thô & lọc thu hồi từ các mẻ ép trong kỳ (tỷ trọng chuẩn 0,915 kg/Lít)." />
            </div>
            <div className="kpi-value tabular-nums" style={{ color: "#0f7bbf" }}>
              {kpis ? `${kpis.totalCrudeOilKg.toLocaleString("vi-VN")} kg` : "..."}
            </div>
            <div className="kpi-delta tabular-nums">
              ~{kpis ? Math.round(kpis.totalCrudeOilLiters).toLocaleString("vi-VN") : 0} Lít dầu dừa
            </div>
          </article>

          <article className="kpi-card">
            <div className="kpi-label" style={{ display: "flex", alignItems: "center" }}>
              Tỷ lệ thu hồi dầu thô
              <HelpTooltip
                align="right"
                text="Tỷ lệ % dầu dừa thô thu hồi trên tổng khối lượng cơm dừa nguyên liệu đưa vào ép (định mức chuẩn xưởng: 20% – 23%)."
              />
            </div>
            <div className="kpi-value tabular-nums" style={{ color: "#16a34a" }}>
              {kpis ? `${kpis.oilYieldRateAvg}%` : "..."}
            </div>
            <div className="kpi-delta">Định mức chuẩn: 20 – 23%</div>
          </article>
        </div>

        {/* Canonical Panel Header + Segmented Mode Switcher */}
        <section className="panel" style={{ marginBottom: 16 }}>
          <div className="subsection" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 0, paddingBottom: 0, borderBottom: "none" }}>
            <h3 style={{ fontSize: 16, fontWeight: 700, margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
              <AppIcon name="Calculator" size={18} style={{ color: "var(--brand)" }} />
              {activeTab === "detail"
                ? "Cấu thành Giá thành Đơn vị (Từ Chứng từ Thật)"
                : activeTab === "batches"
                  ? "Chi phí theo Mẻ Ép & Sản lượng"
                  : activeTab === "pnl"
                    ? "Báo cáo Kết quả Kinh doanh (Lãi / Lỗ — P&L)"
                    : activeTab === "vat"
                      ? "Bảng kê Thuế GTGT Đầu vào – Đầu ra (NĐ 181/2025)"
                      : "Đóng gói Báo cáo & Xuất file (Export Package)"}
              <HelpTooltip
                align="left"
                title="Nguồn dữ liệu Single Source of Truth"
                text="Chi phí và doanh thu được tổng hợp trực tiếp 100% từ chứng từ kế toán thật (PNK/HDM/HDB) trong kỳ lọc; sản lượng dầu (kg/Lít) lấy từ nhật ký mẻ ép."
              />
            </h3>

            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <div style={{ display: "flex", gap: 4, background: "#f1f5f9", padding: 4, borderRadius: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className={`button ${activeTab === "detail" ? "primary" : ""}`}
                  style={{ fontSize: 12.5, padding: "6px 10px", border: activeTab === "detail" ? undefined : "1px solid transparent", background: activeTab === "detail" ? undefined : "transparent" }}
                  onClick={() => setActiveTab("detail")}
                >
                  <AppIcon name="BarChart3" size={14} />
                  Giá thành
                </button>
                <button
                  type="button"
                  className={`button ${activeTab === "batches" ? "primary" : ""}`}
                  style={{ fontSize: 12.5, padding: "6px 10px", border: activeTab === "batches" ? undefined : "1px solid transparent", background: activeTab === "batches" ? undefined : "transparent" }}
                  onClick={() => setActiveTab("batches")}
                >
                  <AppIcon name="Cog" size={14} />
                  Theo Mẻ Ép
                </button>
                <button
                  type="button"
                  className={`button ${activeTab === "pnl" ? "primary" : ""}`}
                  style={{ fontSize: 12.5, padding: "6px 10px", border: activeTab === "pnl" ? undefined : "1px solid transparent", background: activeTab === "pnl" ? undefined : "transparent" }}
                  onClick={() => setActiveTab("pnl")}
                >
                  <AppIcon name="TrendingUp" size={14} />
                  Lãi/Lỗ (P&amp;L)
                </button>
                <button
                  type="button"
                  className={`button ${activeTab === "vat" ? "primary" : ""}`}
                  style={{ fontSize: 12.5, padding: "6px 10px", border: activeTab === "vat" ? undefined : "1px solid transparent", background: activeTab === "vat" ? undefined : "transparent" }}
                  onClick={() => setActiveTab("vat")}
                >
                  <AppIcon name="FileText" size={14} />
                  Thuế GTGT
                </button>
                <button
                  type="button"
                  className={`button ${activeTab === "export" ? "primary" : ""}`}
                  style={{ fontSize: 12.5, padding: "6px 10px", border: activeTab === "export" ? undefined : "1px solid transparent", background: activeTab === "export" ? undefined : "transparent" }}
                  onClick={() => setActiveTab("export")}
                >
                  <AppIcon name="Package" size={14} />
                  Đóng gói
                </button>
              </div>
              {activeTab === "detail" && (
                <button type="button" className="button" onClick={exportCostSheetCsv} style={{ fontSize: 13 }}>
                  <AppIcon name="Download" size={14} />
                  Xuất CSV
                </button>
              )}
              {(activeTab === "pnl" || activeTab === "vat") && (
                <button type="button" className="button primary" onClick={openFinancialReportModal} style={{ fontSize: 12.5 }}>
                  <AppIcon name="Printer" size={14} />
                  Xem Mẫu B 02 – DN (TT200)
                </button>
              )}
            </div>
          </div>
        </section>

        {/* TAB 1: Bảng tính Giá thành Chi tiết */}
        {activeTab === "detail" && (
          <div style={{ display: "grid", gap: 16 }}>
            {/* Table of cost elements */}
            <section className="panel" style={{ padding: 0, overflow: "hidden" }}>
              <div className="table-scroll">
                <table className="data-table compact tabular-nums" style={{ width: "100%" }}>
                  <thead>
                    <tr>
                      <th style={{ width: 80 }}>Mã CP</th>
                      <th>Khoản mục chi phí</th>
                      <th style={{ width: 110 }}>Phân loại</th>
                      <th className="text-right" style={{ width: 140 }}>Chi phí thực tế</th>
                      <th className="text-right" style={{ width: 130 }}>Thực tế / kg dầu</th>
                      <th className="text-right" style={{ width: 130 }}>Mục tiêu / kg dầu</th>
                      <th className="text-right" style={{ width: 120 }}>Chênh lệch</th>
                      <th style={{ width: 90 }}>Đánh giá</th>
                      <th>Ghi chú & Định mức</th>
                    </tr>
                  </thead>
                  <tbody>
                    {costElements.map((el) => {
                      const delta = el.unitRate - el.targetUnitRate;
                      const isGood = el.category === "CREDIT_REDUCTION" ? delta <= 0 : delta <= 0;
                      return (
                        <tr key={el.id} style={{ background: el.category === "CREDIT_REDUCTION" ? "#fafffd" : undefined }}>
                          <td className="font-mono" style={{ fontWeight: 700, color: "var(--muted)" }}>{el.code}</td>
                          <td style={{ fontWeight: 600 }}>{el.name}</td>
                          <td>
                            <span
                              style={{
                                display: "inline-block",
                                padding: "2px 6px",
                                borderRadius: 4,
                                fontSize: 11,
                                fontWeight: 700,
                                background: el.category === "RAW_MATERIAL" ? "#fef3c7" : el.category === "PROCESSING" ? "#e0f2fe" : el.category === "CREDIT_REDUCTION" ? "#dcfce7" : "#f1f5f9",
                                color: el.category === "RAW_MATERIAL" ? "#92400e" : el.category === "PROCESSING" ? "#0369a1" : el.category === "CREDIT_REDUCTION" ? "#166534" : "#475569"
                              }}
                            >
                              {el.category === "RAW_MATERIAL" ? "Nguyên liệu" : el.category === "PROCESSING" ? "CP Vận hành" : el.category === "CREDIT_REDUCTION" ? "Giảm trừ" : "CP Phát sinh"}
                            </span>
                          </td>
                          <td className="text-right" style={{ fontWeight: 700, color: el.actualAmount < 0 ? "#166534" : "var(--ink)" }}>
                            {el.actualAmount.toLocaleString("vi-VN")} đ
                          </td>
                          <td className="text-right" style={{ fontWeight: 700, color: el.unitRate < 0 ? "#166534" : "#0f7bbf" }}>
                            {el.unitRate.toLocaleString("vi-VN")} đ
                          </td>
                          <td className="text-right" style={{ color: "var(--muted)" }}>
                            {el.targetUnitRate.toLocaleString("vi-VN")} đ
                          </td>
                          <td className="text-right" style={{ fontWeight: 700, color: isGood ? "#166534" : "#d94b35" }}>
                            {delta > 0 ? `+${delta.toLocaleString("vi-VN")}` : `${delta.toLocaleString("vi-VN")}`} đ
                          </td>
                          <td>
                            <span
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 4,
                                padding: "2px 6px",
                                borderRadius: 4,
                                fontSize: 11,
                                fontWeight: 700,
                                background: isGood ? "#dcfce7" : "#fee2e2",
                                color: isGood ? "#166534" : "#b91c1c"
                              }}
                            >
                              {isGood ? (
                                <>
                                  <AppIcon name="CheckCircle2" size={13} />
                                  Tốt
                                </>
                              ) : (
                                <>
                                  <AppIcon name="ArrowUp" size={13} />
                                  Vượt
                                </>
                              )}
                            </span>
                          </td>
                          <td style={{ fontSize: 12, color: "var(--muted)" }}>{el.note}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr style={{ background: "#f0fdf4", fontWeight: 800, fontSize: 13 }}>
                      <td colSpan={3}>TỔNG GIÁ THÀNH ĐƠN VỊ THỰC TẾ</td>
                      <td className="text-right" style={{ color: "#166534" }}>
                        {kpis ? `${kpis.totalNetCost.toLocaleString("vi-VN")} đ` : "..."}
                      </td>
                      <td className="text-right" style={{ color: "#166534", fontSize: 14 }}>
                        {kpis ? `${kpis.unitCostPerKg.toLocaleString("vi-VN")} đ` : "..."}
                      </td>
                      <td className="text-right" style={{ color: "var(--muted)" }}>
                        {kpis ? `${kpis.targetUnitCost.toLocaleString("vi-VN")} đ` : "..."}
                      </td>
                      <td className="text-right" style={{ color: kpis && kpis.unitCostVariance <= 0 ? "#166534" : "#d94b35" }}>
                        {kpis ? (kpis.unitCostVariance > 0 ? `+${kpis.unitCostVariance.toLocaleString("vi-VN")}` : `${kpis.unitCostVariance.toLocaleString("vi-VN")}`) : 0} đ
                      </td>
                      <td>
                        <span style={{ color: "#166534", fontWeight: 800 }}>ĐẠT CHUẨN</span>
                      </td>
                      <td style={{ fontSize: 12, color: "#166534" }}>
                        Sản lượng xuất xưởng: {kpis?.totalCrudeOilKg.toLocaleString("vi-VN")} kg
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* TAB 2: Phân bổ theo Mẻ Ép & Chi phí Kỳ */}
        {activeTab === "batches" && (
          <div style={{ display: "grid", gap: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong style={{ fontSize: 14, color: "var(--ink)" }}>
                DANH SÁCH MẺ ÉP & GIÁ THÀNH ĐƠN VỊ TỪNG MẺ
              </strong>
              <button type="button" className="button" onClick={exportBatchesCsv}>
                <AppIcon name="FileText" />
                Xuất DS Mẻ (CSV)
              </button>
            </div>

            <div className="table-card">
              <div className="table-scroll">
                <table className="data-table compact tabular-nums" style={{ width: "100%" }}>
                  <thead>
                    <tr>
                      <th style={{ width: 110 }}>Mã Mẻ</th>
                      <th style={{ width: 95 }}>Ngày Ép</th>
                      <th>Thương lái cung cấp</th>
                      <th className="text-right" style={{ width: 110 }}>Cơm dừa ép (kg)</th>
                      <th className="text-right" style={{ width: 110 }}>Dầu thô (kg)</th>
                      <th className="text-right" style={{ width: 110 }}>Dầu thô (Lít)</th>
                      <th className="text-right" style={{ width: 100 }}>Thu hồi (%)</th>
                      <th className="text-right" style={{ width: 120 }}>CP Cơm dừa</th>
                      <th className="text-right" style={{ width: 120 }}>CP Ép/Lọc</th>
                      <th className="text-right" style={{ width: 130 }}>Tổng chi phí</th>
                      <th className="text-right" style={{ width: 120 }}>Giá thành / kg</th>
                    </tr>
                  </thead>
                  <tbody>
                    {batches.map((b) => (
                      <tr key={b.id}>
                        <td className="font-mono" style={{ fontWeight: 700, color: "#0f7bbf" }}>{b.batchCode}</td>
                        <td>{b.batchDate}</td>
                        <td style={{ fontWeight: 600 }}>{b.supplierName}</td>
                        <td className="text-right">{b.rawMaterialKg.toLocaleString("vi-VN")}</td>
                        <td className="text-right" style={{ fontWeight: 700, color: "#15936b" }}>{b.crudeOilKg.toLocaleString("vi-VN")}</td>
                        <td className="text-right">{Math.round(b.crudeOilLiters).toLocaleString("vi-VN")}</td>
                        <td className="text-right" style={{ fontWeight: 700, color: b.oilYieldRate >= 21 ? "#15936b" : "#c77d14" }}>
                          {b.oilYieldRate}%
                        </td>
                        <td className="text-right">{b.rawMaterialCost.toLocaleString("vi-VN")} đ</td>
                        <td className="text-right">{b.processingCost.toLocaleString("vi-VN")} đ</td>
                        <td className="text-right" style={{ fontWeight: 700 }}>{b.totalCost.toLocaleString("vi-VN")} đ</td>
                        <td className="text-right" style={{ fontWeight: 800, color: b.unitCostPerKg <= 21500 ? "#15936b" : "#d94b35" }}>
                          {b.unitCostPerKg.toLocaleString("vi-VN")} đ
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: Đóng gói Báo cáo & Xuất file (Export Package) */}
        {/* TAB: P&L (Báo cáo Kết quả Kinh doanh) */}
        {activeTab === "pnl" && pnl && (
          <div className="panel" style={{ padding: 0, overflow: "hidden" }}>
            <div style={{ padding: "14px 18px", borderBottom: "1px solid var(--line)", background: "#f8faf9", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
              <div>
                <strong style={{ fontSize: 14, color: "var(--ink)" }}>BÁO CÁO KẾT QUẢ HOẠT ĐỘNG KINH DOANH (P&amp;L — KỲ {period})</strong>
                <div style={{ fontSize: 12, color: "var(--muted)" }}>
                  Tổng hợp từ chứng từ Đầu ra (HDB), Đầu vào (PNK/HDM) và Khấu hao TSCĐ ({pnl.depreciationMonths} tháng)
                </div>
              </div>
              <span style={{ background: pnl.ebt >= 0 ? "#ecfdf5" : "#fef2f2", color: pnl.ebt >= 0 ? "#065f46" : "#b91c1c", padding: "6px 12px", borderRadius: 6, fontWeight: 800, fontSize: 13 }}>
                Biên lợi nhuận ròng: {pnl.netMarginPct}%
              </span>
            </div>
            <div className="table-scroll">
              <table className="data-table compact tabular-nums" style={{ width: "100%" }}>
                <thead>
                  <tr>
                    <th>CHỈ TIÊU KẾ TOÁN</th>
                    <th>NGUỒN DỮ LIỆU</th>
                    <th style={{ textAlign: "right" }}>SẢN LƯỢNG / CƠ SỞ</th>
                    <th style={{ textAlign: "right" }}>GIÁ TRỊ (VNĐ)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td style={{ fontWeight: 600 }}>1. Doanh thu Dầu dừa thô</td>
                    <td>Hóa đơn Đầu ra (HDB — CRUDE_OIL)</td>
                    <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{pnl.crudeOilKgSold.toLocaleString("vi-VN")} kg</td>
                    <td style={{ textAlign: "right", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{pnl.crudeOilRevenue.toLocaleString("vi-VN")} ₫</td>
                  </tr>
                  <tr>
                    <td style={{ fontWeight: 600 }}>2. Doanh thu Dầu dừa tinh lọc</td>
                    <td>Hóa đơn Đầu ra (HDB — FILTERED_OIL)</td>
                    <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{pnl.filteredOilKgSold.toLocaleString("vi-VN")} kg</td>
                    <td style={{ textAlign: "right", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{pnl.filteredOilRevenue.toLocaleString("vi-VN")} ₫</td>
                  </tr>
                  <tr>
                    <td style={{ fontWeight: 600 }}>3. Doanh thu Cám dừa (Phụ phẩm)</td>
                    <td>Hóa đơn Đầu ra (HDB — MEAL_*)</td>
                    <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{pnl.byproductKgSold.toLocaleString("vi-VN")} kg</td>
                    <td style={{ textAlign: "right", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{pnl.byproductRevenue.toLocaleString("vi-VN")} ₫</td>
                  </tr>
                  <tr style={{ background: "#f0f9ff", fontWeight: 800 }}>
                    <td colSpan={3} style={{ color: "#0369a1" }}>A. TỔNG DOANH THU THUẦN (CHƯA VAT)</td>
                    <td style={{ textAlign: "right", color: "#0369a1", fontVariantNumeric: "tabular-nums" }}>{pnl.totalRevenue.toLocaleString("vi-VN")} ₫</td>
                  </tr>
                  <tr>
                    <td style={{ fontWeight: 600 }}>4. Chi phí Nguyên liệu cơm dừa</td>
                    <td>Phiếu cân thu mua (PNK — RAW_MATERIAL)</td>
                    <td style={{ textAlign: "right", color: "#64748b" }}>TK 152 / 621</td>
                    <td style={{ textAlign: "right", color: "#b91c1c", fontVariantNumeric: "tabular-nums" }}>−{pnl.rawMaterialCost.toLocaleString("vi-VN")} ₫</td>
                  </tr>
                  <tr>
                    <td style={{ fontWeight: 600 }}>5. Chi phí Công đoạn Ép &amp; Lọc</td>
                    <td>Hóa đơn Đầu vào (PROCESSING: EP + LOC)</td>
                    <td style={{ textAlign: "right", color: "#64748b" }}>TK 154</td>
                    <td style={{ textAlign: "right", color: "#b91c1c", fontVariantNumeric: "tabular-nums" }}>−{pnl.processingCostTotal.toLocaleString("vi-VN")} ₫</td>
                  </tr>
                  <tr style={{ background: "#f8fafc", fontWeight: 700 }}>
                    <td colSpan={3}>B. LỢI NHUẬN GỘP SẢN XUẤT (A − 4 − 5)</td>
                    <td style={{ textAlign: "right", color: "#0f766e", fontVariantNumeric: "tabular-nums" }}>{pnl.grossProfit.toLocaleString("vi-VN")} ₫</td>
                  </tr>
                  <tr>
                    <td style={{ fontWeight: 600 }}>6. Chi phí Vận hành chung &amp; Quản lý xưởng</td>
                    <td>Hóa đơn Đầu vào (OVERHEAD)</td>
                    <td style={{ textAlign: "right", color: "#64748b" }}>TK 642</td>
                    <td style={{ textAlign: "right", color: "#b91c1c", fontVariantNumeric: "tabular-nums" }}>−{pnl.overheadCost.toLocaleString("vi-VN")} ₫</td>
                  </tr>
                  <tr style={{ background: "#f8fafc", fontWeight: 700 }}>
                    <td colSpan={3}>C. LỢI NHUẬN TRƯỚC KHẤU HAO (EBITDA)</td>
                    <td style={{ textAlign: "right", color: "#0f766e", fontVariantNumeric: "tabular-nums" }}>{pnl.ebitda.toLocaleString("vi-VN")} ₫</td>
                  </tr>
                  <tr>
                    <td style={{ fontWeight: 600 }}>7. Khấu hao TSCĐ phân bổ trong kỳ</td>
                    <td>Danh mục TSCĐ (fixed_assets)</td>
                    <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                      {pnl.monthlyDepreciation.toLocaleString("vi-VN")} ₫ × {pnl.depreciationMonths} tháng
                    </td>
                    <td style={{ textAlign: "right", color: "#b91c1c", fontVariantNumeric: "tabular-nums" }}>−{pnl.periodDepreciation.toLocaleString("vi-VN")} ₫</td>
                  </tr>
                  <tr style={{ background: "#ecfdf5", fontWeight: 800, fontSize: 14 }}>
                    <td colSpan={3} style={{ color: "#065f46" }}>D. LỢI NHUẬN TRƯỚC THUẾ TNDN (EBT)</td>
                    <td style={{ textAlign: "right", color: pnl.ebt >= 0 ? "#065f46" : "#b91c1c", fontVariantNumeric: "tabular-nums" }}>
                      {pnl.ebt.toLocaleString("vi-VN")} ₫
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB: THUẾ GTGT (VAT Đầu vào / Đầu ra) */}
        {activeTab === "vat" && vatSummary && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div className="panel" style={{ padding: 0, overflow: "hidden" }}>
              <div style={{ padding: "14px 18px", borderBottom: "1px solid var(--line)", background: "#f8faf9", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                <div>
                  <strong style={{ fontSize: 14, color: "var(--ink)" }}>TỔNG HỢP NGHĨA VỤ THUẾ GTGT — KỲ {period}</strong>
                  <div style={{ fontSize: 12, color: "var(--muted)" }}>
                    Kiểm soát điều kiện khấu trừ VAT đầu vào theo Điều 26 NĐ 181/2025/NĐ-CP (HĐ ≥ 5.000.000 đ phải có Báo nợ NH / UNC)
                  </div>
                </div>
                <span style={{ background: vatSummary.netVatPayable > 0 ? "#fef3c7" : "#ecfdf5", color: vatSummary.netVatPayable > 0 ? "#92400e" : "#065f46", padding: "6px 12px", borderRadius: 6, fontWeight: 800, fontSize: 13 }}>
                  {vatSummary.netVatPayable >= 0 ? "Dự kiến phải nộp NSNN" : "Được khấu trừ chuyển kỳ sau"}
                </span>
              </div>
              <div className="table-scroll">
                <table className="data-table compact tabular-nums" style={{ width: "100%" }}>
                  <thead>
                    <tr>
                      <th>CHỈ TIÊU THUẾ GTGT</th>
                      <th style={{ textAlign: "right" }}>SỐ HÓA ĐƠN</th>
                      <th style={{ textAlign: "right" }}>GIÁ TRỊ CHƯA THUẾ</th>
                      <th style={{ textAlign: "right" }}>TIỀN THUẾ GTGT (VNĐ)</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td style={{ fontWeight: 700, color: "#0369a1" }}>1. Thuế GTGT Đầu ra phải nộp (TK 3331)</td>
                      <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{vatSummary.outputVatCount} HĐ</td>
                      <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{vatSummary.outputVatSubtotal.toLocaleString("vi-VN")} ₫</td>
                      <td style={{ textAlign: "right", fontWeight: 800, color: "#0369a1", fontVariantNumeric: "tabular-nums" }}>{vatSummary.outputVatTotal.toLocaleString("vi-VN")} ₫</td>
                    </tr>
                    <tr>
                      <td style={{ fontWeight: 600 }}>2. Tổng Thuế GTGT Đầu vào phát sinh (TK 1331)</td>
                      <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{vatSummary.inputVatCount} HĐ</td>
                      <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{vatSummary.inputVatSubtotal.toLocaleString("vi-VN")} ₫</td>
                      <td style={{ textAlign: "right", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{vatSummary.inputVatTotal.toLocaleString("vi-VN")} ₫</td>
                    </tr>
                    <tr>
                      <td style={{ paddingLeft: 28, color: "#065f46", fontWeight: 600 }}>
                        • Đủ điều kiện khấu trừ (HĐ &lt; 5Tr hoặc đã có UNC Báo nợ)
                      </td>
                      <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                        {vatSummary.inputVatCount - vatSummary.inputVatPendingCount} HĐ
                      </td>
                      <td style={{ textAlign: "right", color: "#64748b" }}>Hợp lệ thuế</td>
                      <td style={{ textAlign: "right", fontWeight: 800, color: "#15936b", fontVariantNumeric: "tabular-nums" }}>
                        −{vatSummary.inputVatEligible.toLocaleString("vi-VN")} ₫
                      </td>
                    </tr>
                    <tr>
                      <td style={{ paddingLeft: 28, color: "#b91c1c", fontWeight: 600 }}>
                        • Chưa đủ điều kiện khấu trừ (HĐ ≥ 5Tr chưa có UNC ngân hàng)
                      </td>
                      <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                        {vatSummary.inputVatPendingCount} HĐ
                      </td>
                      <td style={{ textAlign: "right", color: "#b91c1c" }}>Cần bổ sung UNC</td>
                      <td style={{ textAlign: "right", fontWeight: 700, color: "#b91c1c", fontVariantNumeric: "tabular-nums" }}>
                        {vatSummary.inputVatPendingUnc.toLocaleString("vi-VN")} ₫
                      </td>
                    </tr>
                    <tr style={{ background: "#ecfdf5", fontWeight: 800, fontSize: 14 }}>
                      <td colSpan={3} style={{ color: "#065f46" }}>
                        3. THUẾ GTGT DỰ KIẾN PHẢI NỘP / KHẤU TRỪ CHUYỂN KỲ SAU (1 − 2a)
                      </td>
                      <td style={{ textAlign: "right", color: vatSummary.netVatPayable >= 0 ? "#b45309" : "#065f46", fontVariantNumeric: "tabular-nums" }}>
                        {vatSummary.netVatPayable.toLocaleString("vi-VN")} ₫
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {vatSummary.inputVatPendingList.length > 0 && (
              <div className="panel" style={{ padding: 0, overflow: "hidden", borderColor: "#fde68a" }}>
                <div style={{ padding: "12px 18px", background: "#fffbeb", borderBottom: "1px solid #fde68a", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                  <strong style={{ fontSize: 13.5, color: "#92400e" }}>
                    Cảnh báo {vatSummary.inputVatPendingList.length} Hóa đơn VAT Đầu vào ≥ 5 triệu chưa có chứng từ UNC (Báo nợ NH)
                  </strong>
                  <a href="/modules/receivables" className="button primary" style={{ fontSize: 12, padding: "5px 10px" }}>
                    Đi thanh toán UNC tại Công nợ →
                  </a>
                </div>
                <div className="table-scroll">
                  <table className="data-table compact tabular-nums" style={{ width: "100%" }}>
                    <thead>
                      <tr>
                        <th>SỐ HÓA ĐƠN</th>
                        <th>NGÀY HĐ</th>
                        <th>NHÀ CUNG CẤP</th>
                        <th>MST</th>
                        <th style={{ textAlign: "right" }}>TIỀN THUẾ VAT TREO</th>
                        <th style={{ textAlign: "right" }}>TỔNG THANH TOÁN</th>
                      </tr>
                    </thead>
                    <tbody>
                      {vatSummary.inputVatPendingList.map((inv) => (
                        <tr key={inv.id}>
                          <td style={{ fontWeight: 700, fontFamily: "monospace" }}>{inv.voucherNo}</td>
                          <td>{inv.voucherDate}</td>
                          <td>{inv.supplierName}</td>
                          <td style={{ fontFamily: "monospace", fontSize: 12 }}>{inv.taxCode || "—"}</td>
                          <td style={{ textAlign: "right", fontWeight: 700, color: "#b91c1c", fontVariantNumeric: "tabular-nums" }}>
                            {inv.vatAmount.toLocaleString("vi-VN")} ₫
                          </td>
                          <td style={{ textAlign: "right", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
                            {inv.totalAmount.toLocaleString("vi-VN")} ₫
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === "export" && (
          <div style={{ display: "grid", gap: 16 }}>
            {/* Action Banner */}
            <div
              style={{
                background: "var(--banner-bg)",
                borderRadius: 8,
                padding: "20px 24px",
                color: "#ffffff",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                boxShadow: "0 6px 20px rgba(11, 63, 52, 0.25)"
              }}
            >
              <div>
                <h3 style={{ margin: "0 0 6px", fontSize: 18, color: "#ffffff", display: "flex", alignItems: "center", gap: 8 }}>
                  <AppIcon name="Package" size={20} />
                  Đóng Gói Bộ Báo Cáo Tài Chính &amp; Quản Trị Giá Thành
                </h3>
                <p style={{ margin: 0, color: "#d1fae5", fontSize: 13 }}>
                  Tự động tổng hợp Bảng tính giá thành + Bảng kê HĐ Mua vào (Phiếu cân) + Bảng kê HĐ Bán ra + Xếp hạng thương lái gửi Kế toán Công ty mẹ.
                </p>
              </div>
              <button
                type="button"
                className="button primary"
                style={{ background: "#ffffff", color: "#065f46", fontWeight: 800, padding: "10px 20px", border: "none", display: "inline-flex", alignItems: "center", gap: 6 }}
                onClick={handleExportPackage}
              >
                <AppIcon name="Zap" size={16} />
                Tạo Gói Đóng Gói Kỳ Này
              </button>
            </div>

            {exportMessage && (
              <div style={{ background: "#f0fdf4", border: "1px solid #86efac", borderRadius: 6, padding: "10px 14px", color: "#166534", fontSize: 13, fontWeight: 700, display: "flex", alignItems: "center", gap: 8 }}>
                <AppIcon name="CheckCircle2" size={16} />
                {exportMessage}
              </div>
            )}

            {/* Quick Export Downloads Grid */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 12 }}>
              <div className="card" style={{ padding: 16, border: "1px solid var(--line)" }}>
                <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 8 }}>
                  <AppIcon name="Calculator" />
                  <strong style={{ fontSize: 14 }}>1. Bảng tính Giá thành Chi tiết</strong>
                </div>
                <p style={{ fontSize: 12, color: "var(--muted)", margin: "0 0 12px" }}>
                  Phân rã chi phí nguyên liệu, điện, màng lọc, bảo trì và thu hồi bã dừa theo từng kg dầu.
                </p>
                <button type="button" className="button" style={{ width: "100%", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6 }} onClick={exportCostSheetCsv}>
                  <AppIcon name="Download" size={15} />
                  Tải Bảng tính (.CSV)
                </button>
              </div>

              <div className="card" style={{ padding: 16, border: "1px solid var(--line)" }}>
                <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 8 }}>
                  <AppIcon name="ShoppingCart" />
                  <strong style={{ fontSize: 14 }}>2. Bảng kê Thu mua & Phiếu Cân</strong>
                </div>
                <p style={{ fontSize: 12, color: "var(--muted)", margin: "0 0 12px" }}>
                  Bảng kê chi tiết từng xe thu mua cơm dừa từ thương lái (biển số xe, số cân, thành tiền).
                </p>
                <a className="button" style={{ width: "100%", textAlign: "center", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6 }} href="/modules/purchasing">
                  <AppIcon name="Search" size={15} />
                  Mở Hóa đơn Mua vào
                </a>
              </div>

              <div className="card" style={{ padding: 16, border: "1px solid var(--line)" }}>
                <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 8 }}>
                  <AppIcon name="TrendingUp" />
                  <strong style={{ fontSize: 14 }}>3. Bảng kê Xuất bán Dầu dừa</strong>
                </div>
                <p style={{ fontSize: 12, color: "var(--muted)", margin: "0 0 12px" }}>
                  Bảng kê hóa đơn GTGT và phiếu xuất bán dầu dừa thô, bã dừa kèm tình trạng thu tiền.
                </p>
                <a className="button" style={{ width: "100%", textAlign: "center", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6 }} href="/modules/sales">
                  <AppIcon name="Search" size={15} />
                  Mở Hóa đơn Bán ra
                </a>
              </div>

              <div className="card" style={{ padding: 16, border: "1px solid var(--line)" }}>
                <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 8 }}>
                  <AppIcon name="Warehouse" />
                  <strong style={{ fontSize: 14 }}>4. Báo cáo Hiệu suất Mẻ Ép</strong>
                </div>
                <p style={{ fontSize: 12, color: "var(--muted)", margin: "0 0 12px" }}>
                  Đo lường định mức thu hồi dầu và xếp hạng chất lượng cơm dừa từng thương lái.
                </p>
                <button type="button" className="button" style={{ width: "100%", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6 }} onClick={exportBatchesCsv}>
                  <AppIcon name="Download" size={15} />
                  Tải DS Mẻ Ép (.CSV)
                </button>
              </div>
            </div>

            {/* Audit Package Preview if generated */}
            {exportData && (
              <div className="table-card" style={{ marginTop: 12 }}>
                <div style={{ padding: "12px 16px", borderBottom: "1px solid var(--line)", background: "#f8faf9", display: "flex", justifyContent: "space-between" }}>
                  <div>
                    <strong style={{ fontSize: 14, color: "var(--ink)" }}>BẢN TÓM TẮT ĐÓNG GÓI CHỨNG TỪ GỬI CÔNG TY MẸ</strong>
                    <div style={{ fontSize: 12, color: "var(--muted)" }}>
                      Thời điểm tạo: {new Date(exportData.exportTimestamp).toLocaleString("vi-VN")} | Đơn vị: {exportData.workshop.name}
                    </div>
                  </div>
                  <span style={{ background: "#dcfce7", color: "#166534", padding: "4px 8px", borderRadius: 4, fontWeight: 700, fontSize: 12, display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <AppIcon name="Check" size={14} />
                    Sẵn sàng nộp
                  </span>
                </div>
                <div style={{ padding: 16 }}>
                  <div className="modal-grid-2" style={{ gap: 16 }}>
                    <div>
                      <h4 style={{ margin: "0 0 8px", color: "var(--brand-strong)", fontSize: 13 }}>THÔNG TIN ĐƠN VỊ & QUẢN ĐỐC</h4>
                      <p style={{ margin: "2px 0", fontSize: 12 }}><strong>Đơn vị:</strong> {exportData.workshop.name}</p>
                      <p style={{ margin: "2px 0", fontSize: 12 }}><strong>Mã số thuế:</strong> {exportData.workshop.taxCode}</p>
                      <p style={{ margin: "2px 0", fontSize: 12 }}><strong>Địa chỉ xưởng:</strong> {exportData.workshop.address}</p>
                      <p style={{ margin: "2px 0", fontSize: 12 }}><strong>Quản đốc phê duyệt:</strong> {exportData.workshop.manager}</p>
                    </div>
                    <div>
                      <h4 style={{ margin: "0 0 8px", color: "var(--brand-strong)", fontSize: 13 }}>TỔNG HỢP SỐ LIỆU KỲ BÁO CÁO ({exportData.period || period})</h4>
                      <p style={{ margin: "2px 0", fontSize: 12 }}><strong>Tổng sản lượng dầu thô:</strong> {exportData.summary.totalCrudeOilKg.toLocaleString("vi-VN")} kg ({Math.round(exportData.summary.totalCrudeOilLiters).toLocaleString("vi-VN")} Lít) • Thu hồi {exportData.summary.oilYieldRateAvg}%</p>
                      <p style={{ margin: "2px 0", fontSize: 12 }}><strong>Giá thành 1 kg dầu dừa:</strong> <span style={{ color: "#15936b", fontWeight: 800 }}>{exportData.summary.unitCostPerKg.toLocaleString("vi-VN")} đ</span> (Tổng CP ròng: {exportData.summary.totalNetCost.toLocaleString("vi-VN")} đ)</p>
                      {exportData.pnl && (
                        <p style={{ margin: "2px 0", fontSize: 12 }}><strong>Doanh thu thuần / Lãi trước thuế (EBT):</strong> {exportData.pnl.totalRevenue.toLocaleString("vi-VN")} đ / <span style={{ color: "#065f46", fontWeight: 800 }}>{exportData.pnl.ebt.toLocaleString("vi-VN")} đ ({exportData.pnl.netMarginPct}%)</span></p>
                      )}
                      {exportData.vatSummary && (
                        <p style={{ margin: "2px 0", fontSize: 12 }}><strong>Thuế GTGT dự kiến phải nộp:</strong> <span style={{ color: "#b45309", fontWeight: 800 }}>{exportData.vatSummary.netVatPayable.toLocaleString("vi-VN")} đ</span> ({exportData.vatSummary.inputVatPendingCount} HĐ VAT ≥ 5Tr chưa có UNC)</p>
                      )}
                    </div>
                  </div>

                  {/* Thanh thao tác Xem / In / Tải Báo cáo Tài chính */}
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--line)" }}>
                    <button type="button" className="button primary" onClick={openFinancialReportModal} style={{ fontSize: 12.5 }}>
                      <AppIcon name="Printer" size={14} />
                      Xem &amp; In Báo cáo Tài chính (A4)
                    </button>
                    <button type="button" className="button" onClick={exportPnlAndVatCsv} style={{ fontSize: 12.5 }}>
                      <AppIcon name="Download" size={14} />
                      Tải Báo cáo Lãi/Lỗ &amp; VAT (.CSV)
                    </button>
                    <button type="button" className="button" onClick={downloadExportPackageJson} style={{ fontSize: 12.5 }}>
                      <AppIcon name="FileText" size={14} />
                      Tải Gói Dữ liệu (.JSON)
                    </button>
                    <button type="button" className="button" onClick={() => setActiveTab("pnl")} style={{ fontSize: 12.5 }}>
                      <AppIcon name="TrendingUp" size={14} />
                      Xem chi tiết Lãi/Lỗ (P&amp;L)
                    </button>
                    <button type="button" className="button" onClick={() => setActiveTab("vat")} style={{ fontSize: 12.5 }}>
                      <AppIcon name="FileText" size={14} />
                      Xem Bảng kê Thuế GTGT
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      <FinancialReportPrintModal data={reportModalData} onClose={() => setReportModalData(null)} />
    </AppShell>
  );
}
