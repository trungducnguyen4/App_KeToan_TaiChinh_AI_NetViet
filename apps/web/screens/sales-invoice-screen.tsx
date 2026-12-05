import React, { useEffect, useState } from "react";
import { AppShell } from "../components/app-shell";
import { AppIcon } from "../components/icons";
import { fetchApi, postApi } from "../lib/api";
import { Pagination } from "../components/pagination";
import { PeriodFilter, PeriodFilterValue, filterByPeriod } from "../components/period-filter";
import { CompactDonutCard } from "../components/compact-donut-card";

export type SalesProductType =
  | "CRUDE_OIL"
  | "FILTERED_OIL"
  | "BYPRODUCT"
  | "MEAL_BROWN"
  | "MEAL_WHITE"
  | "MEAL_WHOLE";

type SalesInvoiceItem = {
  id: string;
  voucherNo: string;
  voucherDate: string;
  dueDate?: string;
  paymentTermDays?: number;
  isOverdue?: boolean;
  overdueDays?: number;
  daysUntilDue?: number;
  customerName: string;
  taxCode?: string;
  invoiceSeries?: string;
  docType: "VAT_INVOICE" | "SALES_RECEIPT";
  productType: SalesProductType;
  productName: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  vatRate: number;
  vatAmount: number;
  totalAmount: number;
  batchId?: string;
  description?: string;
  paymentStatus: "PAID" | "PARTIAL" | "UNPAID";
  paidAmount: number;
  remainingAmount: number;
  paymentVouchers?: Array<{
    voucherNo: string;
    voucherType: string;
    amount: number;
    date: string;
  }>;
};

const PRODUCT_DEFINITIONS: Record<
  SalesProductType,
  { name: string; category: "OIL" | "MEAL"; defaultPrice: number; defaultVat: number; badgeColor: string; badgeBg: string; badgeBorder?: string }
> = {
  CRUDE_OIL: { name: "Dầu thô", category: "OIL", defaultPrice: 30000, defaultVat: 8, badgeColor: "#0369a1", badgeBg: "#e0f2fe" },
  FILTERED_OIL: { name: "Dầu lọc", category: "OIL", defaultPrice: 33500, defaultVat: 8, badgeColor: "#047857", badgeBg: "#d1fae5" },
  BYPRODUCT: { name: "Cám thành phẩm", category: "MEAL", defaultPrice: 1400, defaultVat: 0, badgeColor: "#92400e", badgeBg: "#fef3c7" },
  MEAL_BROWN: { name: "Cám nâu", category: "MEAL", defaultPrice: 1250, defaultVat: 0, badgeColor: "#78350f", badgeBg: "#fef3c7" },
  MEAL_WHITE: { name: "Cám trắng", category: "MEAL", defaultPrice: 1850, defaultVat: 0, badgeColor: "#334155", badgeBg: "#ffffff", badgeBorder: "#cbd5e1" },
  MEAL_WHOLE: { name: "Cám nguyên", category: "MEAL", defaultPrice: 1500, defaultVat: 0, badgeColor: "#b45309", badgeBg: "#fef3c7" }
};

export default function SalesInvoiceScreen() {
  const [invoices, setInvoices] = useState<SalesInvoiceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterPayment, setFilterPayment] = useState<string>("ALL");
  const [filterProduct, setFilterProduct] = useState<string>("ALL");
  const [filterDueStatus, setFilterDueStatus] = useState<string>("ALL");
  const [dateFilterField, setDateFilterField] = useState<"voucherDate" | "dueDate">("voucherDate");
  const [filterDateFrom, setFilterDateFrom] = useState<string>("");
  const [filterDateTo, setFilterDateTo] = useState<string>("");
  const [sortField, setSortField] = useState<"voucherDate" | "dueDate" | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  // Period and Pagination state
  const [period, setPeriod] = useState<PeriodFilterValue>("3M");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Form State (inline on screen by default)
  const [showCreateModal, setShowCreateModal] = useState(true);
  const [docType, setDocType] = useState<"VAT_INVOICE" | "SALES_RECEIPT">("VAT_INVOICE");
  const [voucherNo, setVoucherNo] = useState("");
  const [voucherDate, setVoucherDate] = useState(new Date().toISOString().slice(0, 10));
  const [invoiceSeries, setInvoiceSeries] = useState("1C26TNV");
  const [customerName, setCustomerName] = useState("");
  const [taxCode, setTaxCode] = useState("");
  const [taxLookupLoading, setTaxLookupLoading] = useState(false);
  const [taxLookupError, setTaxLookupError] = useState<string | null>(null);
  const [taxLookupSuccess, setTaxLookupSuccess] = useState<string | null>(null);
  const [productType, setProductType] = useState<SalesProductType>("CRUDE_OIL");
  const [quantity, setQuantity] = useState<number>(3000);
  const [unit, setUnit] = useState<string>("kg");
  const [unitPrice, setUnitPrice] = useState<number>(30000);
  const [vatRate, setVatRate] = useState<number>(8);
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Credit terms state (Công nợ N ngày & Hạn thanh toán)
  const [creditDays, setCreditDays] = useState<number>(15);
  const [dueDate, setDueDate] = useState<string>(
    new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10)
  );

  // Quick Payment Modal State (Hỗ trợ thu tiền nhiều đợt / 1 phần)
  const [payingInvoice, setPayingInvoice] = useState<SalesInvoiceItem | null>(null);
  const [paymentAmount, setPaymentAmount] = useState<number>(0);
  const [paymentDate, setPaymentDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [paymentChannel, setPaymentChannel] = useState<"cash" | "bank">("bank");
  const [paymentDesc, setPaymentDesc] = useState("");
  const [paymentSubmitting, setPaymentSubmitting] = useState(false);
  const [viewHistoryInvoice, setViewHistoryInvoice] = useState<SalesInvoiceItem | null>(null);

  const loadInvoices = async () => {
    try {
      setLoading(true);
      const data = await fetchApi<SalesInvoiceItem[]>("/sales/invoices");
      setInvoices(data || []);
      // Suggest next voucher no
      const nextNum = (data?.length || 0) + 1;
      setVoucherNo(`HDB-2026-${String(nextNum).padStart(3, "0")}`);
    } catch (err) {
      console.error("Failed to load sales invoices:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadInvoices();
  }, []);

  // Realtime calculations
  const subtotal = Math.round(quantity * unitPrice);
  const vatAmount = docType === "VAT_INVOICE" ? Math.round((subtotal * vatRate) / 100) : 0;
  const totalAmount = subtotal + vatAmount;

  // Handle product type switch defaults
  // Auto lookup tax code via public API
  const handleLookupTaxCode = async (codeToLookup?: string) => {
    const rawCode = (codeToLookup !== undefined ? codeToLookup : taxCode).trim().replace(/[^0-9-]/g, "");
    if (!rawCode || rawCode.length < 8) {
      setTaxLookupError("Mã số thuế cần ít nhất 8-10 chữ số.");
      setTaxLookupSuccess(null);
      return;
    }

    try {
      setTaxLookupLoading(true);
      setTaxLookupError(null);
      setTaxLookupSuccess(null);

      const res = await fetch(`http://localhost:4000/api/tax-lookup/${rawCode}`);
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.message || "Không tìm thấy thông tin mã số thuế này.");
      }

      const data = await res.json();
      if (data && data.name) {
        setCustomerName(data.name);
        setTaxLookupSuccess(`Đã nhận diện: ${data.name}${data.address ? " - " + data.address : ""}`);
        if (data.taxCode) {
          setTaxCode(data.taxCode);
        }
      } else {
        throw new Error("Không tìm thấy tên doanh nghiệp.");
      }
    } catch (err: any) {
      setTaxLookupError(err.message || "Lỗi tra cứu mã số thuế.");
      setTaxLookupSuccess(null);
    } finally {
      setTaxLookupLoading(false);
    }
  };

  const handleProductChange = (type: SalesProductType) => {
    setProductType(type);
    const def = PRODUCT_DEFINITIONS[type] || PRODUCT_DEFINITIONS.CRUDE_OIL;
    setUnitPrice(def.defaultPrice);
    setUnit("kg");
    if (def.category === "OIL") {
      setDocType("VAT_INVOICE");
      setVatRate(def.defaultVat);
    } else {
      setDocType("SALES_RECEIPT");
      setVatRate(0);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voucherNo || !customerName || quantity <= 0 || unitPrice <= 0) {
      alert("Vui lòng điền đầy đủ số hóa đơn, khách hàng, số lượng và đơn giá.");
      return;
    }

    try {
      setSubmitting(true);
      await postApi("/sales/invoices", {
        docType,
        voucherNo,
        voucherDate,
        dueDate,
        paymentTermDays: creditDays,
        customerName,
        taxCode: taxCode || undefined,
        invoiceSeries: docType === "VAT_INVOICE" ? invoiceSeries : undefined,
        productType,
        quantity,
        unit,
        unitPrice,
        subtotal,
        vatRate: docType === "VAT_INVOICE" ? vatRate : 0,
        vatAmount,
        totalAmount,
        description: description || undefined
      });

      alert("Đã xuất hóa đơn bán hàng thành công!");
      // Reset form for next entry while keeping inline form open
      setCustomerName("");
      setTaxCode("");
      setTaxLookupSuccess(null);
      setTaxLookupError(null);
      setDescription("");
      await loadInvoices();
    } catch (err: any) {
      alert("Lỗi tạo hóa đơn: " + err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenPayment = (inv: SalesInvoiceItem) => {
    const remaining = inv.remainingAmount !== undefined ? inv.remainingAmount : (inv.totalAmount - (inv.paidAmount || 0));
    setPayingInvoice(inv);
    setPaymentAmount(remaining);
    setPaymentDate(new Date().toISOString().slice(0, 10));
    const step = (inv.paymentVouchers?.length || 0) + 1;
    setPaymentDesc(`Thu tiền bán hàng (Đợt ${step}) theo HĐ ${inv.voucherNo} từ khách ${inv.customerName}`);
  };

  const handleExecutePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingInvoice) return;
    if (paymentAmount <= 0) {
      alert("Số tiền thanh toán phải lớn hơn 0");
      return;
    }

    try {
      setPaymentSubmitting(true);
      await postApi(`/sales/invoices/${payingInvoice.id}/payment`, {
        paymentChannel,
        amount: paymentAmount,
        paymentDate,
        description: paymentDesc
      });

      alert(`Đã lập ${paymentChannel === "cash" ? "Phiếu thu (PT)" : "Báo có ngân hàng (BC)"} thành công số tiền ${paymentAmount.toLocaleString("vi-VN")} đ!`);
      setPayingInvoice(null);
      await loadInvoices();
    } catch (err: any) {
      alert("Lỗi lập phiếu thu: " + err.message);
    } finally {
      setPaymentSubmitting(false);
    }
  };

  // KPIs
  // Filter by period first
  const periodInvoices = filterByPeriod(invoices, (i) => i.voucherDate, period);

  // Compute metrics based on selected period
  const totalRevenue = periodInvoices.reduce((s, i) => s + i.totalAmount, 0);
  const isOil = (type: SalesProductType) => type === "CRUDE_OIL" || type === "FILTERED_OIL";
  const isMeal = (type: SalesProductType) => type === "BYPRODUCT" || type === "MEAL_BROWN" || type === "MEAL_WHITE" || type === "MEAL_WHOLE";

  const oilRevenue = periodInvoices.filter((i) => isOil(i.productType)).reduce((s, i) => s + i.totalAmount, 0);
  const mealRevenue = periodInvoices.filter((i) => isMeal(i.productType)).reduce((s, i) => s + i.totalAmount, 0);
  const unpaidTotal = periodInvoices.reduce((s, i) => s + (i.remainingAmount !== undefined ? i.remainingAmount : (i.paymentStatus === "UNPAID" ? i.totalAmount : 0)), 0);
  const overdueInvoices = periodInvoices.filter((i) => i.isOverdue);
  const overdueTotal = overdueInvoices.reduce((s, i) => s + (i.remainingAmount || 0), 0);
  const partialCount = periodInvoices.filter((i) => i.paymentStatus === "PARTIAL").length;

  // Filtered invoices
  const filtered = periodInvoices.filter((inv) => {
    const matchSearch =
      searchTerm === "" ||
      inv.voucherNo.toLowerCase().includes(searchTerm.toLowerCase()) ||
      inv.customerName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (inv.taxCode && inv.taxCode.includes(searchTerm));
    const matchPayment =
      filterPayment === "ALL" ||
      inv.paymentStatus === filterPayment ||
      (filterPayment === "OVERDUE" && inv.isOverdue);
    const matchProduct =
      filterProduct === "ALL" ||
      inv.productType === filterProduct ||
      (filterProduct === "ALL_OIL" && isOil(inv.productType)) ||
      (filterProduct === "ALL_MEAL" && isMeal(inv.productType));
    const matchDueStatus =
      filterDueStatus === "ALL" ||
      (filterDueStatus === "OVERDUE" && inv.paymentStatus !== "PAID" && inv.isOverdue) ||
      (filterDueStatus === "DUE_SOON" && inv.paymentStatus !== "PAID" && !inv.isOverdue && (inv.daysUntilDue ?? 999) <= 7) ||
      (filterDueStatus === "ON_TIME" && inv.paymentStatus !== "PAID" && !inv.isOverdue && (inv.daysUntilDue ?? 0) > 7) ||
      (filterDueStatus === "PAID" && inv.paymentStatus === "PAID");
    const targetDate = dateFilterField === "dueDate" ? (inv.dueDate || "") : (inv.voucherDate || "");
    const matchDateFrom = !filterDateFrom || (targetDate !== "" && targetDate >= filterDateFrom);
    const matchDateTo = !filterDateTo || (targetDate !== "" && targetDate <= filterDateTo);
    return matchSearch && matchPayment && matchProduct && matchDueStatus && matchDateFrom && matchDateTo;
  });

  const sortedFiltered = sortField
    ? [...filtered].sort((a, b) => {
        const valA = (sortField === "dueDate" ? a.dueDate : a.voucherDate) || "";
        const valB = (sortField === "dueDate" ? b.dueDate : b.voucherDate) || "";
        return sortDir === "asc" ? valA.localeCompare(valB) : valB.localeCompare(valA);
      })
    : filtered;

  // Paged invoices
  // Rich metrics for Box 1 & Box 4
  const totalInvoicesCount = periodInvoices.length;
  const paidInvoicesCount = periodInvoices.filter((i) => i.paymentStatus === "PAID").length;
  const totalCollected = periodInvoices.reduce((s, i) => s + (i.paidAmount || 0), 0);
  const collectionRate = totalRevenue > 0 ? ((totalCollected / totalRevenue) * 100).toFixed(0) : "0";
  const unpaidCount = periodInvoices.filter((i) => i.paymentStatus !== "PAID").length;

  const pagedInvoices = sortedFiltered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  // Segments calculation for Donut Chart
  const oilInvoices = periodInvoices.filter((i) => isOil(i.productType));
  const mealInvoices = periodInvoices.filter((i) => isMeal(i.productType));
  const oilQuantity = oilInvoices.reduce((s, i) => s + i.quantity, 0);
  const mealQuantity = mealInvoices.reduce((s, i) => s + i.quantity, 0);

  const crudeOilAmount = periodInvoices.filter((i) => i.productType === "CRUDE_OIL").reduce((s, i) => s + i.totalAmount, 0);
  const crudeOilQty = periodInvoices.filter((i) => i.productType === "CRUDE_OIL").reduce((s, i) => s + i.quantity, 0);
  const filteredOilAmount = periodInvoices.filter((i) => i.productType === "FILTERED_OIL").reduce((s, i) => s + i.totalAmount, 0);
  const filteredOilQty = periodInvoices.filter((i) => i.productType === "FILTERED_OIL").reduce((s, i) => s + i.quantity, 0);

  const mealBrownAmount = periodInvoices.filter((i) => i.productType === "MEAL_BROWN").reduce((s, i) => s + i.totalAmount, 0);
  const mealBrownQty = periodInvoices.filter((i) => i.productType === "MEAL_BROWN").reduce((s, i) => s + i.quantity, 0);
  const mealWhiteAmount = periodInvoices.filter((i) => i.productType === "MEAL_WHITE").reduce((s, i) => s + i.totalAmount, 0);
  const mealWhiteQty = periodInvoices.filter((i) => i.productType === "MEAL_WHITE").reduce((s, i) => s + i.quantity, 0);
  const mealWholeAmount = periodInvoices.filter((i) => i.productType === "MEAL_WHOLE" || i.productType === "BYPRODUCT").reduce((s, i) => s + i.totalAmount, 0);
  const mealWholeQty = periodInvoices.filter((i) => i.productType === "MEAL_WHOLE" || i.productType === "BYPRODUCT").reduce((s, i) => s + i.quantity, 0);


  return (
    <AppShell activeModule="sales">
      <div className="workspace">
        {/* Breadcrumb & Period Filter */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
          <div className="breadcrumb" style={{ margin: 0 }}>
            <a className="breadcrumb-link" href="/">Trang chủ</a>
            <span>/</span>
            <a className="breadcrumb-link" href="/modules/sales">Hóa đơn Đầu ra</a>
            <span>/</span>
            <span>Xuất Bán Dầu Dừa &amp; Cám Dừa Thành Phẩm</span>
          </div>

          <PeriodFilter
            value={period}
            onChange={(val) => {
              setPeriod(val);
              setCurrentPage(1);
            }}
          />
        </div>

        {/* Thanh KPI Thu gọn 1 dòng (Ultra-compact Strip) */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
            background: "#f8fafc",
            border: "1px solid #e2e8f0",
            borderRadius: 8,
            marginBottom: 10,
            overflow: "hidden",
            fontVariantNumeric: "tabular-nums"
          }}
        >
          {/* Cell 1: Tổng doanh thu & thực thu */}
          <div style={{ padding: "7px 12px", borderRight: "1px solid #e2e8f0", display: "flex", flexDirection: "column", justifyContent: "center", gap: 2 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 6 }}>
              <span style={{ fontSize: 10.5, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Tổng doanh thu</span>
              <span style={{ fontSize: 14, fontWeight: 800, color: "#0f172a" }}>{(totalRevenue / 1000000).toFixed(1)} Tr</span>
            </div>
            <div style={{ fontSize: 11, color: "#475569", display: "flex", justifyContent: "space-between" }}>
              <span>Đã thu {collectionRate}% ({(totalCollected / 1000000).toFixed(1)} Tr)</span>
              <span>{totalInvoicesCount} HĐ ({paidInvoicesCount} tất toán)</span>
            </div>
          </div>

          {/* Cell 2: Công nợ & Quá hạn */}
          <div style={{ padding: "7px 12px", borderRight: "1px solid #e2e8f0", display: "flex", flexDirection: "column", justifyContent: "center", gap: 2 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 6 }}>
              <span style={{ fontSize: 10.5, fontWeight: 700, color: overdueInvoices.length > 0 ? "#be123c" : "#64748b", textTransform: "uppercase" }}>
                Công nợ chưa thu
              </span>
              <span style={{ fontSize: 14, fontWeight: 800, color: overdueInvoices.length > 0 ? "#be123c" : "#0f172a" }}>
                {unpaidTotal > 0 ? `${(unpaidTotal / 1000000).toFixed(1)} Tr` : "0 đ"}
              </span>
            </div>
            <div style={{ fontSize: 11, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              {overdueInvoices.length > 0 ? (
                <span
                  onClick={() => { setFilterDueStatus("OVERDUE"); setCurrentPage(1); }}
                  style={{ color: "#be123c", fontWeight: 700, cursor: "pointer" }}
                  title="Bấm để lọc hóa đơn quá hạn"
                >
                  Quá hạn: {(overdueTotal / 1000000).toFixed(1)} Tr
                </span>
              ) : (
                <span style={{ color: "#059669", fontWeight: 600 }}>Trong hạn</span>
              )}
              <span style={{ color: "#64748b" }}>{unpaidCount > 0 ? `${unpaidCount} HĐ nợ` : "Thu đủ"}</span>
            </div>
          </div>

          {/* Cell 3: Doanh thu Dầu Dừa */}
          <div style={{ padding: "7px 12px", borderRight: "1px solid #e2e8f0", display: "flex", flexDirection: "column", justifyContent: "center", gap: 2 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 6 }}>
              <span style={{ fontSize: 10.5, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Dầu Dừa ({oilQuantity.toLocaleString("vi-VN")} kg)</span>
              <span style={{ fontSize: 14, fontWeight: 800, color: "#0f172a" }}>{(oilRevenue / 1000000).toFixed(1)} Tr</span>
            </div>
            <div style={{ fontSize: 11, color: "#475569", display: "flex", gap: 8 }}>
              <span
                onClick={() => { setFilterProduct("CRUDE_OIL"); setCurrentPage(1); }}
                style={{ cursor: "pointer" }}
                title="Lọc Dầu thô"
              >
                • Thô: <strong>{(crudeOilAmount / 1000000).toFixed(0)}Tr</strong>
              </span>
              <span
                onClick={() => { setFilterProduct("FILTERED_OIL"); setCurrentPage(1); }}
                style={{ cursor: "pointer" }}
                title="Lọc Dầu lọc"
              >
                • Lọc: <strong>{(filteredOilAmount / 1000000).toFixed(0)}Tr</strong>
              </span>
            </div>
          </div>

          {/* Cell 4: Doanh thu Cám Dừa */}
          <div style={{ padding: "7px 12px", display: "flex", flexDirection: "column", justifyContent: "center", gap: 2 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 6 }}>
              <span style={{ fontSize: 10.5, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Cám Dừa ({mealQuantity.toLocaleString("vi-VN")} kg)</span>
              <span style={{ fontSize: 14, fontWeight: 800, color: "#0f172a" }}>{(mealRevenue / 1000000).toFixed(1)} Tr</span>
            </div>
            <div style={{ fontSize: 11, color: "#475569", display: "flex", gap: 6, flexWrap: "nowrap", overflow: "hidden" }}>
              <span onClick={() => { setFilterProduct("MEAL_BROWN"); setCurrentPage(1); }} style={{ cursor: "pointer" }}>Nâu {(mealBrownAmount / 1000000).toFixed(0)}Tr</span>
              <span>·</span>
              <span onClick={() => { setFilterProduct("MEAL_WHITE"); setCurrentPage(1); }} style={{ cursor: "pointer" }}>Trắng {(mealWhiteAmount / 1000000).toFixed(0)}Tr</span>
              <span>·</span>
              <span onClick={() => { setFilterProduct("MEAL_WHOLE"); setCurrentPage(1); }} style={{ cursor: "pointer" }}>Nguyên {(mealWholeAmount / 1000000).toFixed(0)}Tr</span>
            </div>
          </div>
        </div>

        {/* Form Lập Hóa Đơn Xuất Bán Hàng Trực Tiếp Trên Màn Hình (Inline ERP Form) */}
        <div
          style={{
            background: "#ffffff",
            border: "1px solid #cbd5e1",
            borderRadius: 10,
            marginBottom: 12,
            boxShadow: "0 2px 10px rgba(15, 23, 42, 0.04)",
            overflow: "hidden"
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              padding: "9px 14px",
              background: "#f8fafc",
              borderBottom: showCreateModal ? "1px solid #e2e8f0" : "none"
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ fontSize: 14, fontWeight: 700, color: "#0f172a", display: "inline-flex", alignItems: "center", gap: 6 }}>
                <AppIcon name="TrendingUp" size={16} style={{ color: "#059669" }} />
                Lập Hóa Đơn Xuất Bán Hàng Xưởng Dầu Dừa
              </span>
              <span className="tabular-nums" style={{ fontSize: 12, fontWeight: 700, color: "#059669", background: "#ecfdf5", border: "1px solid #a7f3d0", padding: "1px 8px", borderRadius: 12 }}>
                Tổng TT: {totalAmount.toLocaleString("vi-VN")} đ
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowCreateModal(!showCreateModal)}
              style={{
                padding: "4px 10px",
                fontSize: 12,
                fontWeight: 600,
                background: "#ffffff",
                color: "#334155",
                border: "1px solid #cbd5e1",
                borderRadius: 6,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: 5
              }}
            >
              <AppIcon name={showCreateModal ? "ChevronUp" : "ChevronDown"} size={13} />
              {showCreateModal ? "Thu gọn form" : "Mở form lập hóa đơn"}
            </button>
          </div>

          {showCreateModal && (
            <form onSubmit={handleCreateSubmit} style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 10 }}>
              {/* Hàng 1: Chứng từ & Hạn thanh toán (6 cột gọn trên 1 hàng) */}
              <div style={{ display: "grid", gridTemplateColumns: "1.2fr 0.95fr 0.95fr 0.75fr 1.35fr 0.95fr", gap: 10 }}>
                <div>
                  <label style={{ fontSize: 11.5, fontWeight: 600, color: "#475569", display: "block", marginBottom: 3 }}>Loại chứng từ</label>
                  <select value={docType} onChange={(e) => setDocType(e.target.value as any)} style={{ padding: "6px 8px", fontSize: 12.5 }}>
                    <option value="VAT_INVOICE">Hóa đơn GTGT Điện tử</option>
                    <option value="SALES_RECEIPT">Phiếu xuất bán lẻ / Phụ phẩm</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: 11.5, fontWeight: 600, color: "#475569", display: "block", marginBottom: 3 }}>Số hóa đơn / Phiếu *</label>
                  <input type="text" required value={voucherNo} onChange={(e) => setVoucherNo(e.target.value)} style={{ padding: "6px 8px", fontSize: 12.5, fontWeight: 600 }} />
                </div>
                <div>
                  <label style={{ fontSize: 11.5, fontWeight: 600, color: "#475569", display: "block", marginBottom: 3 }}>Ngày lập</label>
                  <input
                    type="date"
                    required
                    value={voucherDate}
                    onChange={(e) => {
                      setVoucherDate(e.target.value);
                      const vDate = new Date(e.target.value || Date.now());
                      const newDue = new Date(vDate.getTime() + creditDays * 86400000);
                      setDueDate(newDue.toISOString().slice(0, 10));
                    }}
                    style={{ padding: "6px 8px", fontSize: 12.5 }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 11.5, fontWeight: 600, color: "#475569", display: "block", marginBottom: 3 }}>Ký hiệu HĐ</label>
                  <input type="text" value={invoiceSeries} onChange={(e) => setInvoiceSeries(e.target.value)} style={{ padding: "6px 8px", fontSize: 12.5 }} />
                </div>
                <div>
                  <label style={{ fontSize: 11.5, fontWeight: 600, color: "#0369a1", display: "block", marginBottom: 3 }}>Thời hạn công nợ *</label>
                  <select
                    value={creditDays}
                    onChange={(e) => {
                      const days = Number(e.target.value);
                      setCreditDays(days);
                      const vDate = new Date(voucherDate || Date.now());
                      const newDue = new Date(vDate.getTime() + days * 86400000);
                      setDueDate(newDue.toISOString().slice(0, 10));
                    }}
                    style={{ padding: "6px 8px", fontSize: 12.5, fontWeight: 600 }}
                  >
                    <option value={0}>Thanh toán ngay (0 ngày)</option>
                    <option value={7}>Công nợ 7 ngày (1 tuần)</option>
                    <option value={15}>Công nợ 15 ngày (Nửa tháng)</option>
                    <option value={30}>Công nợ 30 ngày (1 tháng)</option>
                    <option value={45}>Công nợ 45 ngày</option>
                    <option value={60}>Công nợ 60 ngày</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: 11.5, fontWeight: 600, color: "#0369a1", display: "block", marginBottom: 3 }}>Hạn thanh toán *</label>
                  <input
                    type="date"
                    required
                    value={dueDate}
                    onChange={(e) => {
                      setDueDate(e.target.value);
                      const vDate = new Date(voucherDate).getTime();
                      const dDate = new Date(e.target.value).getTime();
                      const diff = Math.round((dDate - vDate) / 86400000);
                      setCreditDays(Math.max(0, diff));
                    }}
                    style={{ padding: "6px 8px", fontSize: 12.5 }}
                  />
                </div>
              </div>

              {/* Hàng 2: Khách hàng / MST + Sản phẩm & Định lượng */}
              <div style={{ display: "grid", gridTemplateColumns: "1.35fr 1.65fr 1.25fr 0.45fr 0.75fr 0.85fr 0.75fr", gap: 10, alignItems: "start" }}>
                <div>
                  <label style={{ fontSize: 11.5, fontWeight: 600, color: "#475569", display: "flex", justifyContent: "space-between", marginBottom: 3 }}>
                    <span>Mã số thuế</span>
                    <span style={{ fontSize: 10.5, color: "#059669" }}>Auto-fill DN</span>
                  </label>
                  <div style={{ display: "flex", gap: 4 }}>
                    <input
                      type="text"
                      placeholder="Nhập MST..."
                      value={taxCode}
                      onChange={(e) => {
                        const val = e.target.value;
                        setTaxCode(val);
                        setTaxLookupError(null);
                        setTaxLookupSuccess(null);
                        const clean = val.trim().replace(/[^0-9-]/g, "");
                        if (clean.length === 10 || clean.length === 13 || clean.length === 14) {
                          handleLookupTaxCode(clean);
                        }
                      }}
                      onBlur={() => {
                        const clean = taxCode.trim().replace(/[^0-9-]/g, "");
                        if (clean.length >= 8 && !taxLookupSuccess && !customerName) {
                          handleLookupTaxCode(clean);
                        }
                      }}
                      style={{ padding: "6px 8px", fontSize: 12.5, flex: 1, minWidth: 0 }}
                    />
                    <button
                      type="button"
                      onClick={() => handleLookupTaxCode()}
                      disabled={taxLookupLoading || !taxCode.trim()}
                      style={{
                        padding: "0 9px",
                        background: taxLookupLoading ? "#94a3b8" : "#059669",
                        color: "#fff",
                        border: "none",
                        borderRadius: 6,
                        fontSize: 11.5,
                        fontWeight: 600,
                        cursor: taxLookupLoading ? "not-allowed" : "pointer",
                        whiteSpace: "nowrap"
                      }}
                    >
                      {taxLookupLoading ? "..." : "Tra MST"}
                    </button>
                  </div>
                  {taxLookupError && <div style={{ fontSize: 10.5, color: "#dc2626", marginTop: 2 }}>{taxLookupError}</div>}
                  {taxLookupSuccess && <div style={{ fontSize: 10.5, color: "#059669", marginTop: 2 }}>{taxLookupSuccess}</div>}
                </div>

                <div>
                  <label style={{ fontSize: 11.5, fontWeight: 600, color: "#475569", display: "block", marginBottom: 3 }}>Tên Khách hàng / Doanh nghiệp thu mua *</label>
                  <input
                    type="text"
                    required
                    placeholder="VD: Công ty Cổ phần Sữa Việt Nam..."
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    style={{ padding: "6px 8px", fontSize: 12.5 }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: 11.5, fontWeight: 600, color: "#475569", display: "block", marginBottom: 3 }}>Sản phẩm xuất bán</label>
                  <select value={productType} onChange={(e) => handleProductChange(e.target.value as any)} style={{ padding: "6px 8px", fontSize: 12.5, fontWeight: 700 }}>
                    <optgroup label="Nhóm Dầu Dừa">
                      <option value="CRUDE_OIL">Dầu thô xuất xưởng</option>
                      <option value="FILTERED_OIL">Dầu lọc sạch</option>
                    </optgroup>
                    <optgroup label="Nhóm Cám Dừa">
                      <option value="MEAL_BROWN">Cám nâu</option>
                      <option value="MEAL_WHITE">Cám trắng</option>
                      <option value="MEAL_WHOLE">Cám nguyên</option>
                    </optgroup>
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: 11.5, fontWeight: 600, color: "#475569", display: "block", marginBottom: 3 }}>ĐVT</label>
                  <input type="text" value={unit} onChange={(e) => setUnit(e.target.value)} style={{ padding: "6px 6px", fontSize: 12.5, textAlign: "center" }} />
                </div>

                <div>
                  <label style={{ fontSize: 11.5, fontWeight: 600, color: "#475569", display: "block", marginBottom: 3 }}>Số lượng ({unit})</label>
                  <input
                    type="number"
                    required
                    min="1"
                    value={quantity}
                    onChange={(e) => setQuantity(Number(e.target.value))}
                    className="tabular-nums"
                    style={{ padding: "6px 8px", fontSize: 12.5, textAlign: "right", fontWeight: 700 }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: 11.5, fontWeight: 600, color: "#475569", display: "block", marginBottom: 3 }}>Đơn giá (đ/{unit}) *</label>
                  <input
                    type="number"
                    required
                    min="100"
                    value={unitPrice}
                    onChange={(e) => setUnitPrice(Number(e.target.value))}
                    className="tabular-nums"
                    style={{ padding: "6px 8px", fontSize: 12.5, textAlign: "right", fontWeight: 700 }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: 11.5, fontWeight: 600, color: "#475569", display: "block", marginBottom: 3 }}>VAT (%)</label>
                  <select
                    value={vatRate}
                    disabled={docType !== "VAT_INVOICE"}
                    onChange={(e) => setVatRate(Number(e.target.value))}
                    style={{ padding: "6px 6px", fontSize: 12.5 }}
                  >
                    <option value={0}>0%</option>
                    <option value={8}>8%</option>
                    <option value={10}>10%</option>
                  </select>
                </div>
              </div>

              {/* Hàng 3: Ghi chú + Tổng hợp tiền & Nút Xuất Hóa Đơn */}
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", paddingTop: 4, borderTop: "1px solid #f1f5f9" }}>
                <input
                  type="text"
                  placeholder="Ghi chú / Số hợp đồng / Biển số xe bồn nhận dầu (VD: Xe 63C-123.45)..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  style={{ flex: "1 1 280px", padding: "6px 10px", fontSize: 12.5, borderRadius: 6, border: "1px solid var(--line)" }}
                />

                <div className="tabular-nums" style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 12.5, background: "#f8fafc", padding: "5px 12px", borderRadius: 6, border: "1px solid #e2e8f0" }}>
                  <span style={{ color: "#475569" }}>Chưa thuế: <strong>{subtotal.toLocaleString("vi-VN")} đ</strong></span>
                  <span style={{ color: "#cbd5e1" }}>|</span>
                  <span style={{ color: "#475569" }}>VAT ({docType === "VAT_INVOICE" ? vatRate : 0}%): <strong>{vatAmount.toLocaleString("vi-VN")} đ</strong></span>
                  <span style={{ color: "#cbd5e1" }}>|</span>
                  <span style={{ color: "#059669", fontSize: 13.5, fontWeight: 800 }}>Tổng TT: {totalAmount.toLocaleString("vi-VN")} đ</span>
                </div>

                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    type="button"
                    className="button"
                    onClick={() => {
                      setCustomerName("");
                      setTaxCode("");
                      setTaxLookupError(null);
                      setTaxLookupSuccess(null);
                      setDescription("");
                    }}
                    style={{ padding: "6px 12px", fontSize: 12.5 }}
                  >
                    Làm mới
                  </button>
                  <button
                    type="submit"
                    className="button primary"
                    disabled={submitting}
                    style={{ padding: "6px 14px", fontSize: 13, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 6, whiteSpace: "nowrap" }}
                  >
                    <AppIcon name="Check" size={14} />
                    {submitting ? "Đang lưu..." : "Xác Nhận Xuất Hóa Đơn"}
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>

        {/* Toolbar & Filter */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, gap: 10, flexWrap: "wrap" }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flex: "1 1 680px", flexWrap: "wrap" }}>
            <input
              type="text"
              placeholder="Tìm theo số HĐ, tên khách hàng, MST..."
              value={searchTerm}
              onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
              style={{ padding: "6px 12px", borderRadius: 6, border: "1px solid var(--line)", width: 240, fontSize: 13 }}
            />
            <select
              value={filterPayment}
              onChange={(e) => setFilterPayment(e.target.value)}
              style={{ padding: "6px 10px", borderRadius: 6, border: "1px solid var(--line)", fontSize: 13, width: "auto" }}
            >
              <option value="ALL">Tất cả thanh toán</option>
              <option value="PAID">Đã thu đủ (PAID)</option>
              <option value="PARTIAL">Đã thu 1 phần (PARTIAL)</option>
              <option value="UNPAID">Chưa thu (UNPAID)</option>
              <option value="OVERDUE">Quá hạn thanh toán (OVERDUE)</option>
            </select>
            <select
              value={filterProduct}
              onChange={(e) => { setFilterProduct(e.target.value); setCurrentPage(1); }}
              style={{ padding: "6px 10px", borderRadius: 6, border: "1px solid var(--line)", fontSize: 13, width: "auto" }}
            >
              <option value="ALL">Tất cả sản phẩm</option>
              <option value="ALL_OIL">Nhóm Dầu Dừa (Thô &amp; Lọc)</option>
              <option value="CRUDE_OIL">-- Dầu thô</option>
              <option value="FILTERED_OIL">-- Dầu lọc</option>
              <option value="ALL_MEAL">Nhóm Cám Dừa (3 loại)</option>
              <option value="MEAL_BROWN">-- Cám nâu</option>
              <option value="MEAL_WHITE">-- Cám trắng</option>
              <option value="MEAL_WHOLE">-- Cám nguyên</option>
            </select>
            <select
              value={filterDueStatus}
              onChange={(e) => { setFilterDueStatus(e.target.value); setCurrentPage(1); }}
              style={{ padding: "6px 10px", borderRadius: 6, border: "1px solid var(--line)", fontSize: 13, width: "auto" }}
            >
              <option value="ALL">Tất cả hạn TT</option>
              <option value="OVERDUE">Đã quá hạn</option>
              <option value="DUE_SOON">Sắp đến hạn (≤ 7 ngày)</option>
              <option value="ON_TIME">Còn hạn (&gt; 7 ngày)</option>
              <option value="PAID">Đã tất toán</option>
            </select>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 4, background: "#ffffff", border: "1px solid var(--line)", borderRadius: 6, padding: "2px 6px" }}>
              <select
                value={dateFilterField}
                onChange={(e) => { setDateFilterField(e.target.value as "voucherDate" | "dueDate"); setCurrentPage(1); }}
                style={{ border: "none", background: "transparent", fontSize: 12.5, fontWeight: 600, color: "#334155", outline: "none", cursor: "pointer", width: "auto" }}
              >
                <option value="voucherDate">Ngày lập:</option>
                <option value="dueDate">Hạn TT:</option>
              </select>
              <input
                type="date"
                value={filterDateFrom}
                onChange={(e) => { setFilterDateFrom(e.target.value); setCurrentPage(1); }}
                title="Từ ngày"
                style={{ border: "none", fontSize: 12, color: "#0f172a", outline: "none", padding: "3px 2px", width: "auto" }}
              />
              <span style={{ color: "#94a3b8", fontSize: 12 }}>–</span>
              <input
                type="date"
                value={filterDateTo}
                onChange={(e) => { setFilterDateTo(e.target.value); setCurrentPage(1); }}
                title="Đến ngày"
                style={{ border: "none", fontSize: 12, color: "#0f172a", outline: "none", padding: "3px 2px", width: "auto" }}
              />
              {(filterDateFrom || filterDateTo) && (
                <button
                  type="button"
                  onClick={() => { setFilterDateFrom(""); setFilterDateTo(""); setCurrentPage(1); }}
                  title="Xóa lọc ngày"
                  style={{ border: "none", background: "#f1f5f9", color: "#475569", borderRadius: 4, padding: "2px 6px", fontSize: 11, cursor: "pointer", fontWeight: 600 }}
                >
                  ✕
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Invoices Data Table */}
        <div
          className="table-card"
          style={{
            background: "#ffffff",
            borderRadius: "10px",
            border: "1px solid #cbd5e1",
            boxShadow: "0 4px 16px rgba(15, 23, 42, 0.07)",
            overflow: "hidden"
          }}
        >
          <div className="table-scroll" style={{ overflowX: "auto", width: "100%" }}>
            <table className="data-table compact tabular-nums" style={{ width: "100%" }}>
              <thead style={{ background: "#edf5f2", borderBottom: "1px solid #d1fae5" }}>
                <tr>
                  <th style={{ width: 130, whiteSpace: "nowrap" }}>Chứng từ</th>
                  <th
                    onClick={() => {
                      if (sortField === "voucherDate") {
                        setSortDir(sortDir === "asc" ? "desc" : "asc");
                      } else {
                        setSortField("voucherDate");
                        setSortDir("desc");
                      }
                    }}
                    style={{ width: 100, whiteSpace: "nowrap", cursor: "pointer", userSelect: "none" }}
                    title="Bấm để sắp xếp theo Ngày lập"
                  >
                    Ngày lập {sortField === "voucherDate" ? (sortDir === "asc" ? "↑" : "↓") : "↕"}
                  </th>
                  <th
                    onClick={() => {
                      if (sortField === "dueDate") {
                        setSortDir(sortDir === "asc" ? "desc" : "asc");
                      } else {
                        setSortField("dueDate");
                        setSortDir("asc");
                      }
                    }}
                    style={{ width: 120, whiteSpace: "nowrap", cursor: "pointer", userSelect: "none" }}
                    title="Bấm để sắp xếp theo Hạn thanh toán"
                  >
                    Hạn TT {sortField === "dueDate" ? (sortDir === "asc" ? "↑" : "↓") : "↕"}
                  </th>
                  <th style={{ minWidth: 190 }}>Khách hàng / MST</th>
                  <th style={{ width: 120, whiteSpace: "nowrap" }}>Sản phẩm</th>
                  <th style={{ width: 125, textAlign: "right", whiteSpace: "nowrap" }}>KL &amp; Đơn giá</th>
                  <th style={{ width: 130, textAlign: "right", whiteSpace: "nowrap" }}>Tổng tiền (VNĐ)</th>
                  <th style={{ width: 125, textAlign: "center", whiteSpace: "nowrap" }}>Thanh toán</th>
                  <th style={{ width: 110, textAlign: "center", whiteSpace: "nowrap" }}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {pagedInvoices.map((inv) => {
                  const rawDef = PRODUCT_DEFINITIONS[inv.productType];
                  const def = rawDef ? {
                    ...rawDef,
                    name: rawDef.name.replace(/^Dầu dừa /i, "Dầu ").replace(/^Cám dừa /i, "Cám ")
                  } : {
                    name: inv.productName || "Sản phẩm",
                    category: "OIL",
                    badgeColor: "#0369a1",
                    badgeBg: "#e0f2fe",
                    badgeBorder: undefined
                  };

                  const isRowOverdue = inv.paymentStatus !== "PAID" && inv.isOverdue;

                  return (
                    <tr
                      key={inv.id}
                      style={
                        isRowOverdue
                          ? { backgroundColor: "#fef2f2" }
                          : undefined
                      }
                    >
                      {/* 1. Chứng từ */}
                      <td style={isRowOverdue ? { borderLeft: "3px solid #dc2626" } : undefined}>
                        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 3 }}>
                          <strong style={{ fontFamily: "monospace", fontSize: 13, color: "#0f172a", whiteSpace: "nowrap" }}>
                            {inv.voucherNo}
                          </strong>
                          {inv.invoiceSeries && (
                            <span
                              style={{
                                display: "inline-block",
                                padding: "1px 6px",
                                borderRadius: 4,
                                fontSize: 10.5,
                                fontWeight: 600,
                                background: "#f1f5f9",
                                color: "#475569",
                                border: "1px solid #e2e8f0",
                                whiteSpace: "nowrap"
                              }}
                            >
                              {inv.invoiceSeries}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* 2. Ngày lập */}
                      <td style={{ whiteSpace: "nowrap", fontSize: 12.5, color: "#334155", fontWeight: 500 }}>
                        {inv.voucherDate}
                      </td>

                      {/* 3. Hạn thanh toán */}
                      <td style={{ whiteSpace: "nowrap" }}>
                        <div style={{ fontSize: 12.5, color: isRowOverdue ? "#be123c" : "#334155", fontWeight: isRowOverdue ? 700 : 500 }}>
                          {inv.dueDate || "-"}
                        </div>
                        <div style={{ marginTop: 2 }}>
                          {inv.paymentStatus === "PAID" ? (
                            <span style={{ color: "#64748b", fontSize: 10.5 }}>Đã tất toán</span>
                          ) : inv.isOverdue ? (
                            <span style={{ fontSize: 10.5, fontWeight: 700, color: "#be123c", background: "#ffe4e6", padding: "1px 5px", borderRadius: 3 }}>
                              Quá hạn {inv.overdueDays}N
                            </span>
                          ) : (
                            <span style={{ fontSize: 10.5, color: "#0369a1", background: "#f0f9ff", padding: "1px 5px", borderRadius: 3 }}>
                              Còn {inv.daysUntilDue}N
                            </span>
                          )}
                        </div>
                      </td>

                      {/* 2. Khách hàng / MST */}
                      <td>
                        <div style={{ fontWeight: 600, color: "#1e293b", fontSize: 13 }}>{inv.customerName}</div>
                        <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 3 }}>
                          {inv.taxCode ? `MST: ${inv.taxCode}` : "Khách lẻ / Chưa có MST"}
                        </div>
                      </td>

                      {/* 3. Sản phẩm */}
                      <td>
                        <span
                          style={{
                            padding: "3px 8px",
                            borderRadius: 4,
                            fontSize: 11.5,
                            fontWeight: 700,
                            background: def.badgeBg,
                            color: def.badgeColor,
                            border: def.badgeBorder ? `1px solid ${def.badgeBorder}` : "1px solid transparent",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            whiteSpace: "nowrap"
                          }}
                        >
                          {def.category === "OIL" ? (
                            <AppIcon name="Droplet" size={13} />
                          ) : (
                            <AppIcon name="Leaf" size={13} />
                          )}
                          {def.name}
                        </span>
                      </td>

                      {/* 4. Khối lượng & Đơn giá */}
                      <td style={{ textAlign: "right" }}>
                        <div style={{ fontWeight: 600, color: "#0f172a", fontSize: 13, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                          {inv.quantity.toLocaleString("vi-VN")} {inv.unit}
                        </div>
                        <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 2, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                          × {inv.unitPrice.toLocaleString("vi-VN")} đ
                        </div>
                      </td>

                      {/* 5. Tổng tiền */}
                      <td style={{ textAlign: "right" }}>
                        <div style={{ fontWeight: 700, color: "#0f172a", fontSize: 13.5, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                          {inv.totalAmount.toLocaleString("vi-VN")} đ
                        </div>
                        <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 2, whiteSpace: "nowrap" }}>
                          VAT: {inv.vatRate}%
                        </div>
                      </td>

                      {/* 6. Thanh toán */}
                      <td style={{ textAlign: "center" }}>
                        {inv.paymentStatus === "PAID" ? (
                          <span
                            style={{
                              display: "inline-block",
                              padding: "3px 9px",
                              borderRadius: 9999,
                              fontSize: 11,
                              fontWeight: 700,
                              whiteSpace: "nowrap",
                              background: "#dcfce7",
                              color: "#15803d",
                              border: "1px solid #bbf7d0"
                            }}
                          >
                            Đã thu đủ
                          </span>
                        ) : inv.paymentStatus === "PARTIAL" ? (
                          <div>
                            <span
                              style={{
                                display: "inline-block",
                                padding: "2px 8px",
                                borderRadius: 9999,
                                fontSize: 11,
                                fontWeight: 700,
                                whiteSpace: "nowrap",
                                background: "#fef3c7",
                                color: "#92400e",
                                border: "1px solid #fde68a"
                              }}
                            >
                              Thu 1 phần
                            </span>
                            <div style={{ fontSize: 10.5, marginTop: 2, color: "#b45309", fontWeight: 600, whiteSpace: "nowrap" }}>
                              Còn nợ: {(inv.remainingAmount || (inv.totalAmount - inv.paidAmount)).toLocaleString("vi-VN")} đ
                            </div>
                          </div>
                        ) : (
                          <div>
                            <span
                              style={{
                                display: "inline-block",
                                padding: "2px 8px",
                                borderRadius: 9999,
                                fontSize: 11,
                                fontWeight: 700,
                                whiteSpace: "nowrap",
                                background: "#fee2e2",
                                color: "#b91c1c",
                                border: "1px solid #fecaca"
                              }}
                            >
                              Chưa thu
                            </span>
                            <div style={{ fontSize: 10.5, marginTop: 2, color: "#b91c1c", whiteSpace: "nowrap" }}>
                              Nợ: {inv.totalAmount.toLocaleString("vi-VN")} đ
                            </div>
                          </div>
                        )}
                      </td>

                      {/* 7. Thao tác */}
                      <td style={{ textAlign: "center" }}>
                        {inv.paymentStatus !== "PAID" ? (
                          <button
                            type="button"
                            className="button"
                            style={{
                              padding: "4px 8px",
                              fontSize: 11,
                              background: "#059669",
                              color: "#fff",
                              border: "none",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                              borderRadius: 4,
                              cursor: "pointer",
                              fontWeight: 600,
                              whiteSpace: "nowrap"
                            }}
                            onClick={() => handleOpenPayment(inv)}
                          >
                            <AppIcon name="Coins" size={12} />
                            {inv.paymentStatus === "PARTIAL" ? "Thu tiếp" : "Thu tiền"}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="button"
                            onClick={() => setViewHistoryInvoice(inv)}
                            title="Bấm để xem lịch sử thanh toán"
                            style={{
                              padding: "3px 8px",
                              fontSize: 11,
                              color: "#475569",
                              background: "#f8fafc",
                              border: "1px solid #cbd5e1",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                              whiteSpace: "nowrap"
                            }}
                          >
                            <AppIcon name="FileText" size={12} />
                            {inv.paymentVouchers?.[0]?.voucherNo || "Chi tiết"}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={9} style={{ textAlign: "center", padding: "24px", color: "var(--muted)" }}>
                      {loading ? "Đang tải danh sách hóa đơn bán hàng..." : "Không có hóa đơn nào khớp với bộ lọc."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <Pagination
            currentPage={currentPage}
            totalItems={filtered.length}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
            onPageSizeChange={setPageSize}
          />
        </div>

        {/* Modal: Lập Phiếu Thu / Báo Có Thanh Toán (Hỗ trợ Trả 1 phần / Trả góp) */}
        {payingInvoice && (() => {
          const paidBefore = payingInvoice.paidAmount || 0;
          const currentRemaining = payingInvoice.remainingAmount !== undefined ? payingInvoice.remainingAmount : (payingInvoice.totalAmount - paidBefore);
          const afterThisPayment = Math.max(0, currentRemaining - (paymentAmount || 0));

          return (
            <div
              style={{
                position: "fixed",
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                background: "rgba(0, 0, 0, 0.5)",
                display: "grid",
                placeItems: "center",
                zIndex: 1000
              }}
            >
              <div
                style={{
                  background: "#ffffff",
                  borderRadius: 10,
                  width: "90%",
                  maxWidth: 540,
                  boxShadow: "0 20px 40px rgba(0, 0, 0, 0.25)",
                  padding: 24,
                  maxHeight: "90vh",
                  overflowY: "auto"
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, borderBottom: "1px solid var(--line)", paddingBottom: 10 }}>
                  <div>
                    <h3 style={{ margin: 0, color: "var(--ink)", fontSize: 16, display: "flex", alignItems: "center", gap: 8 }}>
                      <AppIcon name="Coins" size={18} style={{ color: "#0f7bbf" }} />
                      Lập Phiếu Thu Tiền Bán Hàng / Thu Nợ
                    </h3>
                    <p style={{ margin: "2px 0 0", fontSize: 12, color: "var(--muted)" }}>
                      Hóa đơn: <strong>{payingInvoice.voucherNo}</strong> • Khách: <strong>{payingInvoice.customerName}</strong>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPayingInvoice(null)}
                    style={{ background: "none", border: "none", fontSize: 18, cursor: "pointer", display: "grid", placeItems: "center", padding: 4 }}
                  >
                    <AppIcon name="X" size={18} />
                  </button>
                </div>

                {/* 4-Box Summary Card */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 8, marginBottom: 14 }}>
                  <div style={{ background: "#f8fafc", padding: "8px 12px", borderRadius: 6, border: "1px solid #e2e8f0" }}>
                    <div style={{ fontSize: 11, color: "var(--muted)" }}>Tổng tiền hóa đơn:</div>
                    <div className="tabular-nums" style={{ fontSize: 14, fontWeight: 700, color: "#0f172a" }}>
                      {payingInvoice.totalAmount.toLocaleString("vi-VN")} đ
                    </div>
                  </div>
                  <div style={{ background: "#f0fdf4", padding: "8px 12px", borderRadius: 6, border: "1px solid #bbf7d0" }}>
                    <div style={{ fontSize: 11, color: "#166534" }}>Đã thu các đợt trước:</div>
                    <div className="tabular-nums" style={{ fontSize: 14, fontWeight: 700, color: "#166534" }}>
                      {paidBefore.toLocaleString("vi-VN")} đ
                    </div>
                  </div>
                  <div style={{ background: "#eff6ff", padding: "8px 12px", borderRadius: 6, border: "1px solid #bfdbfe" }}>
                    <div style={{ fontSize: 11, color: "#1d4ed8" }}>Còn nợ cần thu:</div>
                    <div className="tabular-nums" style={{ fontSize: 15, fontWeight: 800, color: "#1d4ed8" }}>
                      {currentRemaining.toLocaleString("vi-VN")} đ
                    </div>
                  </div>
                  <div style={{ background: afterThisPayment === 0 ? "#ecfdf5" : "#fffbeb", padding: "8px 12px", borderRadius: 6, border: `1px solid ${afterThisPayment === 0 ? "#a7f3d0" : "#fef08a"}` }}>
                    <div style={{ fontSize: 11, color: afterThisPayment === 0 ? "#065f46" : "#854d0e" }}>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><AppIcon name={afterThisPayment === 0 ? "CheckCircle2" : "Clock"} size={12} /> {afterThisPayment === 0 ? "Sẽ hoàn tất công nợ:" : "Còn nợ lại sau đợt này:"}</span>
                    </div>
                    <div className="tabular-nums" style={{ fontSize: 14, fontWeight: 700, color: afterThisPayment === 0 ? "#065f46" : "#b45309" }}>
                      {afterThisPayment.toLocaleString("vi-VN")} đ
                    </div>
                  </div>
                </div>

                <form onSubmit={handleExecutePayment} style={{ display: "grid", gap: 12 }}>
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                      <label style={{ fontSize: 12, fontWeight: 700, color: "var(--ink)" }}>
                        Số tiền thu đợt này (VNĐ) *
                      </label>
                      <div style={{ display: "flex", gap: 4 }}>
                        <button
                          type="button"
                          onClick={() => setPaymentAmount(currentRemaining)}
                          style={{ fontSize: 10, padding: "2px 6px", background: "#f0fdf4", border: "1px solid #86efac", borderRadius: 4, cursor: "pointer", color: "#166534", fontWeight: 700 }}
                        >
                          Thu đủ 100%
                        </button>
                        <button
                          type="button"
                          onClick={() => setPaymentAmount(Math.round(currentRemaining * 0.5))}
                          style={{ fontSize: 10, padding: "2px 6px", background: "#f8fafc", border: "1px solid #cbd5e1", borderRadius: 4, cursor: "pointer", color: "#334155" }}
                        >
                          Thu 50%
                        </button>
                        <button
                          type="button"
                          onClick={() => setPaymentAmount(Math.round(currentRemaining * 0.3))}
                          style={{ fontSize: 10, padding: "2px 6px", background: "#f8fafc", border: "1px solid #cbd5e1", borderRadius: 4, cursor: "pointer", color: "#334155" }}
                        >
                          Thu 30%
                        </button>
                        <button
                          type="button"
                          onClick={() => setPaymentAmount(Math.round(currentRemaining * 0.2))}
                          style={{ fontSize: 10, padding: "2px 6px", background: "#f8fafc", border: "1px solid #cbd5e1", borderRadius: 4, cursor: "pointer", color: "#334155" }}
                        >
                          Cọc 20%
                        </button>
                      </div>
                    </div>
                    <input
                      type="number"
                      required
                      min={1000}
                      max={currentRemaining}
                      value={paymentAmount || ""}
                      onChange={(e) => setPaymentAmount(Number(e.target.value))}
                      style={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "2px solid #0f7bbf", fontSize: 15, fontWeight: 700, color: "#0f7bbf" }}
                    />
                    <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 2 }}>
                      Thương lái có thể trả từng đợt (ví dụ đặt cọc trước, trả dần gối đầu).
                    </div>
                  </div>

                  <div className="modal-grid-2">
                    <div>
                      <label style={{ fontSize: 12, fontWeight: 700, color: "var(--muted)", display: "block", marginBottom: 4 }}>
                        Ngày thu tiền *
                      </label>
                      <input
                        type="date"
                        required
                        value={paymentDate}
                        onChange={(e) => setPaymentDate(e.target.value)}
                        style={{ width: "100%", padding: "7px 10px", borderRadius: 6, border: "1px solid var(--line)" }}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: 12, fontWeight: 700, color: "var(--muted)", display: "block", marginBottom: 4 }}>
                        Hình thức thanh toán
                      </label>
                      <select
                        value={paymentChannel}
                        onChange={(e) => setPaymentChannel(e.target.value as any)}
                        style={{ width: "100%", padding: "7px 10px", borderRadius: 6, border: "1px solid var(--line)" }}
                      >
                        <option value="bank">Chuyển khoản Ngân hàng (Lập Báo có BC)</option>
                        <option value="cash">Tiền mặt tại xưởng (Lập Phiếu thu PT)</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label style={{ fontSize: 12, fontWeight: 700, color: "var(--muted)", display: "block", marginBottom: 4 }}>
                      Nội dung thu tiền
                    </label>
                    <input
                      type="text"
                      required
                      value={paymentDesc}
                      onChange={(e) => setPaymentDesc(e.target.value)}
                      style={{ width: "100%", padding: "7px 10px", borderRadius: 6, border: "1px solid var(--line)" }}
                    />
                  </div>

                  <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 8 }}>
                    <button type="button" className="button" onClick={() => setPayingInvoice(null)}>
                      Đóng
                    </button>
                    <button type="submit" className="button primary" disabled={paymentSubmitting} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                      <AppIcon name="Check" size={15} />
                      {paymentSubmitting ? "Đang xử lý..." : `Xác Nhận Thu ${paymentAmount > 0 ? paymentAmount.toLocaleString("vi-VN") + " đ" : ""}`}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          );
        })()}

        {/* Modal: Lịch Sử Các Đợt Thu Tiền / Trả Góp */}
        {viewHistoryInvoice && (
          <div
            style={{
              position: "fixed",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              background: "rgba(0, 0, 0, 0.45)",
              display: "grid",
              placeItems: "center",
              zIndex: 1000
            }}
          >
            <div
              style={{
                background: "#ffffff",
                borderRadius: 8,
                width: "90%",
                maxWidth: 580,
                boxShadow: "0 20px 40px rgba(0, 0, 0, 0.25)",
                padding: 24,
                maxHeight: "90vh",
                overflowY: "auto"
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, borderBottom: "1px solid var(--line)", paddingBottom: 8 }}>
                <div>
                  <h3 style={{ margin: 0, color: "var(--ink)", fontSize: 16, display: "flex", alignItems: "center", gap: 8 }}>
                    <AppIcon name="FileText" size={18} style={{ color: "#0f7bbf" }} />
                    Lịch Sử Các Đợt Thu Tiền Hóa Đơn
                  </h3>
                  <p style={{ margin: "2px 0 0", fontSize: 12, color: "var(--muted)" }}>
                    HĐ: <strong>{viewHistoryInvoice.voucherNo}</strong> • Khách: <strong>{viewHistoryInvoice.customerName}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setViewHistoryInvoice(null)}
                  style={{ background: "none", border: "none", fontSize: 18, cursor: "pointer", display: "grid", placeItems: "center", padding: 4 }}
                >
                  <AppIcon name="X" size={18} />
                </button>
              </div>

              {/* Summary overview */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, marginBottom: 14 }}>
                <div style={{ background: "#f8fafc", padding: "8px 12px", borderRadius: 6, border: "1px solid #e2e8f0" }}>
                  <div style={{ fontSize: 11, color: "var(--muted)" }}>Tổng tiền HĐ:</div>
                  <strong className="tabular-nums" style={{ fontSize: 14 }}>{viewHistoryInvoice.totalAmount.toLocaleString("vi-VN")} đ</strong>
                </div>
                <div style={{ background: "#f0fdf4", padding: "8px 12px", borderRadius: 6, border: "1px solid #bbf7d0" }}>
                  <div style={{ fontSize: 11, color: "#166534" }}>Đã thu:</div>
                  <strong className="tabular-nums" style={{ fontSize: 14, color: "#166534" }}>{(viewHistoryInvoice.paidAmount || 0).toLocaleString("vi-VN")} đ</strong>
                </div>
                <div style={{ background: (viewHistoryInvoice.remainingAmount || 0) > 0 ? "#fef2f2" : "#f0fdf4", padding: "8px 12px", borderRadius: 6, border: `1px solid ${(viewHistoryInvoice.remainingAmount || 0) > 0 ? "#fecaca" : "#bbf7d0"}` }}>
                  <div style={{ fontSize: 11, color: (viewHistoryInvoice.remainingAmount || 0) > 0 ? "#b91c1c" : "#166534" }}>Còn nợ:</div>
                  <strong className="tabular-nums" style={{ fontSize: 14, color: (viewHistoryInvoice.remainingAmount || 0) > 0 ? "#b91c1c" : "#166534" }}>
                    {(viewHistoryInvoice.remainingAmount !== undefined ? viewHistoryInvoice.remainingAmount : Math.max(0, viewHistoryInvoice.totalAmount - (viewHistoryInvoice.paidAmount || 0))).toLocaleString("vi-VN")} đ
                  </strong>
                </div>
              </div>

              {/* Installments table */}
              {viewHistoryInvoice.paymentVouchers && viewHistoryInvoice.paymentVouchers.length > 0 ? (
                <div style={{ border: "1px solid var(--line)", borderRadius: 6, overflow: "hidden" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                    <thead>
                      <tr style={{ background: "#f1f5f9", textAlign: "left" }}>
                        <th style={{ padding: "6px 10px" }}>Đợt</th>
                        <th style={{ padding: "6px 10px" }}>Số CT</th>
                        <th style={{ padding: "6px 10px" }}>Ngày thu</th>
                        <th style={{ padding: "6px 10px" }}>Hình thức</th>
                        <th style={{ padding: "6px 10px", textAlign: "right" }}>Số tiền</th>
                      </tr>
                    </thead>
                    <tbody>
                      {viewHistoryInvoice.paymentVouchers.map((pv, idx) => (
                        <tr key={pv.voucherNo || idx} style={{ borderTop: "1px solid #f1f5f9" }}>
                          <td style={{ padding: "8px 10px", fontWeight: 700 }}>Đợt {idx + 1}</td>
                          <td style={{ padding: "8px 10px", color: "#0f7bbf", fontWeight: 600 }}>{pv.voucherNo}</td>
                          <td style={{ padding: "8px 10px" }}>{pv.date}</td>
                          <td style={{ padding: "8px 10px" }}>
                            <span style={{ padding: "2px 6px", borderRadius: 4, background: pv.voucherType === "BC" ? "#e0f2fe" : "#fef3c7", color: pv.voucherType === "BC" ? "#0369a1" : "#92400e", fontSize: 10, fontWeight: 700 }}>
                              {pv.voucherType === "BC" ? "Ngân hàng (BC)" : "Tiền mặt (PT)"}
                            </span>
                          </td>
                          <td style={{ padding: "8px 10px", textAlign: "right", fontWeight: 700, color: "#166534" }} className="tabular-nums">
                            {pv.amount.toLocaleString("vi-VN")} đ
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p style={{ textAlign: "center", color: "var(--muted)", margin: "20px 0" }}>Chưa có đợt thanh toán nào.</p>
              )}

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
                {(viewHistoryInvoice.remainingAmount || 0) > 0 && (
                  <button
                    type="button"
                    className="button primary"
                    onClick={() => {
                      const inv = viewHistoryInvoice;
                      setViewHistoryInvoice(null);
                      handleOpenPayment(inv);
                    }}
                    style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                  >
                    <AppIcon name="Coins" size={14} />
                    Thu Tiếp Đợt Mới
                  </button>
                )}
                <button type="button" className="button" onClick={() => setViewHistoryInvoice(null)}>
                  Đóng
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
