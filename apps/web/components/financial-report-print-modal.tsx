"use client";

import React, { useRef, useState } from "react";
import { AppIcon } from "./icons";

export interface FinancialReportModalData {
  period: string;
  exportTimestamp: string;
  workshop: {
    name: string;
    taxCode: string;
    address: string;
    manager: string;
  };
  summary: {
    totalNetCost: number;
    totalCrudeOilKg: number;
    totalCrudeOilLiters: number;
    oilYieldRateAvg: number;
    unitCostPerKg: number;
    targetUnitCost: number;
  };
  costElements: Array<{
    id: string;
    code: string;
    name: string;
    actualAmount: number;
    unitRate: number;
    note: string;
  }>;
  pnl: {
    crudeOilRevenue: number;
    filteredOilRevenue: number;
    byproductRevenue: number;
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
  vatSummary: {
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
  };
}

const fmt = (n: number) => {
  if (!n || Math.round(n) === 0) return "0";
  const rounded = Math.round(n);
  return rounded < 0 ? `(${Math.abs(rounded).toLocaleString("vi-VN")})` : rounded.toLocaleString("vi-VN");
};

const FONT_STACK = '"Times New Roman", Times, serif';

const b02HeaderCell: React.CSSProperties = {
  border: "1px solid #000000",
  padding: "5px 6px",
  textAlign: "center",
  fontWeight: 700,
  fontSize: "11pt",
  color: "#000000",
  verticalAlign: "middle",
  lineHeight: 1.25
};

const b02NumCell: React.CSSProperties = {
  border: "1px solid #000000",
  padding: "2px 6px",
  textAlign: "center",
  fontWeight: 400,
  fontSize: "10.5pt",
  color: "#000000"
};

// Exact TT200 B 02 - DN body cells: solid 1px vertical black dividers, NO horizontal lines between rows
const b02BodyCell: React.CSSProperties = {
  borderLeft: "1px solid #000000",
  borderRight: "1px solid #000000",
  borderTop: "none",
  borderBottom: "none",
  padding: "3px 6px",
  fontSize: "11pt",
  color: "#000000",
  lineHeight: 1.35,
  verticalAlign: "top"
};

const gridTh: React.CSSProperties = {
  border: "1px solid #000000",
  padding: "5px 6px",
  textAlign: "center",
  fontWeight: 700,
  fontSize: "10.5pt",
  color: "#000000",
  verticalAlign: "middle"
};

const gridTd: React.CSSProperties = {
  border: "1px solid #000000",
  padding: "4px 6px",
  fontSize: "10.5pt",
  color: "#000000",
  verticalAlign: "top"
};

export function FinancialReportPrintModal({
  data,
  onClose
}: {
  data: FinancialReportModalData | null;
  onClose: () => void;
}) {
  const [sheetTab, setSheetTab] = useState<"B02_DN" | "APPENDIX">("B02_DN");
  const printContentRef = useRef<HTMLDivElement>(null);

  if (!data) return null;

  const dt = new Date(data.exportTimestamp || new Date());
  const day = String(dt.getDate()).padStart(2, "0");
  const month = String(dt.getMonth() + 1).padStart(2, "0");
  const year = dt.getFullYear();

  const periodLabel =
    data.period === "1M"
      ? `Tháng ${month} năm ${year}`
      : data.period === "3M"
        ? `Quý IV năm ${year} (3 tháng gần nhất)`
        : data.period === "6M"
          ? `6 tháng năm ${year}`
          : `Năm ${year}`;

  // Statutory TT200 B 02 - DN line calculations
  const c01 = Math.round(data.pnl.totalRevenue);
  const c02 = 0;
  const c10 = c01 - c02;
  // Giá vốn hàng bán (11) = Nguyên liệu + Chế biến Ép/Lọc + Khấu hao máy móc SX
  const c11 = Math.round(
    data.pnl.rawMaterialCost + data.pnl.processingCostTotal + data.pnl.periodDepreciation
  );
  const c20 = c10 - c11;
  const c21 = 0;
  const c22 = 0;
  const c23 = 0;
  const c25 = 0;
  const c26 = Math.round(data.pnl.overheadCost);
  const c30 = c20 + (c21 - c22) - (c25 + c26);
  const c31 = 0;
  const c32 = 0;
  const c40 = c31 - c32;
  const c50 = c30 + c40;
  // Thuế TNDN hiện hành tạm tính 20% nếu có lãi
  const c51 = c50 > 0 ? Math.round(c50 * 0.2) : 0;
  const c52 = 0;
  const c60 = c50 - c51 - c52;

  const b02Rows: Array<{
    label: string;
    code: string;
    note?: string;
    val: number | null;
    prev?: number | null;
    isSub?: boolean;
  }> = [
    { label: "1. Doanh thu bán hàng và cung cấp dịch vụ", code: "01", note: "VI.1", val: c01 },
    { label: "2. Các khoản giảm trừ doanh thu", code: "02", val: c02 },
    { label: "3. Doanh thu thuần về bán hàng và cung cấp dịch vụ (10 = 01 - 02)", code: "10", val: c10 },
    { label: "4. Giá vốn hàng bán", code: "11", note: "VI.3", val: c11 },
    { label: "5. Lợi nhuận gộp về bán hàng và cung cấp dịch vụ (20 = 10 - 11)", code: "20", val: c20 },
    { label: "6. Doanh thu hoạt động tài chính", code: "21", val: c21 },
    { label: "7. Chi phí tài chính", code: "22", val: c22 },
    { label: "- Trong đó: Chi phí lãi vay", code: "23", val: c23, isSub: true },
    { label: "8. Chi phí bán hàng", code: "25", val: c25 },
    { label: "9. Chi phí quản lý doanh nghiệp", code: "26", note: "VI.8", val: c26 },
    { label: "10. Lợi nhuận thuần từ hoạt động kinh doanh {30 = 20 + (21 - 22) - (25 + 26)}", code: "30", val: c30 },
    { label: "11. Thu nhập khác", code: "31", val: c31 },
    { label: "12. Chi phí khác", code: "32", val: c32 },
    { label: "13. Lợi nhuận khác (40 = 31 - 32)", code: "40", val: c40 },
    { label: "14. Tổng lợi nhuận kế toán trước thuế (50 = 30 + 40)", code: "50", val: c50 },
    { label: "15. Chi phí thuế TNDN hiện hành", code: "51", note: "20%", val: c51 },
    { label: "16. Chi phí thuế TNDN hoãn lại", code: "52", val: c52 },
    { label: "17. Lợi nhuận sau thuế thu nhập doanh nghiệp (60 = 50 - 51 - 52)", code: "60", val: c60 },
    { label: "18. Lãi cơ bản trên cổ phiếu (*)", code: "70", val: null },
    { label: "19. Lãi suy giảm trên cổ phiếu (*)", code: "71", val: null }
  ];

  const handlePrintA4 = () => {
    const contentEl = printContentRef.current;
    if (!contentEl) return;

    const docTitle =
      sheetTab === "B02_DN"
        ? `Mau_B02_DN_BaoCaoKQKD_${data.period}_${year}`
        : `PhuLuc_GiaThanh_ThueGTGT_${data.period}_${year}`;

    const iframe = document.createElement("iframe");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    iframe.setAttribute("aria-hidden", "true");
    document.body.appendChild(iframe);

    const iframeDoc = iframe.contentWindow?.document;
    if (!iframeDoc || !iframe.contentWindow) {
      document.body.removeChild(iframe);
      return;
    }

    iframeDoc.open();
    iframeDoc.write(`<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>${docTitle}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 15mm 15mm 15mm 20mm;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #000000;
      font-family: "Times New Roman", Times, serif;
      font-size: 11pt;
      line-height: 1.35;
    }
    .a4-print-body {
      width: 100%;
      margin: 0 auto;
      padding: 0 !important;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      page-break-inside: avoid;
    }
    tr, td, th {
      page-break-inside: avoid;
    }
  </style>
</head>
<body>
  <div class="a4-print-body">${contentEl.innerHTML}</div>
</body>
</html>`);
    iframeDoc.close();

    iframe.contentWindow.onafterprint = () => {
      setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }, 300);
    };
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    }, 120);
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(15, 23, 42, 0.55)",
        zIndex: 10000,
        display: "flex",
        justifyContent: "center",
        alignItems: "flex-start",
        overflowY: "auto",
        padding: "20px 16px"
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: "#ffffff",
          width: "100%",
          maxWidth: 860,
          borderRadius: 10,
          boxShadow: "0 20px 50px rgba(15, 23, 42, 0.35)",
          overflow: "hidden"
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Action Bar */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 10,
            padding: "12px 20px",
            background: "#f8fafc",
            borderBottom: "1px solid #e2e8f0"
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <AppIcon name="FileText" size={16} style={{ color: "#0f766e" }} />
            <strong style={{ fontSize: 14, color: "#0f172a" }}>
              Xem trước Báo cáo Tài chính (Chuẩn Thông tư 200/2014/TT-BTC)
            </strong>
            <div style={{ display: "inline-flex", background: "#e2e8f0", padding: 3, borderRadius: 6, marginLeft: 6 }}>
              <button
                type="button"
                onClick={() => setSheetTab("B02_DN")}
                style={{
                  border: "none",
                  borderRadius: 4,
                  padding: "4px 10px",
                  fontSize: 12,
                  fontWeight: sheetTab === "B02_DN" ? 700 : 500,
                  background: sheetTab === "B02_DN" ? "#0f766e" : "transparent",
                  color: sheetTab === "B02_DN" ? "#ffffff" : "#334155",
                  cursor: "pointer"
                }}
              >
                Mẫu B 02 – DN (KQKD)
              </button>
              <button
                type="button"
                onClick={() => setSheetTab("APPENDIX")}
                style={{
                  border: "none",
                  borderRadius: 4,
                  padding: "4px 10px",
                  fontSize: 12,
                  fontWeight: sheetTab === "APPENDIX" ? 700 : 500,
                  background: sheetTab === "APPENDIX" ? "#0f766e" : "transparent",
                  color: sheetTab === "APPENDIX" ? "#ffffff" : "#334155",
                  cursor: "pointer"
                }}
              >
                Phụ lục Giá thành &amp; VAT
              </button>
            </div>
          </div>

          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="button primary" onClick={handlePrintA4} style={{ fontSize: 13 }}>
              <AppIcon name="Printer" size={15} />
              In chuẩn A4 (Times New Roman)
            </button>
            <button type="button" className="button" onClick={onClose} style={{ fontSize: 13 }}>
              <AppIcon name="X" size={15} />
              Đóng
            </button>
          </div>
        </div>

        {/* Printable A4 Sheet — Exact TT 200/2014/TT-BTC (Times New Roman, #000000) */}
        <div
          ref={printContentRef}
          style={{
            padding: "32px 42px 38px 52px",
            background: "#ffffff",
            color: "#000000",
            fontFamily: FONT_STACK,
            fontSize: "11pt",
            lineHeight: 1.35
          }}
        >
          {sheetTab === "B02_DN" ? (
            <>
              {/* Header Block: Left Đơn vị báo cáo / Địa chỉ — Right Mẫu số B 02 – DN */}
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: 16,
                  marginBottom: 18
                }}
              >
                <div style={{ width: "54%", fontSize: "11pt", color: "#000000" }}>
                  <div>
                    <strong>Đơn vị báo cáo:</strong> {data.workshop.name}
                  </div>
                  <div style={{ marginTop: 2 }}>
                    <strong>Địa chỉ:</strong> {data.workshop.address}
                  </div>
                  <div style={{ marginTop: 2 }}>
                    <strong>Mã số thuế:</strong> {data.workshop.taxCode}
                  </div>
                </div>
                <div style={{ width: "44%", textAlign: "center", fontSize: "10.5pt", color: "#000000", lineHeight: 1.35 }}>
                  <div style={{ fontWeight: 700, fontSize: "11pt" }}>Mẫu số B 02 – DN</div>
                  <div>(Ban hành theo Thông tư số 200/2014/TT-BTC</div>
                  <div>Ngày 22/12/2014 của Bộ Tài chính)</div>
                </div>
              </div>

              {/* Centered Title & Subtitle */}
              <div style={{ textAlign: "center", marginBottom: 4 }}>
                <div
                  style={{
                    fontWeight: 700,
                    fontSize: "13.5pt",
                    textTransform: "uppercase",
                    color: "#000000",
                    letterSpacing: "0.01em"
                  }}
                >
                  BÁO CÁO KẾT QUẢ HOẠT ĐỘNG KINH DOANH
                </div>
                <div style={{ fontStyle: "italic", fontSize: "11pt", marginTop: 2, color: "#000000" }}>
                  {periodLabel}
                </div>
              </div>

              {/* Right-aligned Unit */}
              <div
                style={{
                  textAlign: "right",
                  fontStyle: "italic",
                  fontSize: "10.5pt",
                  marginBottom: 4,
                  color: "#000000"
                }}
              >
                Đơn vị tính: Đồng Việt Nam
              </div>

              {/* Exact 5-Column Statutory TT 200 B 02 - DN Table */}
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  border: "1px solid #000000",
                  fontFamily: FONT_STACK,
                  color: "#000000"
                }}
              >
                <thead>
                  <tr>
                    <th style={{ ...b02HeaderCell, width: "53%" }}>CHỈ TIÊU</th>
                    <th style={{ ...b02HeaderCell, width: "7%" }}>
                      Mã
                      <br />
                      số
                    </th>
                    <th style={{ ...b02HeaderCell, width: "10%" }}>
                      Thuyết
                      <br />
                      minh
                    </th>
                    <th style={{ ...b02HeaderCell, width: "15%" }}>
                      Năm nay
                      <br />
                      (Kỳ này)
                    </th>
                    <th style={{ ...b02HeaderCell, width: "15%" }}>
                      Năm trước
                      <br />
                      (Kỳ trước)
                    </th>
                  </tr>
                  <tr>
                    <th style={b02NumCell}>1</th>
                    <th style={b02NumCell}>2</th>
                    <th style={b02NumCell}>3</th>
                    <th style={b02NumCell}>4</th>
                    <th style={b02NumCell}>5</th>
                  </tr>
                </thead>
                <tbody>
                  {b02Rows.map((row, idx) => {
                    const isLast = idx === b02Rows.length - 1;
                    const bottomBorder = isLast ? "1px solid #000000" : "none";
                    return (
                      <tr key={row.code}>
                        <td
                          style={{
                            ...b02BodyCell,
                            borderBottom: bottomBorder,
                            paddingLeft: row.isSub ? "18px" : "6px",
                            fontWeight: row.isSub ? 400 : 700
                          }}
                        >
                          {row.isSub ? (
                            <>
                              <em>- Trong đó:</em> Chi phí lãi vay
                            </>
                          ) : (
                            row.label
                          )}
                        </td>
                        <td
                          style={{
                            ...b02BodyCell,
                            borderBottom: bottomBorder,
                            textAlign: "center",
                            fontWeight: row.isSub ? 400 : 700
                          }}
                        >
                          {row.code}
                        </td>
                        <td
                          style={{
                            ...b02BodyCell,
                            borderBottom: bottomBorder,
                            textAlign: "center",
                            fontWeight: 400
                          }}
                        >
                          {row.note || ""}
                        </td>
                        <td
                          style={{
                            ...b02BodyCell,
                            borderBottom: bottomBorder,
                            textAlign: "right",
                            fontWeight: ["10", "20", "30", "50", "60"].includes(row.code) ? 700 : 400,
                            fontVariantNumeric: "tabular-nums"
                          }}
                        >
                          {row.val === null ? "" : fmt(row.val)}
                        </td>
                        <td
                          style={{
                            ...b02BodyCell,
                            borderBottom: bottomBorder,
                            textAlign: "right",
                            fontVariantNumeric: "tabular-nums"
                          }}
                        >
                          {row.prev !== undefined && row.prev !== null ? fmt(row.prev) : ""}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {/* Statutory Footnote & Signature Block (Exact meinvoice.vn B 02 - DN layout) */}
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  marginTop: 10,
                  fontSize: "10.5pt",
                  color: "#000000"
                }}
              >
                <div style={{ fontStyle: "italic" }}>(*) Chỉ áp dụng tại công ty cổ phần</div>
                <div style={{ fontStyle: "italic", textAlign: "center", width: "33%" }}>
                  Lập, ngày {day} tháng {month} năm {year}
                </div>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr 1fr",
                  textAlign: "center",
                  marginTop: 6,
                  fontSize: "11pt",
                  color: "#000000"
                }}
              >
                <div>
                  <div style={{ fontWeight: 700 }}>Người lập biểu</div>
                  <div style={{ fontStyle: "italic", fontSize: "10.5pt" }}>(Ký, họ tên)</div>
                  <div style={{ textAlign: "left", fontSize: "10pt", marginTop: 12, paddingLeft: 12 }}>
                    <div>- Số chứng chỉ hành nghề: ..................</div>
                    <div>- Đơn vị cung cấp dịch vụ kế toán: ......</div>
                  </div>
                </div>
                <div>
                  <div style={{ fontWeight: 700 }}>Kế toán trưởng</div>
                  <div style={{ fontStyle: "italic", fontSize: "10.5pt" }}>(Ký, họ tên)</div>
                  <div style={{ height: 58 }} />
                </div>
                <div>
                  <div style={{ fontWeight: 700 }}>Giám đốc</div>
                  <div style={{ fontStyle: "italic", fontSize: "10.5pt" }}>(Ký, họ tên, đóng dấu)</div>
                  <div style={{ height: 58 }} />
                  <div style={{ fontWeight: 700 }}>{data.workshop.manager}</div>
                </div>
              </div>
            </>
          ) : (
            <>
              {/* Phụ lục 1 & 2: Giá thành 1 kg dầu & Tổng hợp Thuế GTGT (Chuẩn Times New Roman #000000) */}
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 14 }}>
                <div style={{ width: "58%" }}>
                  <div>
                    <strong>Đơn vị báo cáo:</strong> {data.workshop.name}
                  </div>
                  <div>
                    <strong>Mã số thuế:</strong> {data.workshop.taxCode}
                  </div>
                  <div>
                    <strong>Địa chỉ:</strong> {data.workshop.address}
                  </div>
                </div>
                <div style={{ width: "40%", textAlign: "center", fontSize: "10.5pt" }}>
                  <div style={{ fontWeight: 700 }}>PHỤ LỤC QUẢN TRỊ &amp; THUẾ GTGT</div>
                  <div style={{ fontStyle: "italic" }}>(Kèm theo Báo cáo Kết quả KD — Kỳ {data.period})</div>
                </div>
              </div>

              <div style={{ textAlign: "center", marginBottom: 10 }}>
                <div style={{ fontWeight: 700, fontSize: "13pt", textTransform: "uppercase" }}>
                  BẢNG TÍNH GIÁ THÀNH SẢN XUẤT &amp; TỔNG HỢP THUẾ GTGT
                </div>
                <div style={{ fontStyle: "italic", fontSize: "10.5pt" }}>{periodLabel}</div>
              </div>

              <div style={{ textAlign: "right", fontStyle: "italic", fontSize: "10pt", marginBottom: 4 }}>
                Đơn vị tính: Đồng Việt Nam
              </div>

              <div style={{ fontWeight: 700, fontSize: "11pt", marginBottom: 4 }}>
                I. BẢNG TÍNH GIÁ THÀNH 1 KG DẦU DỪA THÔ (Sản lượng: {fmt(data.summary.totalCrudeOilKg)} kg • Thu hồi: {data.summary.oilYieldRateAvg}%)
              </div>
              <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: 16 }}>
                <thead>
                  <tr>
                    <th style={{ ...gridTh, width: "14%" }}>Mã CP</th>
                    <th style={{ ...gridTh, width: "46%" }}>Khoản mục chi phí</th>
                    <th style={{ ...gridTh, width: "22%" }}>Chi phí thực tế (VNĐ)</th>
                    <th style={{ ...gridTh, width: "18%" }}>Đơn giá (đ/kg dầu)</th>
                  </tr>
                </thead>
                <tbody>
                  {data.costElements.map((e) => (
                    <tr key={e.id}>
                      <td style={{ ...gridTd, textAlign: "center", fontWeight: 700 }}>{e.code}</td>
                      <td style={gridTd}>{e.name}</td>
                      <td style={{ ...gridTd, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                        {fmt(e.actualAmount)}
                      </td>
                      <td style={{ ...gridTd, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                        {fmt(e.unitRate)}
                      </td>
                    </tr>
                  ))}
                  <tr>
                    <td colSpan={2} style={{ ...gridTd, fontWeight: 700, textAlign: "right" }}>
                      TỔNG GIÁ THÀNH RÒNG &amp; ĐƠN GIÁ THỰC TẾ:
                    </td>
                    <td style={{ ...gridTd, fontWeight: 700, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                      {fmt(data.summary.totalNetCost)}
                    </td>
                    <td style={{ ...gridTd, fontWeight: 700, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                      {fmt(data.summary.unitCostPerKg)}
                    </td>
                  </tr>
                </tbody>
              </table>

              <div style={{ fontWeight: 700, fontSize: "11pt", marginBottom: 4 }}>
                II. TỔNG HỢP NGHĨA VỤ THUẾ GIÁ TRỊ GIA TĂNG (Theo Điều 26 NĐ 181/2025/NĐ-CP)
              </div>
              <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: 18 }}>
                <thead>
                  <tr>
                    <th style={{ ...gridTh, width: "52%" }}>Chỉ tiêu thuế GTGT</th>
                    <th style={{ ...gridTh, width: "14%" }}>Số hóa đơn</th>
                    <th style={{ ...gridTh, width: "17%" }}>Giá trị chưa thuế</th>
                    <th style={{ ...gridTh, width: "17%" }}>Tiền thuế GTGT</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td style={{ ...gridTd, fontWeight: 700 }}>1. Thuế GTGT Đầu ra phải nộp (TK 3331)</td>
                    <td style={{ ...gridTd, textAlign: "center" }}>{data.vatSummary.outputVatCount}</td>
                    <td style={{ ...gridTd, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                      {fmt(data.vatSummary.outputVatSubtotal)}
                    </td>
                    <td style={{ ...gridTd, textAlign: "right", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
                      {fmt(data.vatSummary.outputVatTotal)}
                    </td>
                  </tr>
                  <tr>
                    <td style={gridTd}>2. Tổng Thuế GTGT Đầu vào phát sinh (TK 1331)</td>
                    <td style={{ ...gridTd, textAlign: "center" }}>{data.vatSummary.inputVatCount}</td>
                    <td style={{ ...gridTd, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                      {fmt(data.vatSummary.inputVatSubtotal)}
                    </td>
                    <td style={{ ...gridTd, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                      {fmt(data.vatSummary.inputVatTotal)}
                    </td>
                  </tr>
                  <tr>
                    <td style={{ ...gridTd, paddingLeft: 18 }}>
                      - Đủ điều kiện khấu trừ (HĐ &lt; 5 triệu hoặc đã có UNC Báo nợ)
                    </td>
                    <td style={{ ...gridTd, textAlign: "center" }}>
                      {data.vatSummary.inputVatCount - data.vatSummary.inputVatPendingCount}
                    </td>
                    <td style={{ ...gridTd, textAlign: "center" }}>Hợp lệ</td>
                    <td style={{ ...gridTd, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                      {fmt(data.vatSummary.inputVatEligible)}
                    </td>
                  </tr>
                  <tr>
                    <td style={{ ...gridTd, paddingLeft: 18 }}>
                      - Chưa đủ điều kiện khấu trừ (HĐ ≥ 5 triệu chưa có UNC)
                    </td>
                    <td style={{ ...gridTd, textAlign: "center" }}>{data.vatSummary.inputVatPendingCount}</td>
                    <td style={{ ...gridTd, textAlign: "center" }}>Chờ UNC</td>
                    <td style={{ ...gridTd, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                      {fmt(data.vatSummary.inputVatPendingUnc)}
                    </td>
                  </tr>
                  <tr>
                    <td colSpan={3} style={{ ...gridTd, fontWeight: 700, textAlign: "right" }}>
                      3. THUẾ GTGT DỰ KIẾN PHẢI NỘP / KHẤU TRỪ CHUYỂN KỲ SAU (1 - 2a):
                    </td>
                    <td style={{ ...gridTd, fontWeight: 700, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                      {fmt(data.vatSummary.netVatPayable)}
                    </td>
                  </tr>
                </tbody>
              </table>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", textAlign: "center", marginTop: 18 }}>
                <div>
                  <div style={{ fontWeight: 700 }}>Người lập biểu</div>
                  <div style={{ fontStyle: "italic", fontSize: "10pt" }}>(Ký, họ tên)</div>
                </div>
                <div>
                  <div style={{ fontWeight: 700 }}>Kế toán trưởng</div>
                  <div style={{ fontStyle: "italic", fontSize: "10pt" }}>(Ký, họ tên)</div>
                </div>
                <div>
                  <div style={{ fontStyle: "italic", fontSize: "10pt" }}>
                    Lập, ngày {day} tháng {month} năm {year}
                  </div>
                  <div style={{ fontWeight: 700 }}>Giám đốc</div>
                  <div style={{ fontStyle: "italic", fontSize: "10pt" }}>(Ký, họ tên, đóng dấu)</div>
                  <div style={{ height: 48 }} />
                  <div style={{ fontWeight: 700 }}>{data.workshop.manager}</div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
