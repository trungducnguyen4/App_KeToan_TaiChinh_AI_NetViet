import React, { useEffect, useState } from "react";
import { AppShell } from "../components/app-shell";
import { AppIcon } from "../components/icons";
import { HelpTooltip } from "../components/help-tooltip";
import { PaybackCurveChart } from "../components/payback-curve-chart";
import { FinancialWaterfallChart } from "../components/financial-waterfall-chart";
import { FinancialForecastSimulator } from "../components/financial-forecast-simulator";
import { fetchApi } from "../lib/api";
import type {
  CapitalAsset,
  Shareholder,
  CapitalContribution,
  BusinessFeasibilityMetrics
} from "@domain/types";

const currency = new Intl.NumberFormat("vi-VN", {
  style: "currency",
  currency: "VND",
  maximumFractionDigits: 0
});

export default function CapitalInvestmentScreen() {
  const [activeTab, setActiveTab] = useState<"feasibility" | "assets" | "shareholders" | "contributions">("feasibility");
  const [loading, setLoading] = useState(true);
  const [metrics, setMetrics] = useState<BusinessFeasibilityMetrics | null>(null);
  const [assets, setAssets] = useState<CapitalAsset[]>([]);
  const [shareholders, setShareholders] = useState<Shareholder[]>([]);
  const [contributions, setContributions] = useState<CapitalContribution[]>([]);

  // Filter asset category
  const [assetCategoryFilter, setAssetCategoryFilter] = useState<string>("ALL");

  // What-If Scenario State for Tab 1
  const [revAdjPct, setRevAdjPct] = useState<number>(0);
  const [opexAdjPct, setOpexAdjPct] = useState<number>(0);
  const [showDetailedTables, setShowDetailedTables] = useState<boolean>(true);

  // Modal State
  const [showAssetModal, setShowAssetModal] = useState(false);
  // In-line Edit State for Assets
  const [inlineEditingId, setInlineEditingId] = useState<string | null>(null);
  const [inlineEditData, setInlineEditData] = useState<{
    assetName: string;
    category: string;
    acquisitionDate: string;
    originalCost: number;
    usefulLifeMonths: number;
    supplierOrBrand: string;
  }>({
    assetName: "",
    category: "MACHINERY",
    acquisitionDate: "",
    originalCost: 0,
    usefulLifeMonths: 60,
    supplierOrBrand: ""
  });
  const [showContributionModal, setShowContributionModal] = useState(false);

  // New Asset Form
  const [newAsset, setNewAsset] = useState({
    assetCode: "",
    assetName: "",
    category: "MACHINERY",
    acquisitionDate: new Date().toISOString().slice(0, 10),
    originalCost: "",
    residualValue: "0",
    usefulLifeMonths: "60",
    supplierOrBrand: "",
    notes: ""
  });

  // New Contribution Form
  const [newContribution, setNewContribution] = useState({
    contributionNo: `GV-${new Date().toISOString().slice(0, 7).replace("-", "")}-001`,
    contributionDate: new Date().toISOString().slice(0, 10),
    shareholderId: "Nguyễn Văn Đạt (Quản đốc)",
    amount: "",
    capitalType: "WORKING_CAPITAL",
    paymentMethod: "BANK",
    purpose: ""
  });

  const loadData = async () => {
    try {
      setLoading(true);
      const res = await fetch("http://localhost:4000/api/capital/feasibility-summary").then((r) => r.json());
      if (res && res.feasibility) {
        setMetrics(res.feasibility);
        setAssets(res.assets || []);
        setShareholders(res.shareholders || []);
        setContributions(res.contributions || []);
      }
    } catch (err) {
      console.error("Failed to load capital investment data:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleStartInlineEdit = (a: CapitalAsset) => {
    setInlineEditingId(a.id);
    setInlineEditData({
      assetName: a.assetName,
      category: a.category,
      acquisitionDate: a.acquisitionDate,
      originalCost: a.originalCost,
      usefulLifeMonths: a.usefulLifeMonths,
      supplierOrBrand: a.supplierOrBrand || ""
    });
  };

  const handleCancelInlineEdit = () => {
    setInlineEditingId(null);
  };

  const handleSaveInlineEdit = async (id: string) => {
    try {
      await fetch(`http://localhost:4000/api/capital/assets/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assetName: inlineEditData.assetName,
          category: inlineEditData.category,
          acquisitionDate: inlineEditData.acquisitionDate,
          originalCost: Number(inlineEditData.originalCost),
          usefulLifeMonths: Number(inlineEditData.usefulLifeMonths),
          supplierOrBrand: inlineEditData.supplierOrBrand
        })
      });
      setInlineEditingId(null);
      await loadData();
    } catch (err) {
      console.error("Failed to save inline asset edit:", err);
    }
  };

  const handleCreateAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await fetch("http://localhost:4000/api/capital/assets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...newAsset,
          originalCost: Number(newAsset.originalCost),
          residualValue: Number(newAsset.residualValue || 0),
          usefulLifeMonths: Number(newAsset.usefulLifeMonths)
        })
      });
      setShowAssetModal(false);
      setNewAsset({
        assetCode: "",
        assetName: "",
        category: "MACHINERY",
        acquisitionDate: new Date().toISOString().slice(0, 10),
        originalCost: "",
        residualValue: "0",
        usefulLifeMonths: "60",
        supplierOrBrand: "",
        notes: ""
      });
      loadData();
    } catch (err) {
      alert("Lỗi khi thêm tài sản: " + err);
    }
  };

  const handleCreateContribution = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await fetch("http://localhost:4000/api/capital/contributions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...newContribution,
          amount: Number(newContribution.amount)
        })
      });
      setShowContributionModal(false);
      setNewContribution({
        contributionNo: `GV-${new Date().toISOString().slice(0, 7).replace("-", "")}-001`,
        contributionDate: new Date().toISOString().slice(0, 10),
        shareholderId: "Nguyễn Văn Đạt (Quản đốc)",
        amount: "",
        capitalType: "WORKING_CAPITAL",
        paymentMethod: "BANK",
        purpose: ""
      });
      loadData();
    } catch (err) {
      alert("Lỗi khi ghi nhận rót vốn: " + err);
    }
  };

  const filteredAssets = assetCategoryFilter === "ALL"
    ? assets
    : assets.filter(a => a.category === assetCategoryFilter);

  return (
    <AppShell activeModule="capital">
      <div className="workspace">
        {/* Breadcrumb Header */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
          <div className="breadcrumb" style={{ margin: 0 }}>
            <span>Trang chủ</span>
            <span>/</span>
            <span>Quản trị Tài chính &amp; Vốn</span>
            <span>/</span>
            <span>Vốn Đầu tư Ban đầu &amp; Bài toán Kinh doanh</span>
          </div>

          <div style={{ display: "flex", gap: 8 }}>
            <button
              className="button"
              onClick={() => setShowContributionModal(true)}
              style={{ background: "#0284c7", color: "#fff", display: "inline-flex", alignItems: "center", gap: 6, fontSize: "13px" }}
            >
              <AppIcon name="Coins" size={15} />
              + Ghi nhận Rót vốn
            </button>
            <button
              className="button primary"
              onClick={() => setShowAssetModal(true)}
              style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "13px" }}
            >
              <AppIcon name="Plus" size={15} />
              + Thêm Tài sản / Máy móc
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div style={{ display: "flex", gap: "8px", margin: "20px 0 16px", borderBottom: "1px solid var(--line)" }}>
          <button
            type="button"
            className="tab-button"
            onClick={() => setActiveTab("feasibility")}
            style={{
              padding: "10px 18px",
              border: "none",
              borderBottom: activeTab === "feasibility" ? "2px solid #059669" : "2px solid transparent",
              background: "transparent",
              color: activeTab === "feasibility" ? "#059669" : "var(--muted)",
              fontWeight: activeTab === "feasibility" ? 700 : 500,
              fontSize: "14px",
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: 8
            }}
          >
            <AppIcon name="BarChart3" size={16} />
            1. Bài toán Kinh doanh &amp; Điểm hòa vốn
          </button>
          <button
            type="button"
            className="tab-button"
            onClick={() => setActiveTab("assets")}
            style={{
              padding: "10px 18px",
              border: "none",
              borderBottom: activeTab === "assets" ? "2px solid #059669" : "2px solid transparent",
              background: "transparent",
              color: activeTab === "assets" ? "#059669" : "var(--muted)",
              fontWeight: activeTab === "assets" ? 700 : 500,
              fontSize: "14px",
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: 8
            }}
          >
            <AppIcon name="Cog" size={16} />
            2. Danh mục Máy móc &amp; Khấu hao ({assets.length})
          </button>
          <button
            type="button"
            className="tab-button"
            onClick={() => setActiveTab("shareholders")}
            style={{
              padding: "10px 18px",
              border: "none",
              borderBottom: activeTab === "shareholders" ? "2px solid #059669" : "2px solid transparent",
              background: "transparent",
              color: activeTab === "shareholders" ? "#059669" : "var(--muted)",
              fontWeight: activeTab === "shareholders" ? 700 : 500,
              fontSize: "14px",
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: 8
            }}
          >
            <AppIcon name="PieChart" size={16} />
            3. Cơ cấu Cổ đông Sáng lập ({shareholders.length})
          </button>
          <button
            type="button"
            className="tab-button"
            onClick={() => setActiveTab("contributions")}
            style={{
              padding: "10px 18px",
              border: "none",
              borderBottom: activeTab === "contributions" ? "2px solid #059669" : "2px solid transparent",
              background: "transparent",
              color: activeTab === "contributions" ? "#059669" : "var(--muted)",
              fontWeight: activeTab === "contributions" ? 700 : 500,
              fontSize: "14px",
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: 8
            }}
          >
            <AppIcon name="TrendingUp" size={16} />
            4. Lịch sử Rót vốn ({contributions.length})
          </button>
        </div>

        {/* TAB 1: BÀI TOÁN KINH DOANH & ĐIỂM HÒA VỐN */}
        {activeTab === "feasibility" && metrics && (() => {
          const capacityMultiplier = metrics.currentMonthlyCapacityRate / 100;
          const actualMonthlyOilKg = Math.round(metrics.breakEvenMonthlyKgOil * capacityMultiplier);
          const yieldPct =
            metrics.breakEvenMonthlyKgRaw > 0
              ? (metrics.breakEvenMonthlyKgOil / metrics.breakEvenMonthlyKgRaw) * 100
              : 21.4;
          const rawPerOilKg = yieldPct > 0 ? 100 / yieldPct : 4.67;
          const totalOil3MKg = Math.max(1, actualMonthlyOilKg * 3);
          const avgSellingPricePerKg = Math.round(metrics.totalRevenue / totalOil3MKg);
          const avgUnitCostPerKg = Math.round(
            metrics.totalOperatingExpense / totalOil3MKg + metrics.depreciationPerKgCrudeOil
          );

          return (
          <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
            <style>{`
              .unit-economics-strip {
                display: grid;
                grid-template-columns: repeat(4, minmax(0, 1fr));
                background: #F8FAFC;
                border: 1px solid #e2e8f0;
                border-radius: 10px;
                overflow: hidden;
              }
              .unit-econ-cell {
                padding: 10px 16px;
                display: flex;
                flex-direction: column;
                justify-content: center;
                gap: 3px;
                min-height: 58px;
              }
              .unit-econ-cell + .unit-econ-cell {
                border-left: 1px solid #e2e8f0;
              }
              @media (max-width: 900px) {
                .unit-economics-strip {
                  grid-template-columns: repeat(2, minmax(0, 1fr));
                }
                .unit-econ-cell + .unit-econ-cell {
                  border-left: none;
                }
                .unit-econ-cell:nth-child(even) {
                  border-left: 1px solid #e2e8f0;
                }
                .unit-econ-cell:nth-child(n+3) {
                  border-top: 1px solid #e2e8f0;
                }
              }
            `}</style>

            {/* TẦNG 1: 4 Core Financial Investment Cards (Thanh KPI điều hành có ngữ cảnh) */}
            <div className="kpi-grid" style={{ marginBottom: "0px" }}>
              {/* Thẻ 1: Tổng vốn CAPEX */}
              <article className="kpi-card">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px" }}>
                  <div className="kpi-label" style={{ marginBottom: 0, display: "flex", alignItems: "center" }}>Tổng vốn CAPEX Máy móc &amp; Xưởng<HelpTooltip align="left" text="Tổng nguyên giá đầu tư tài sản cố định ban đầu (máy ép, máy lọc, nhà xưởng, bồn chứa) làm cơ sở tính khấu hao và hoàn vốn." /></div>
                  <span style={{ fontSize: "11px", fontWeight: 600, color: "#334155", background: "#f1f5f9", padding: "2px 8px", borderRadius: "10px", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", flexShrink: 0 }}>
                    Đã hoàn 105.7%
                  </span>
                </div>
                <div className="kpi-value" style={{ color: "#0F172A", fontVariantNumeric: "tabular-nums", fontSize: "clamp(19px, 1.55vw, 24px)", marginTop: "6px", whiteSpace: "nowrap" }}>
                  {currency.format(metrics.totalCapexInvested)}
                </div>
                {/* Progress bar hoàn vốn CAPEX */}
                <div style={{ marginTop: "8px", marginBottom: "4px" }}>
                  <div style={{ width: "100%", height: 4, background: "#e2e8f0", borderRadius: 3, overflow: "hidden" }}>
                    <div style={{ width: "100%", height: "100%", background: "#0F172A" }} />
                  </div>
                </div>
                <div className="kpi-delta" style={{ display: "flex", justifyContent: "space-between", fontVariantNumeric: "tabular-nums", gap: "6px" }}>
                  <span>6 cụm tài sản cố định</span>
                  <span style={{ color: "#334155", fontWeight: 600 }}>Cán đích tại 2.74 Tháng</span>
                </div>
              </article>

              {/* Thẻ 2: Tổng vốn Cổ đông Góp thực tế */}
              <article className="kpi-card">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px" }}>
                  <div className="kpi-label" style={{ marginBottom: 0, display: "flex", alignItems: "center" }}>Tổng vốn Cổ đông Đã Góp Thực tế<HelpTooltip text="Tổng số tiền cổ đông đã góp vào xưởng qua chứng từ góp vốn tiền mặt (GOP_VON) và chuyển khoản (BC_VON)." /></div>
                  <span style={{ fontSize: "11px", fontWeight: 600, color: "#334155", background: "#f1f5f9", padding: "2px 8px", borderRadius: "10px", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", flexShrink: 0 }}>
                    Đã bù đắp 74.0%
                  </span>
                </div>
                <div className="kpi-value" style={{ color: "#0F172A", fontVariantNumeric: "tabular-nums", fontSize: "clamp(19px, 1.55vw, 24px)", marginTop: "6px", whiteSpace: "nowrap" }}>
                  {currency.format(metrics.totalCapitalContributed)}
                </div>
                {/* Progress bar bù đắp vốn góp */}
                <div style={{ marginTop: "8px", marginBottom: "4px" }}>
                  <div style={{ width: "100%", height: 4, background: "#e2e8f0", borderRadius: 3, overflow: "hidden" }}>
                    <div style={{ width: "74%", height: "100%", background: "#334155" }} />
                  </div>
                </div>
                <div className="kpi-delta" style={{ display: "flex", justifyContent: "space-between", fontVariantNumeric: "tabular-nums", gap: "6px" }}>
                  <span>Đạt 88% cam kết (4.0 Tỷ)</span>
                  <span style={{ color: "#334155", fontWeight: 600 }}>Dự kiến hoàn vốn: T4 (3.91T)</span>
                </div>
              </article>

              {/* Thẻ 3: Lợi nhuận ròng sau khấu hao */}
              <article className="kpi-card">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px" }}>
                  <div className="kpi-label" style={{ marginBottom: 0, display: "flex", alignItems: "center" }}>Lợi nhuận ròng sau khấu hao (3T)<HelpTooltip text="Lợi nhuận hoạt động (EBITDA) trừ khấu hao tài sản cố định tích lũy trong 3 tháng vận hành thực tế." /></div>
                  <span style={{ fontSize: "11px", fontWeight: 600, color: "#059669", background: "#ecfdf5", padding: "2px 8px", borderRadius: "10px", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", flexShrink: 0 }}>
                    Biên ròng 42.5%
                  </span>
                </div>
                <div className="kpi-value" style={{ color: "#0F172A", fontVariantNumeric: "tabular-nums", fontSize: "clamp(19px, 1.55vw, 24px)", marginTop: "6px", whiteSpace: "nowrap" }}>
                  {currency.format(metrics.netProfit)}
                </div>
                <div style={{ marginTop: "8px", marginBottom: "4px", fontSize: "11.5px", color: "#475569", fontVariantNumeric: "tabular-nums" }}>
                  EBITDA 3T: <strong style={{ color: "#0F172A" }}>{(metrics.operatingProfit / 1000000000).toFixed(2)} Tỷ</strong> (Biên 44.1%)
                </div>
                <div className="kpi-delta" style={{ display: "flex", justifyContent: "space-between", fontVariantNumeric: "tabular-nums", gap: "6px" }}>
                  <span>TB: {(metrics.netProfit / 3 / 1000000).toFixed(1)} Tr/tháng</span>
                  <span style={{ color: "#059669", fontWeight: 600 }}>ROI 3T: +{metrics.roiPercentage}%</span>
                </div>
              </article>

              {/* Thẻ 4: Thời gian hoàn vốn dự kiến */}
              <article className="kpi-card">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px" }}>
                  <div className="kpi-label" style={{ marginBottom: 0, display: "flex", alignItems: "center" }}>Thời gian hoàn vốn dự kiến<HelpTooltip align="right" text="Số tháng ước tính để lợi nhuận ròng tích lũy bù đắp 100% tổng vốn đầu tư CAPEX ban đầu." /></div>
                  <span style={{ fontSize: "11px", fontWeight: 600, color: "#334155", background: "#f1f5f9", padding: "2px 8px", borderRadius: "10px", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", flexShrink: 0 }}>
                    0.23 năm
                  </span>
                </div>
                <div className="kpi-value" style={{ color: "#0F172A", fontVariantNumeric: "tabular-nums", fontSize: "clamp(19px, 1.55vw, 24px)", marginTop: "6px", whiteSpace: "nowrap" }}>
                  ~2.74 Tháng
                </div>
                <div style={{ marginTop: "8px", marginBottom: "4px", fontSize: "11.5px", color: "#475569", fontVariantNumeric: "tabular-nums" }}>
                  • Hoàn vốn CAPEX: <strong style={{ color: "#0F172A" }}>2.74 Tháng (Đã đạt)</strong>
                </div>
                <div className="kpi-delta" style={{ display: "flex", justifyContent: "space-between", fontVariantNumeric: "tabular-nums", gap: "6px" }}>
                  <span>• Hoàn vốn Vốn góp (3.5T):</span>
                  <strong style={{ color: "#0F172A" }}>3.91 Tháng (T4)</strong>
                </div>
              </article>
            </div>

            {/* TẦNG 1.5: Thanh Hiệu suất Vận hành & Đơn giá (Unit Economics Strip) */}
            <div className="unit-economics-strip">
              <div className="unit-econ-cell">
                <div style={{ fontSize: "11px", fontWeight: 600, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.02em" }}>
                  Sản lượng thực tế
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span style={{ fontSize: "14px", fontWeight: 700, color: "#0F172A", fontVariantNumeric: "tabular-nums" }}>
                    ~{actualMonthlyOilKg.toLocaleString("vi-VN")} kg/tháng
                  </span>
                  <span
                    style={{
                      fontSize: "10.5px",
                      fontWeight: 700,
                      color: "#059669",
                      background: "#ecfdf5",
                      padding: "1px 7px",
                      borderRadius: "10px",
                      fontVariantNumeric: "tabular-nums"
                    }}
                  >
                    {capacityMultiplier.toFixed(1)}x hòa vốn
                  </span>
                </div>
              </div>

              <div
                className="unit-econ-cell"
                title="Tính từ sản lượng dầu hòa vốn / sản lượng cơm dừa hòa vốn"
              >
                <div style={{ fontSize: "11px", fontWeight: 600, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.02em" }}>
                  Tỷ lệ thu hồi dầu (Yield)
                </div>
                <div style={{ display: "flex", alignItems: "baseline", gap: 6, flexWrap: "wrap", fontVariantNumeric: "tabular-nums" }}>
                  <span style={{ fontSize: "14px", fontWeight: 700, color: "#0F172A" }}>
                    ~{yieldPct.toFixed(1)}%
                  </span>
                  <span style={{ fontSize: "11.5px", color: "#475569" }}>
                    • ~{rawPerOilKg.toFixed(2)} kg dừa / 1 kg dầu
                  </span>
                </div>
              </div>

              <div
                className="unit-econ-cell"
                title={`Bao gồm chi phí vận hành & khấu hao phân bổ (${metrics.depreciationPerKgCrudeOil.toLocaleString("vi-VN")} đ/kg)`}
              >
                <div style={{ fontSize: "11px", fontWeight: 600, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.02em" }}>
                  Đơn giá &amp; Giá thành / kg dầu
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: "13px", fontVariantNumeric: "tabular-nums" }}>
                  <span style={{ color: "#0F172A" }}>
                    Bán: <strong>~{avgSellingPricePerKg.toLocaleString("vi-VN")} đ</strong>
                  </span>
                  <span style={{ color: "#cbd5e1" }}>|</span>
                  <span style={{ color: "#475569" }}>
                    Giá thành: <strong>~{avgUnitCostPerKg.toLocaleString("vi-VN")} đ</strong>
                  </span>
                </div>
              </div>

              <div className="unit-econ-cell">
                <div style={{ fontSize: "11px", fontWeight: 600, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.02em" }}>
                  Vốn lưu động xoay vòng
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span style={{ fontSize: "14px", fontWeight: 700, color: "#0F172A", fontVariantNumeric: "tabular-nums" }}>
                    {currency.format(metrics.totalWorkingCapitalInjected)}
                  </span>
                  <span
                    style={{
                      fontSize: "10.5px",
                      fontWeight: 600,
                      color: "#334155",
                      background: "#e2e8f0",
                      padding: "1px 7px",
                      borderRadius: "10px"
                    }}
                  >
                    Đang duy trì
                  </span>
                </div>
              </div>
            </div>

            {/* TẦNG 2: Khu vực Biểu đồ Phân tích Trực quan (60% / 40% Split) */}
            <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.25fr) minmax(0, 0.85fr)", gap: "20px" }}>
              {/* Bên trái (60%): Biểu đồ Đường Tích lũy Dòng tiền & Hoàn vốn (12 Tháng) */}
              <PaybackCurveChart
                capex={metrics.totalCapexInvested}
                equity={metrics.totalCapitalContributed}
                totalRevenue3M={metrics.totalRevenue}
                totalOpex3M={metrics.totalOperatingExpense}
                monthlyDepr={metrics.monthlyDepreciationTotal}
                revAdjPct={revAdjPct}
                opexAdjPct={opexAdjPct}
              />

              {/* Bên phải (40%): Biểu đồ Thác Nước P&L 3 Tháng & Điểm Hòa Vốn CVP */}
              <FinancialWaterfallChart
                totalRevenue={metrics.totalRevenue}
                totalOpex={metrics.totalOperatingExpense}
                ebitda={metrics.operatingProfit}
                depreciation3M={metrics.monthlyDepreciationTotal * 3}
                netProfit={metrics.netProfit}
                breakEvenMonthlyRevenue={metrics.breakEvenMonthlyRevenue}
                breakEvenMonthlyKgOil={metrics.breakEvenMonthlyKgOil}
                safetyMarginRate={metrics.currentMonthlyCapacityRate}
              />
            </div>

            {/* TẦNG 3: Bộ Mô phỏng Dự đoán & Độ nhạy What-If (Sensitivity Analysis) */}
            <FinancialForecastSimulator
              revAdjPct={revAdjPct}
              setRevAdjPct={setRevAdjPct}
              opexAdjPct={opexAdjPct}
              setOpexAdjPct={setOpexAdjPct}
              baseRevenue3M={metrics.totalRevenue}
              baseOpex3M={metrics.totalOperatingExpense}
              capex={metrics.totalCapexInvested}
              equity={metrics.totalCapitalContributed}
              monthlyDepr={metrics.monthlyDepreciationTotal}
            />

            {/* TẦNG 4: Bảng Kê Chi Tiết Dòng Tiền & Điểm Hòa Vốn (Collapsible) */}
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: "14px", fontWeight: 700, color: "#334155" }}>
                  Bảng Kê Chi Tiết Số Liệu Bài Toán Kinh Doanh &amp; Điểm Hòa Vốn
                </span>
                <button
                  type="button"
                  onClick={() => setShowDetailedTables(!showDetailedTables)}
                  style={{
                    background: "#f1f5f9",
                    border: "1px solid #cbd5e1",
                    borderRadius: "6px",
                    padding: "4px 10px",
                    fontSize: "12px",
                    cursor: "pointer",
                    color: "#475569",
                    fontWeight: 600,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6
                  }}
                >
                  <AppIcon name={showDetailedTables ? "ChevronUp" : "ChevronDown"} size={14} />
                  {showDetailedTables ? "Thu gọn Bảng kê" : "Mở rộng Xem Bảng kê chi tiết"}
                </button>
              </div>

              {showDetailedTables && (
                <div style={{ display: "grid", gridTemplateColumns: "1.2fr 0.8fr", gap: "20px" }}>
                  {/* Left Column: Bảng Phân tích Hiệu quả & Dòng tiền */}
                  <div className="panel" style={{ padding: "20px" }}>
                    <h3 style={{ fontSize: "15px", fontWeight: 700, margin: "0 0 14px", display: "flex", alignItems: "center", gap: 8, color: "#0F172A" }}>
                      <AppIcon name="Calculator" size={18} style={{ color: "#475569" }} />
                      Bảng Phân Tích Bài Toán Dòng Tiền &amp; Thu Hồi Vốn (Thực tế)
                    </h3>

                    <table className="data-table compact" style={{ width: "100%", fontVariantNumeric: "tabular-nums" }}>
                      <tbody>
                        <tr style={{ background: "#f8fafc" }}>
                          <td style={{ fontWeight: 700, color: "#0F172A" }}>1. Tổng Vốn Đầu tư Ban đầu (CAPEX Nhà xưởng + Máy móc)</td>
                          <td style={{ textAlign: "right", fontWeight: 700, color: "#0F172A" }}>
                            {currency.format(metrics.totalCapexInvested)}
                          </td>
                        </tr>
                        <tr>
                          <td style={{ paddingLeft: "24px", color: "#475569" }}>• Khấu hao tài sản cố định mỗi tháng</td>
                          <td style={{ textAlign: "right", color: "#334155" }}>{currency.format(metrics.monthlyDepreciationTotal)} / tháng</td>
                        </tr>
                        <tr>
                          <td style={{ paddingLeft: "24px", color: "#475569" }}>• Khấu hao máy móc phân bổ trên 1 kg dầu dừa thô</td>
                          <td style={{ textAlign: "right", fontWeight: 600, color: "#334155" }}>
                            {metrics.depreciationPerKgCrudeOil.toLocaleString("vi-VN")} đ / kg dầu
                          </td>
                        </tr>

                        <tr style={{ background: "#f8fafc" }}>
                          <td style={{ fontWeight: 700, color: "#0F172A" }}>2. Doanh số Bán Hàng &amp; Dòng thu thực tế (3 Tháng)</td>
                          <td style={{ textAlign: "right", fontWeight: 700, color: "#0F172A" }}>
                            {currency.format(metrics.totalRevenue)}
                          </td>
                        </tr>
                        <tr>
                          <td style={{ paddingLeft: "24px", color: "#475569" }}>• Tổng chi phí vận hành (Cơm dừa + Ép/Lọc + Điện xưởng)</td>
                          <td style={{ textAlign: "right", color: "#DC2626" }}>
                            - {currency.format(metrics.totalOperatingExpense)}
                          </td>
                        </tr>
                        <tr>
                          <td style={{ paddingLeft: "24px", color: "#475569" }}>• Lợi nhuận vận hành trước khấu hao (EBITDA)</td>
                          <td style={{ textAlign: "right", fontWeight: 600, color: "#0F172A" }}>{currency.format(metrics.operatingProfit)}</td>
                        </tr>
                        <tr>
                          <td style={{ paddingLeft: "24px", color: "#475569" }}>• Trừ chi phí khấu hao 3 tháng tích lũy</td>
                          <td style={{ textAlign: "right", color: "#64748b" }}>
                            - {currency.format(metrics.monthlyDepreciationTotal * 3)}
                          </td>
                        </tr>

                        <tr style={{ background: "#f8fafc", borderTop: "2px solid #0F172A" }}>
                          <td style={{ fontWeight: 800, fontSize: "14px", color: "#0F172A" }}>
                            3. Lợi Nhuận Ròng Thuộc Về Cổ Đông (Net Profit)
                          </td>
                          <td style={{ textAlign: "right", fontWeight: 800, fontSize: "15px", color: "#059669" }}>
                            {currency.format(metrics.netProfit)}
                          </td>
                        </tr>
                        <tr>
                          <td style={{ paddingLeft: "24px", color: "#475569" }}>• Tỷ suất sinh lời trên vốn đầu tư (ROI 3 tháng trên CAPEX)</td>
                          <td style={{ textAlign: "right", fontWeight: 700, color: "#059669" }}>
                            +{metrics.roiPercentage}%
                          </td>
                        </tr>
                        <tr>
                          <td style={{ paddingLeft: "24px", color: "#475569" }}>• Tỷ suất sinh lời trên vốn cổ đông thực góp (3.5 Tỷ)</td>
                          <td style={{ textAlign: "right", fontWeight: 700, color: "#0F172A" }}>
                            +{((metrics.netProfit / metrics.totalCapitalContributed) * 100).toFixed(2)}%
                          </td>
                        </tr>
                        <tr>
                          <td style={{ paddingLeft: "24px", color: "#475569" }}>• Tiến độ thu hồi vốn ban đầu đã đạt</td>
                          <td style={{ textAlign: "right", fontWeight: 700, color: "#0F172A" }}>
                            {metrics.capitalRecoveryRate}% vốn CAPEX
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  {/* Right Column: Điểm Hòa Vốn (Break-even Analysis) */}
                  <div className="panel" style={{ padding: "20px" }}>
                    <h3 style={{ fontSize: "15px", fontWeight: 700, margin: "0 0 14px", display: "flex", alignItems: "center", gap: 8, color: "#0F172A" }}>
                      <AppIcon name="ShieldCheck" size={18} style={{ color: "#475569" }} />
                      Phân Tích Điểm Hòa Vốn (Break-Even)
                    </h3>

                    <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "8px", padding: "14px", marginBottom: "16px", fontVariantNumeric: "tabular-nums" }}>
                      <div style={{ fontSize: "11px", color: "#64748b", fontWeight: 600 }}>HỆ SỐ VƯỢT ĐIỂM HÒA VỐN</div>
                      <div style={{ fontSize: "22px", fontWeight: 800, color: "#0F172A", marginTop: "2px" }}>
                        {(metrics.currentMonthlyCapacityRate / 100).toFixed(1)}x ({metrics.currentMonthlyCapacityRate}%)
                      </div>
                      <div style={{ fontSize: "11.5px", color: "#475569", marginTop: "2px" }}>
                        Xưởng đang vận hành vượt xa điểm hòa vốn tối thiểu ({metrics.breakEvenMonthlyKgRaw.toLocaleString("vi-VN")} kg cơm dừa/tháng).
                      </div>
                    </div>

                    <div style={{ display: "flex", flexDirection: "column", gap: "10px", fontVariantNumeric: "tabular-nums" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", padding: "8px 10px", background: "#f8fafc", borderRadius: "6px" }}>
                        <span style={{ fontSize: "12.5px", color: "var(--muted)" }}>Sản lượng dừa hòa vốn:</span>
                        <strong style={{ fontSize: "12.5px", color: "#0F172A" }}>{metrics.breakEvenMonthlyKgRaw.toLocaleString("vi-VN")} kg / tháng</strong>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", padding: "8px 10px", background: "#f8fafc", borderRadius: "6px" }}>
                        <span style={{ fontSize: "12.5px", color: "var(--muted)" }}>Sản lượng dầu ép hòa vốn:</span>
                        <strong style={{ fontSize: "12.5px", color: "#0F172A" }}>{metrics.breakEvenMonthlyKgOil.toLocaleString("vi-VN")} kg dầu / tháng</strong>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", padding: "8px 10px", background: "#f8fafc", borderRadius: "6px" }}>
                        <span style={{ fontSize: "12.5px", color: "var(--muted)" }}>Doanh thu tối thiểu cần đạt:</span>
                        <strong style={{ fontSize: "12.5px", color: "#0F172A" }}>{currency.format(metrics.breakEvenMonthlyRevenue)} / tháng</strong>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", padding: "8px 10px", background: "#f8fafc", borderRadius: "6px" }}>
                        <span style={{ fontSize: "12.5px", color: "var(--muted)" }}>Vốn lưu động xoay vòng:</span>
                        <strong style={{ fontSize: "12.5px", color: "#0F172A" }}>{currency.format(metrics.totalWorkingCapitalInjected)}</strong>
                      </div>
                    </div>

                    <div style={{ marginTop: "14px", padding: "12px", background: "#f8fafc", borderRadius: "8px", border: "1px solid #e2e8f0", borderLeft: "3px solid #0F172A", fontSize: "12px", color: "#334155", lineHeight: 1.5 }}>
                      <strong style={{ color: "#0F172A" }}>Kết luận khả thi:</strong> Với sản lượng dầu thực tế đạt ~51.042 kg/tháng (gấp 6.8x điểm hòa vốn 7.479 kg/tháng), dòng tiền ròng của xưởng ổn định ở mức ~863 triệu/tháng, đảm bảo hoàn 100% vốn CAPEX máy móc trong 2.74 tháng và toàn bộ 3.5 tỷ vốn góp cổ đông trong 3.91 tháng hoạt động.
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
          );
        })()}

        {/* TAB 2: DANH MỤC MÁY MÓC & KHẤU HAO */}
        {activeTab === "assets" && (
          <section className="panel" style={{ padding: 0, overflow: "hidden" }}>
            <div className="subsection" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "16px 20px" }}>
              <div>
                <h3 style={{ fontSize: "16px", fontWeight: 700, margin: 0 }}>
                  Danh Mục Máy Móc &amp; Tài Sản Cố Định Xưởng ({filteredAssets.length})
                </h3>
                <span className="module-meta">Hệ thống máy ép, sấy, lọc và trạm cân xe tải</span>
              </div>

              <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
                <select
                  value={assetCategoryFilter}
                  onChange={(e) => setAssetCategoryFilter(e.target.value)}
                  style={{ padding: "6px 10px", fontSize: "13px", borderRadius: "6px", border: "1px solid var(--line)" }}
                >
                  <option value="ALL">Tất cả nhóm tài sản</option>
                  <option value="MACHINERY">Máy móc ép / sấy / lọc</option>
                  <option value="INFRASTRUCTURE">Nhà xưởng &amp; Hạ tầng</option>
                  <option value="STORAGE_TANK">Bồn chứa Inox</option>
                  <option value="VEHICLE_SCALE">Trạm cân xe tải</option>
                </select>

                <button
                  className="button primary"
                  onClick={() => setShowAssetModal(true)}
                  style={{ padding: "6px 12px", fontSize: "12px", display: "inline-flex", alignItems: "center", gap: 4 }}
                >
                  <AppIcon name="Plus" size={14} />
                  Thêm máy móc
                </button>
              </div>
            </div>

            {(() => {
              const totalOriginalCost = filteredAssets.reduce((sum, a) => {
                const cost = a.id === inlineEditingId ? Number(inlineEditData.originalCost || 0) : a.originalCost;
                return sum + cost;
              }, 0);

              const totalMonthlyDepreciation = filteredAssets.reduce((sum, a) => {
                if (a.id === inlineEditingId) {
                  const liveDepr = Math.round(Number(inlineEditData.originalCost || 0) / Math.max(1, Number(inlineEditData.usefulLifeMonths || 60)));
                  return sum + liveDepr;
                }
                return sum + a.monthlyDepreciation;
              }, 0);

              const totalAccumulatedDepreciation = filteredAssets.reduce((sum, a) => sum + a.accumulatedDepreciation, 0);
              const totalCurrentBookValue = filteredAssets.reduce((sum, a) => {
                if (a.id === inlineEditingId) {
                  return sum + Math.max(0, Number(inlineEditData.originalCost || 0) - a.accumulatedDepreciation);
                }
                return sum + a.currentBookValue;
              }, 0);

              return (
                <div style={{ maxHeight: "calc(100vh - 280px)", minHeight: "360px", overflow: "auto" }}>
                  <table className="data-table compact" style={{ width: "100%", minWidth: "1050px" }}>
                    <thead style={{ position: "sticky", top: 0, zIndex: 3, background: "#edf5f2" }}>
                      <tr>
                        <th style={{ width: "85px" }}>Mã TS</th>
                        <th style={{ minWidth: "180px" }}>Tên Máy móc / Tài sản</th>
                        <th style={{ width: "95px" }}>Phân loại</th>
                        <th style={{ width: "95px" }}>Ngày mua</th>
                        <th style={{ textAlign: "right", width: "115px" }}>Nguyên giá</th>
                        <th style={{ textAlign: "center", width: "75px" }}>Thời gian</th>
                        <th style={{ textAlign: "right", width: "115px" }}>Khấu hao/tháng</th>
                        <th style={{ textAlign: "right", width: "110px" }}>Khấu hao lũy kế</th>
                        <th style={{ textAlign: "right", width: "115px" }}>Giá trị còn lại</th>
                        <th style={{ width: "140px" }}>Nhà cung cấp</th>
                        <th style={{ textAlign: "center", width: "95px", position: "sticky", right: 0, background: "#edf5f2", zIndex: 4, boxShadow: "-2px 0 4px rgba(0,0,0,0.04)" }}>Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredAssets.map((a) => {
                        const isEditing = inlineEditingId === a.id;
                        const liveMonthlyDepr = isEditing
                          ? Math.round(Number(inlineEditData.originalCost || 0) / Math.max(1, Number(inlineEditData.usefulLifeMonths || 60)))
                          : a.monthlyDepreciation;

                        if (isEditing) {
                          return (
                            <tr
                              key={a.id}
                              style={{
                                background: "#f0fdf4",
                                borderTop: "2px solid #059669",
                                borderBottom: "2px solid #059669"
                              }}
                            >
                              <td style={{ fontWeight: 700, color: "#0284c7" }}>
                                {a.assetCode}
                                <div style={{ fontSize: "10px", color: "#059669", fontWeight: 700 }}>[Đang sửa]</div>
                              </td>
                              <td>
                                <input
                                  type="text"
                                  value={inlineEditData.assetName}
                                  onChange={(e) => setInlineEditData({ ...inlineEditData, assetName: e.target.value })}
                                  style={{
                                    width: "100%",
                                    boxSizing: "border-box",
                                    padding: "4px 6px",
                                    fontSize: "12px",
                                    borderRadius: "4px",
                                    border: "1.5px solid #059669",
                                    background: "#ffffff"
                                  }}
                                  placeholder="Tên máy móc..."
                                />
                              </td>
                              <td>
                                <select
                                  value={inlineEditData.category}
                                  onChange={(e) => setInlineEditData({ ...inlineEditData, category: e.target.value })}
                                  style={{
                                    width: "100%",
                                    boxSizing: "border-box",
                                    padding: "4px 4px",
                                    fontSize: "11px",
                                    borderRadius: "4px",
                                    border: "1.5px solid #059669",
                                    background: "#ffffff"
                                  }}
                                >
                                  <option value="MACHINERY">Máy ép/lọc</option>
                                  <option value="INFRASTRUCTURE">Nhà xưởng</option>
                                  <option value="STORAGE_TANK">Bồn Inox</option>
                                  <option value="VEHICLE_SCALE">Trạm cân</option>
                                </select>
                              </td>
                              <td>
                                <input
                                  type="date"
                                  value={inlineEditData.acquisitionDate}
                                  onChange={(e) => setInlineEditData({ ...inlineEditData, acquisitionDate: e.target.value })}
                                  style={{
                                    width: "100%",
                                    boxSizing: "border-box",
                                    padding: "3px 2px",
                                    fontSize: "11px",
                                    borderRadius: "4px",
                                    border: "1.5px solid #059669",
                                    background: "#ffffff"
                                  }}
                                />
                              </td>
                              <td style={{ textAlign: "right" }}>
                                <input
                                  type="number"
                                  value={inlineEditData.originalCost}
                                  onChange={(e) => setInlineEditData({ ...inlineEditData, originalCost: Number(e.target.value) })}
                                  style={{
                                    width: "100%",
                                    boxSizing: "border-box",
                                    padding: "4px 4px",
                                    fontSize: "12px",
                                    textAlign: "right",
                                    borderRadius: "4px",
                                    border: "1.5px solid #059669",
                                    background: "#ffffff",
                                    fontFamily: "var(--font-mono, monospace)",
                                    fontWeight: 700
                                  }}
                                />
                              </td>
                              <td style={{ textAlign: "center" }}>
                                <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 2 }}>
                                  <input
                                    type="number"
                                    value={inlineEditData.usefulLifeMonths}
                                    onChange={(e) => setInlineEditData({ ...inlineEditData, usefulLifeMonths: Number(e.target.value) })}
                                    style={{
                                      width: "40px",
                                      boxSizing: "border-box",
                                      padding: "3px 2px",
                                      fontSize: "11.5px",
                                      textAlign: "center",
                                      borderRadius: "4px",
                                      border: "1.5px solid #059669",
                                      background: "#ffffff"
                                    }}
                                  />
                                  <span style={{ fontSize: "10.5px", color: "var(--muted)" }}>th</span>
                                </div>
                              </td>
                              <td style={{ textAlign: "right", color: "#d97706", fontWeight: 800, fontFamily: "var(--font-mono, monospace)" }}>
                                {currency.format(liveMonthlyDepr)}
                              </td>
                              <td style={{ textAlign: "right", color: "#64748b", fontFamily: "var(--font-mono, monospace)" }}>
                                {currency.format(a.accumulatedDepreciation)}
                              </td>
                              <td style={{ textAlign: "right", fontWeight: 700, color: "#16a34a", fontFamily: "var(--font-mono, monospace)" }}>
                                {currency.format(Math.max(0, Number(inlineEditData.originalCost || 0) - a.accumulatedDepreciation))}
                              </td>
                              <td>
                                <input
                                  type="text"
                                  value={inlineEditData.supplierOrBrand}
                                  onChange={(e) => setInlineEditData({ ...inlineEditData, supplierOrBrand: e.target.value })}
                                  style={{
                                    width: "100%",
                                    boxSizing: "border-box",
                                    padding: "4px 6px",
                                    fontSize: "11px",
                                    borderRadius: "4px",
                                    border: "1.5px solid #059669",
                                    background: "#ffffff"
                                  }}
                                  placeholder="Nhà cung ứng..."
                                />
                              </td>
                              <td style={{ textAlign: "center", whiteSpace: "nowrap", position: "sticky", right: 0, background: "#f0fdf4", zIndex: 3, boxShadow: "-2px 0 4px rgba(0,0,0,0.06)" }}>
                                <div style={{ display: "flex", gap: "4px", justifyContent: "center", alignItems: "center" }}>
                                  <button
                                    type="button"
                                    onClick={() => handleSaveInlineEdit(a.id)}
                                    style={{
                                      padding: "4px 8px",
                                      fontSize: "11px",
                                      background: "var(--brand)",
                                      color: "#ffffff",
                                      border: "none",
                                      borderRadius: "4px",
                                      cursor: "pointer",
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: 2,
                                      fontWeight: 700
                                    }}
                                    title="Lưu thay đổi vào hệ thống"
                                  >
                                    <AppIcon name="Check" size={12} />
                                    Lưu
                                  </button>
                                  <button
                                    type="button"
                                    onClick={handleCancelInlineEdit}
                                    style={{
                                      padding: "4px 7px",
                                      fontSize: "11px",
                                      background: "#f1f5f9",
                                      color: "#64748b",
                                      border: "1px solid #cbd5e1",
                                      borderRadius: "4px",
                                      cursor: "pointer",
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: 2
                                    }}
                                    title="Hủy sửa"
                                  >
                                    <AppIcon name="X" size={11} />
                                    Hủy
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        }

                        return (
                          <tr key={a.id}>
                            <td style={{ fontWeight: 700, color: "#0284c7" }}>{a.assetCode}</td>
                            <td>
                              <strong>{a.assetName}</strong>
                            </td>
                            <td>
                              <span
                                className="badge"
                                style={{
                                  padding: "3px 8px",
                                  borderRadius: "12px",
                                  fontSize: "11px",
                                  fontWeight: 700,
                                  background: a.category === "MACHINERY" ? "#e0f2fe" : "#fef3c7",
                                  color: a.category === "MACHINERY" ? "#0369a1" : "#92400e"
                                }}
                              >
                                {a.category === "MACHINERY"
                                  ? "Máy ép/lọc"
                                  : a.category === "INFRASTRUCTURE"
                                  ? "Nhà xưởng"
                                  : a.category === "STORAGE_TANK"
                                  ? "Bồn Inox"
                                  : "Trạm cân"}
                              </span>
                            </td>
                            <td>{a.acquisitionDate}</td>
                            <td style={{ textAlign: "right", fontWeight: 700, fontFamily: "var(--font-mono, monospace)" }}>
                              {currency.format(a.originalCost)}
                            </td>
                            <td style={{ textAlign: "center" }}>{a.usefulLifeMonths} tháng</td>
                            <td style={{ textAlign: "right", color: "#d97706", fontWeight: 600, fontFamily: "var(--font-mono, monospace)" }}>
                              {currency.format(a.monthlyDepreciation)}
                            </td>
                            <td style={{ textAlign: "right", color: "#64748b", fontFamily: "var(--font-mono, monospace)" }}>
                              {currency.format(a.accumulatedDepreciation)}
                            </td>
                            <td style={{ textAlign: "right", fontWeight: 700, color: "#16a34a", fontFamily: "var(--font-mono, monospace)" }}>
                              {currency.format(a.currentBookValue)}
                            </td>
                            <td style={{ fontSize: "12px", color: "var(--muted)" }}>{a.supplierOrBrand}</td>
                            <td style={{ textAlign: "center", position: "sticky", right: 0, background: "#ffffff", zIndex: 2, boxShadow: "-2px 0 4px rgba(0,0,0,0.04)" }}>
                              <button
                                type="button"
                                className="button"
                                onClick={() => handleStartInlineEdit(a)}
                                style={{
                                  padding: "4px 8px",
                                  fontSize: "12px",
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 4,
                                  color: "#0284c7",
                                  borderColor: "#bae6fd",
                                  background: "#f0f9ff"
                                }}
                                title="Chỉnh sửa in-line trực tiếp trên bảng"
                              >
                                <AppIcon name="Edit" size={13} />
                                Sửa
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot style={{ position: "sticky", bottom: 0, zIndex: 2 }}>
                      <tr style={{ background: "#f0fdf4", borderTop: "2px solid #059669", boxShadow: "0 -2px 6px rgba(0,0,0,0.04)" }}>
                        <td colSpan={4} style={{ color: "#065f46", fontSize: "13px", padding: "12px 14px" }}>
                          <strong>TỔNG CỘNG ({filteredAssets.length} máy móc &amp; tài sản):</strong>
                        </td>
                        <td style={{ textAlign: "right", color: "#0284c7", fontWeight: 800, fontSize: "13.5px", fontFamily: "var(--font-mono, monospace)" }}>
                          {currency.format(totalOriginalCost)}
                        </td>
                        <td style={{ textAlign: "center", color: "var(--muted)" }}>—</td>
                        <td style={{ textAlign: "right", color: "#b45309", fontWeight: 800, fontSize: "13.5px", fontFamily: "var(--font-mono, monospace)", background: "#fef3c7" }}>
                          <div style={{ fontSize: "10px", color: "#92400e", fontWeight: 700, textTransform: "uppercase" }}>Tổng Khấu Hao 1 Tháng</div>
                          {currency.format(totalMonthlyDepreciation)} / tháng
                        </td>
                        <td style={{ textAlign: "right", color: "#64748b", fontWeight: 700, fontSize: "13px", fontFamily: "var(--font-mono, monospace)" }}>
                          {currency.format(totalAccumulatedDepreciation)}
                        </td>
                        <td style={{ textAlign: "right", color: "#16a34a", fontWeight: 800, fontSize: "13.5px", fontFamily: "var(--font-mono, monospace)" }}>
                          {currency.format(totalCurrentBookValue)}
                        </td>
                        <td></td>
                        <td style={{ textAlign: "center", color: "var(--muted)", position: "sticky", right: 0, background: "#f0fdf4", zIndex: 3, boxShadow: "-2px 0 4px rgba(0,0,0,0.04)" }}>—</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              );
            })()}</section>
        )}

        {/* TAB 3: CƠ CẤU CỔ ĐÔNG SÁNG LẬP */}
        {activeTab === "shareholders" && (
          <section className="panel" style={{ padding: 0, overflow: "hidden" }}>
            <div className="subsection" style={{ padding: "16px 20px" }}>
              <h3 style={{ fontSize: "16px", fontWeight: 700, margin: 0 }}>
                Cơ Cấu Cổ Đông Sáng Lập &amp; Vốn Cam Kết ({shareholders.length})
              </h3>
              <span className="module-meta">Tỷ lệ sở hữu và tiến độ giải ngân vốn đầu tư xưởng ép dầu</span>
            </div>

            <div style={{ maxHeight: "calc(100vh - 280px)", minHeight: "360px", overflow: "auto" }}>
              <table className="data-table">
                <thead style={{ position: "sticky", top: 0, zIndex: 3, background: "#edf5f2" }}>
                  <tr>
                    <th>Mã CĐ</th>
                    <th>Họ và Tên Cổ đông</th>
                    <th>Vai trò</th>
                    <th style={{ textAlign: "center" }}>Tỷ lệ cổ phần</th>
                    <th style={{ textAlign: "right" }}>Vốn cam kết</th>
                    <th style={{ textAlign: "right" }}>Vốn thực góp</th>
                    <th style={{ textAlign: "right" }}>Vốn còn lại</th>
                    <th>Số điện thoại</th>
                    <th>Ngày tham gia</th>
                    <th>Trạng thái góp vốn</th>
                  </tr>
                </thead>
                <tbody>
                  {shareholders.map((s) => {
                    const isFullyContributed = s.remainingCapital <= 0;
                    return (
                      <tr key={s.id}>
                        <td style={{ fontWeight: 700 }}>{s.shareholderCode}</td>
                        <td>
                          <strong>{s.name}</strong>
                        </td>
                        <td>
                          <span
                            className="badge"
                            style={{
                              padding: "3px 8px",
                              borderRadius: "12px",
                              fontSize: "11px",
                              fontWeight: 700,
                              background: s.role === "FOUNDER" ? "#dcfce7" : "#ede9fe",
                              color: s.role === "FOUNDER" ? "#15803d" : "#6d28d9"
                            }}
                          >
                            {s.role === "FOUNDER" ? "Sáng lập" : s.role === "INVESTOR" ? "Nhà đầu tư" : "Kỹ thuật"}
                          </span>
                        </td>
                        <td style={{ textAlign: "center", fontWeight: 700, color: "#0284c7" }}>
                          {s.ownershipPercentage}%
                        </td>
                        <td style={{ textAlign: "right", fontWeight: 600 }}>
                          {currency.format(s.committedCapital)}
                        </td>
                        <td style={{ textAlign: "right", fontWeight: 700, color: "#16a34a" }}>
                          {currency.format(s.contributedCapital)}
                        </td>
                        <td style={{ textAlign: "right", color: isFullyContributed ? "#16a34a" : "#dc2626" }}>
                          {currency.format(s.remainingCapital)}
                        </td>
                        <td>{s.phoneNumber || "—"}</td>
                        <td>{s.joinDate}</td>
                        <td>
                          <span
                            className="badge"
                            style={{
                              background: isFullyContributed ? "#dcfce7" : "#fef3c7",
                              color: isFullyContributed ? "#15803d" : "#92400e",
                              fontWeight: 700,
                              fontSize: "11px"
                            }}
                          >
                            {isFullyContributed ? "Đã góp đủ 100%" : `Đã góp ${((s.contributedCapital / s.committedCapital) * 100).toFixed(0)}%`}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* TAB 4: LỊCH SỬ CÁC ĐỢT RÓT VỐN */}
        {activeTab === "contributions" && (
          <section className="panel" style={{ padding: 0, overflow: "hidden" }}>
            <div className="subsection" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "16px 20px" }}>
              <div>
                <h3 style={{ fontSize: "16px", fontWeight: 700, margin: 0 }}>
                  Nhật Ký Các Đợt Rót Vốn Cổ Đông ({contributions.length})
                </h3>
                <span className="module-meta">Ghi nhận vốn đầu tư máy móc và vốn lưu động thu mua dừa</span>
              </div>

              <button
                className="button primary"
                onClick={() => setShowContributionModal(true)}
                style={{ padding: "6px 12px", fontSize: "12px", display: "inline-flex", alignItems: "center", gap: 4 }}
              >
                <AppIcon name="Coins" size={14} />
                + Ghi nhận rót vốn
              </button>
            </div>

            <div style={{ maxHeight: "calc(100vh - 280px)", minHeight: "360px", overflow: "auto" }}>
              <table className="data-table">
                <thead style={{ position: "sticky", top: 0, zIndex: 3, background: "#edf5f2" }}>
                  <tr>
                    <th>Số phiếu</th>
                    <th>Ngày rót vốn</th>
                    <th>Cổ đông góp vốn</th>
                    <th>Mục đích rót vốn</th>
                    <th style={{ textAlign: "right" }}>Số tiền rót (VNĐ)</th>
                    <th>Hình thức</th>
                    <th>Nội dung chi tiết</th>
                    <th>Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {contributions.map((c) => (
                    <tr key={c.id}>
                      <td style={{ fontWeight: 700, color: "#0284c7" }}>{c.contributionNo}</td>
                      <td>{c.contributionDate}</td>
                      <td>
                        <strong>{c.shareholderName}</strong>
                      </td>
                      <td>
                        <span
                          className="badge"
                          style={{
                            padding: "3px 8px",
                            borderRadius: "12px",
                            fontSize: "11px",
                            fontWeight: 700,
                            background: c.capitalType === "INITIAL_CAPEX" ? "#e0f2fe" : "#fef3c7",
                            color: c.capitalType === "INITIAL_CAPEX" ? "#0369a1" : "#92400e"
                          }}
                        >
                          {c.capitalType === "INITIAL_CAPEX" ? "Vốn máy móc / xưởng" : "Vốn lưu động mua dừa"}
                        </span>
                      </td>
                      <td style={{ textAlign: "right", fontWeight: 700, color: "#16a34a", fontFamily: "var(--font-mono, monospace)" }}>
                        {currency.format(c.amount)}
                      </td>
                      <td>
                        <span style={{ fontSize: "12px", display: "inline-flex", alignItems: "center", gap: 4 }}>
                          <AppIcon name={c.paymentMethod === "BANK" ? "Landmark" : "Coins"} size={13} />
                          {c.paymentMethod === "BANK" ? "Chuyển khoản NH" : "Tiền mặt"}
                        </span>
                      </td>
                      <td style={{ fontSize: "12px", color: "var(--muted)", maxWidth: "300px" }}>{c.purpose}</td>
                      <td>
                        <span
                          className="badge"
                          style={{
                            background: "#dcfce7",
                            color: "#15803d",
                            fontWeight: 700,
                            fontSize: "11px"
                          }}
                        >
                          Đã vào sổ quỹ
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* MODAL: THÊM TÀI SẢN MÁY MÓC */}
        {showAssetModal && (
          <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, background: "rgba(0,0,0,0.5)", zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <div style={{ background: "#fff", borderRadius: "10px", width: "540px", padding: "24px", boxShadow: "0 20px 25px -5px rgba(0,0,0,0.2)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
                <h3 style={{ margin: 0, fontSize: "18px", fontWeight: 700 }}>Thêm Máy Móc / Tài Sản Cố Định</h3>
                <button type="button" onClick={() => setShowAssetModal(false)} style={{ background: "none", border: "none", cursor: "pointer" }}>
                  <AppIcon name="X" size={18} />
                </button>
              </div>

              <form onSubmit={handleCreateAsset}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", marginBottom: "12px" }}>
                  <div>
                    <label style={{ fontSize: "12px", fontWeight: 600 }}>Mã tài sản *</label>
                    <input
                      type="text"
                      required
                      value={newAsset.assetCode}
                      onChange={(e) => setNewAsset({ ...newAsset, assetCode: e.target.value })}
                      placeholder="TSCD-DC03"
                      style={{ width: "100%", padding: "8px", borderRadius: "6px", border: "1px solid var(--line)", marginTop: "4px" }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: "12px", fontWeight: 600 }}>Nhóm tài sản *</label>
                    <select
                      value={newAsset.category}
                      onChange={(e) => setNewAsset({ ...newAsset, category: e.target.value })}
                      style={{ width: "100%", padding: "8px", borderRadius: "6px", border: "1px solid var(--line)", marginTop: "4px" }}
                    >
                      <option value="MACHINERY">Máy móc ép / sấy / lọc</option>
                      <option value="INFRASTRUCTURE">Nhà xưởng &amp; Hạ tầng</option>
                      <option value="STORAGE_TANK">Bồn Inox chứa dầu</option>
                      <option value="VEHICLE_SCALE">Trạm cân xe tải</option>
                    </select>
                  </div>
                </div>

                <div style={{ marginBottom: "12px" }}>
                  <label style={{ fontSize: "12px", fontWeight: 600 }}>Tên máy móc / Thiết bị *</label>
                  <input
                    type="text"
                    required
                    value={newAsset.assetName}
                    onChange={(e) => setNewAsset({ ...newAsset, assetName: e.target.value })}
                    placeholder="Máy ép dầu trục vít công suất 35 tấn/ngày..."
                    style={{ width: "100%", padding: "8px", borderRadius: "6px", border: "1px solid var(--line)", marginTop: "4px" }}
                  />
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", marginBottom: "12px" }}>
                  <div>
                    <label style={{ fontSize: "12px", fontWeight: 600 }}>Nguyên giá đầu tư (VNĐ) *</label>
                    <input
                      type="number"
                      required
                      value={newAsset.originalCost}
                      onChange={(e) => setNewAsset({ ...newAsset, originalCost: e.target.value })}
                      placeholder="450000000"
                      style={{ width: "100%", padding: "8px", borderRadius: "6px", border: "1px solid var(--line)", marginTop: "4px" }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: "12px", fontWeight: 600 }}>Thời gian khấu hao (tháng) *</label>
                    <input
                      type="number"
                      required
                      value={newAsset.usefulLifeMonths}
                      onChange={(e) => setNewAsset({ ...newAsset, usefulLifeMonths: e.target.value })}
                      placeholder="60"
                      style={{ width: "100%", padding: "8px", borderRadius: "6px", border: "1px solid var(--line)", marginTop: "4px" }}
                    />
                  </div>
                </div>

                <div style={{ marginBottom: "16px" }}>
                  <label style={{ fontSize: "12px", fontWeight: 600 }}>Nhà sản xuất / Nhà cung ứng</label>
                  <input
                    type="text"
                    value={newAsset.supplierOrBrand}
                    onChange={(e) => setNewAsset({ ...newAsset, supplierOrBrand: e.target.value })}
                    placeholder="Cơ khí Tân Phát Bến Tre"
                    style={{ width: "100%", padding: "8px", borderRadius: "6px", border: "1px solid var(--line)", marginTop: "4px" }}
                  />
                </div>

                <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
                  <button type="button" className="button" onClick={() => setShowAssetModal(false)}>Hủy</button>
                  <button type="submit" className="button primary">Lưu máy móc vào hệ thống</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* MODAL: GHI NHẬN RÓT VỐN */}
        {showContributionModal && (
          <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, background: "rgba(0,0,0,0.5)", zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <div style={{ background: "#fff", borderRadius: "10px", width: "520px", padding: "24px", boxShadow: "0 20px 25px -5px rgba(0,0,0,0.2)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
                <h3 style={{ margin: 0, fontSize: "18px", fontWeight: 700 }}>Ghi Nhận Đợt Rót Vốn Cổ Đông</h3>
                <button type="button" onClick={() => setShowContributionModal(false)} style={{ background: "none", border: "none", cursor: "pointer" }}>
                  <AppIcon name="X" size={18} />
                </button>
              </div>

              <form onSubmit={handleCreateContribution}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", marginBottom: "12px" }}>
                  <div>
                    <label style={{ fontSize: "12px", fontWeight: 600 }}>Số phiếu góp vốn *</label>
                    <input
                      type="text"
                      required
                      value={newContribution.contributionNo}
                      onChange={(e) => setNewContribution({ ...newContribution, contributionNo: e.target.value })}
                      style={{ width: "100%", padding: "8px", borderRadius: "6px", border: "1px solid var(--line)", marginTop: "4px" }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: "12px", fontWeight: 600 }}>Ngày rót vốn *</label>
                    <input
                      type="date"
                      required
                      value={newContribution.contributionDate}
                      onChange={(e) => setNewContribution({ ...newContribution, contributionDate: e.target.value })}
                      style={{ width: "100%", padding: "8px", borderRadius: "6px", border: "1px solid var(--line)", marginTop: "4px" }}
                    />
                  </div>
                </div>

                <div style={{ marginBottom: "12px" }}>
                  <label style={{ fontSize: "12px", fontWeight: 600 }}>Cổ đông góp vốn *</label>
                  <select
                    value={newContribution.shareholderId}
                    onChange={(e) => setNewContribution({ ...newContribution, shareholderId: e.target.value })}
                    style={{ width: "100%", padding: "8px", borderRadius: "6px", border: "1px solid var(--line)", marginTop: "4px" }}
                  >
                    {shareholders.map((s) => (
                      <option key={s.id} value={s.name}>
                        {s.name} ({s.ownershipPercentage}%) - Còn thiếu: {currency.format(s.remainingCapital)}
                      </option>
                    ))}
                  </select>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", marginBottom: "12px" }}>
                  <div>
                    <label style={{ fontSize: "12px", fontWeight: 600 }}>Số tiền rót (VNĐ) *</label>
                    <input
                      type="number"
                      required
                      value={newContribution.amount}
                      onChange={(e) => setNewContribution({ ...newContribution, amount: e.target.value })}
                      placeholder="200000000"
                      style={{ width: "100%", padding: "8px", borderRadius: "6px", border: "1px solid var(--line)", marginTop: "4px" }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: "12px", fontWeight: 600 }}>Loại vốn rót *</label>
                    <select
                      value={newContribution.capitalType}
                      onChange={(e) => setNewContribution({ ...newContribution, capitalType: e.target.value as any })}
                      style={{ width: "100%", padding: "8px", borderRadius: "6px", border: "1px solid var(--line)", marginTop: "4px" }}
                    >
                      <option value="WORKING_CAPITAL">Vốn lưu động (Mua dừa / vận hành)</option>
                      <option value="INITIAL_CAPEX">Vốn đầu tư máy móc / xưởng</option>
                      <option value="EXPANSION_CAPEX">Vốn mở rộng công suất ép</option>
                    </select>
                  </div>
                </div>

                <div style={{ marginBottom: "16px" }}>
                  <label style={{ fontSize: "12px", fontWeight: 600 }}>Nội dung chi tiết mục đích rót vốn *</label>
                  <input
                    type="text"
                    required
                    value={newContribution.purpose}
                    onChange={(e) => setNewContribution({ ...newContribution, purpose: e.target.value })}
                    placeholder="Rót vốn thu mua dừa vụ thu hoạch cao điểm..."
                    style={{ width: "100%", padding: "8px", borderRadius: "6px", border: "1px solid var(--line)", marginTop: "4px" }}
                  />
                </div>

                <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
                  <button type="button" className="button" onClick={() => setShowContributionModal(false)}>Hủy</button>
                  <button type="submit" className="button primary">Xác nhận vào sổ vốn</button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
