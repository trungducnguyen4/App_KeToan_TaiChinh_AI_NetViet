"use client";

import React, { useRef } from "react";
import { AppIcon } from "./icons";
import { numberToVietnameseWords } from "../lib/vn-money-words";

export interface LegalPrintDocumentData {
  mode: "VAT_INVOICE_OUT" | "VAT_INVOICE_IN" | "PURCHASE_SLIP_01_TNDN" | "SALES_RECEIPT";
  voucherNo: string;
  voucherDate: string;
  invoiceTemplate?: string;
  invoiceSeries?: string;
  taxAuthorityCode?: string;
  paymentMethodLabel?: string;
  // Counterparty (Buyer for Sales, Seller for Purchasing)
  counterpartyName: string;
  counterpartyTaxCode?: string;
  counterpartyIdNo?: string;
  counterpartyAddress?: string;
  vehiclePlate?: string;
  // Line item
  itemName: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  vatRateLabel?: string;
  vatAmount: number;
  totalAmount: number;
  description?: string;
}

const ORG_INFO = {
  name: "CÔNG TY TNHH PHÚ HẢI OIL",
  taxCode: "1300999888",
  address: "Ấp Tân Phú, Xã Sơn Định, Huyện Chợ Lách, Tỉnh Bến Tre",
  bankAccount: "102874920184 — Ngân hàng TMCP Ngoại Thương Việt Nam (Vietcombank) CN Bến Tre",
  phone: "0275.3871.888"
};

const FONT_STACK = '"Times New Roman", Times, serif';

const fmt = (n: number) => Math.round(n || 0).toLocaleString("vi-VN");

function formatVnDate(iso: string) {
  const parts = (iso || "").slice(0, 10).split("-");
  if (parts.length !== 3) return iso;
  return `Ngày ${parts[2]} tháng ${parts[1]} năm ${parts[0]}`;
}

export function LegalInvoicePrintModal({
  data,
  onClose
}: {
  data: LegalPrintDocumentData | null;
  onClose: () => void;
}) {
  const printContentRef = useRef<HTMLDivElement>(null);

  if (!data) return null;

  const is01Tndn = data.mode === "PURCHASE_SLIP_01_TNDN";
  const isSales = data.mode === "VAT_INVOICE_OUT" || data.mode === "SALES_RECEIPT";

  const handlePrintA4 = () => {
    const contentEl = printContentRef.current;
    if (!contentEl) {
      window.print();
      return;
    }

    const docTitle = is01Tndn
      ? `Mau_01TNDN_${data.voucherNo}`
      : data.mode === "SALES_RECEIPT"
        ? `HoaDonBanHang_${data.voucherNo}`
        : `HoaDonGTGT_${data.voucherNo}`;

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
      window.print();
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
      line-height: 1.4;
    }
    .print-wrapper {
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
  <div class="print-wrapper">${contentEl.innerHTML}</div>
</body>
</html>`);
    iframeDoc.close();

    const cleanup = () => {
      setTimeout(() => {
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
      }, 300);
    };

    iframe.contentWindow.onafterprint = cleanup;
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    }, 120);
  };

  const seller = isSales
    ? ORG_INFO
    : {
        name: data.counterpartyName,
        taxCode: data.counterpartyTaxCode || "—",
        address: data.counterpartyAddress || "Chưa cập nhật địa chỉ",
        bankAccount: "",
        phone: ""
      };

  const buyer = isSales
    ? {
        name: data.counterpartyName,
        taxCode: data.counterpartyTaxCode,
        idNo: data.counterpartyIdNo,
        address: data.counterpartyAddress || "Chưa cập nhật địa chỉ"
      }
    : {
        name: ORG_INFO.name,
        taxCode: ORG_INFO.taxCode,
        idNo: undefined,
        address: ORG_INFO.address
      };

  const moneyWords = numberToVietnameseWords(data.totalAmount);

  return (
    <div
      className="legal-print-backdrop"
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
        className="legal-print-sheet"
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
        {/* Action Bar (hidden when printing) */}
        <div
          className="no-print"
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            padding: "12px 20px",
            background: "#f8fafc",
            borderBottom: "1px solid #e2e8f0"
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: 14, color: "#0f172a" }}>
            <AppIcon name="Printer" size={16} style={{ color: "#0f766e" }} />
            {is01Tndn
              ? "Xem trước Bảng kê thu mua nông sản (Mẫu số 01/TNDN — Chuẩn TT 78/2014)"
              : data.mode === "SALES_RECEIPT"
                ? "Xem trước Hóa đơn bán hàng (Mẫu số 2 — NĐ 70/2025)"
                : "Xem trước Hóa đơn GTGT Điện tử (NĐ 70/2025 & TT 32/2025)"}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="button primary" onClick={handlePrintA4}>
              <AppIcon name="Printer" size={15} />
              In chuẩn A4 (Times New Roman)
            </button>
            <button type="button" className="button" onClick={onClose}>
              <AppIcon name="X" size={15} />
              Đóng
            </button>
          </div>
        </div>

        {/* Printable A4 Content — Exact Vietnamese Statutory Format */}
        <div
          ref={printContentRef}
          style={{
            padding: "30px 40px 36px 48px",
            background: "#ffffff",
            color: "#000000",
            fontFamily: FONT_STACK,
            fontSize: "11pt",
            lineHeight: 1.4
          }}
        >
          {is01Tndn ? (
            <>
              {/* MẪU SỐ 01/TNDN — CHUẨN THÔNG TƯ 78/2014/TT-BTC */}
              <div style={{ textAlign: "center", marginBottom: 8 }}>
                <div style={{ fontWeight: 700, fontSize: "11.5pt", textTransform: "uppercase" }}>
                  CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM
                </div>
                <div style={{ fontWeight: 700, fontSize: "11.5pt" }}>
                  Độc lập – Tự do – Hạnh phúc
                </div>
                <div style={{ width: 170, borderBottom: "1px solid #000000", margin: "3px auto 0" }} />
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 8 }}>
                <div style={{ textAlign: "center", fontSize: "10pt", lineHeight: 1.3 }}>
                  <div style={{ fontWeight: 700, fontSize: "10.5pt" }}>Mẫu số: 01/TNDN</div>
                  <div style={{ fontStyle: "italic" }}>(Ban hành kèm theo Thông tư số 78/2014/TT-BTC</div>
                  <div style={{ fontStyle: "italic" }}>và Thông tư 96/2015/TT-BTC của Bộ Tài chính)</div>
                </div>
              </div>

              <div style={{ textAlign: "center", margin: "6px 0 14px" }}>
                <div style={{ fontSize: "13.5pt", fontWeight: 700, textTransform: "uppercase", lineHeight: 1.35 }}>
                  BẢNG KÊ THU MUA HÀNG HÓA, DỊCH VỤ
                  <br />
                  MUA VÀO KHÔNG CÓ HÓA ĐƠN
                </div>
                <div style={{ marginTop: 4, fontStyle: "italic", fontSize: "11pt" }}>
                  ({formatVnDate(data.voucherDate)} • Số phiếu cân: {data.voucherNo})
                </div>
              </div>

              <div style={{ marginBottom: 12, fontSize: "11pt", lineHeight: 1.55 }}>
                <div>
                  <strong>- Tên doanh nghiệp:</strong> {ORG_INFO.name}
                </div>
                <div>
                  <strong>- Mã số thuế:</strong> {ORG_INFO.taxCode}
                </div>
                <div>
                  <strong>- Địa chỉ:</strong> {ORG_INFO.address}
                </div>
                <div>
                  <strong>- Địa chỉ nơi tổ chức thu mua:</strong> Xưởng ép dầu dừa Chợ Lách, Bến Tre
                </div>
                <div>
                  <strong>- Người phụ trách thu mua:</strong> Phụ trách thu mua xưởng
                  {"  •  "}
                  <strong>Hình thức thanh toán:</strong> {data.paymentMethodLabel || "TM"}
                  {data.vehiclePlate ? `  •  Biển số xe: ${data.vehiclePlate}` : ""}
                </div>
              </div>

              {/* Exact 2-tier 9-column table per TT 78/2014/TT-BTC */}
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "10pt", marginBottom: 12 }}>
                <thead>
                  <tr>
                    <th rowSpan={2} style={{ ...thStyle, width: "10%" }}>
                      Ngày, tháng, năm mua hàng
                    </th>
                    <th colSpan={3} style={thStyle}>
                      Người bán
                    </th>
                    <th colSpan={4} style={thStyle}>
                      Hàng hóa mua vào
                    </th>
                    <th rowSpan={2} style={{ ...thStyle, width: "9%" }}>
                      Ghi chú
                    </th>
                  </tr>
                  <tr>
                    <th style={{ ...thStyle, width: "14%" }}>Tên người bán</th>
                    <th style={{ ...thStyle, width: "13%" }}>Địa chỉ</th>
                    <th style={{ ...thStyle, width: "11%" }}>Số CCCD / CMT nhân dân</th>
                    <th style={{ ...thStyle, width: "15%" }}>Tên mặt hàng</th>
                    <th style={{ ...thStyle, width: "8%" }}>Số lượng ({data.unit})</th>
                    <th style={{ ...thStyle, width: "9%" }}>Đơn giá</th>
                    <th style={{ ...thStyle, width: "11%" }}>Tổng giá thanh toán</th>
                  </tr>
                  <tr style={{ fontStyle: "italic", fontWeight: 400 }}>
                    <th style={numThStyle}>1</th>
                    <th style={numThStyle}>2</th>
                    <th style={numThStyle}>3</th>
                    <th style={numThStyle}>4</th>
                    <th style={numThStyle}>5</th>
                    <th style={numThStyle}>6</th>
                    <th style={numThStyle}>7</th>
                    <th style={numThStyle}>8</th>
                    <th style={numThStyle}>9</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td style={{ ...tdStyle, textAlign: "center" }}>{data.voucherDate}</td>
                    <td style={tdStyle}>{data.counterpartyName}</td>
                    <td style={tdStyle}>{data.counterpartyAddress || "Chưa cập nhật"}</td>
                    <td style={{ ...tdStyle, textAlign: "center" }}>{data.counterpartyIdNo || "Chưa cập nhật"}</td>
                    <td style={tdStyle}>{data.itemName}</td>
                    <td style={{ ...tdStyle, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{fmt(data.quantity)}</td>
                    <td style={{ ...tdStyle, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{fmt(data.unitPrice)}</td>
                    <td style={{ ...tdStyle, textAlign: "right", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{fmt(data.totalAmount)}</td>
                    <td style={tdStyle}>{data.vehiclePlate ? `Xe ${data.vehiclePlate}` : ""}</td>
                  </tr>
                  <tr>
                    <td colSpan={7} style={{ ...tdStyle, textAlign: "right", fontWeight: 700 }}>
                      Tổng giá trị hàng hóa mua vào (VNĐ):
                    </td>
                    <td style={{ ...tdStyle, textAlign: "right", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
                      {fmt(data.totalAmount)}
                    </td>
                    <td style={tdStyle} />
                  </tr>
                </tbody>
              </table>

              <div style={{ marginBottom: 16, fontSize: "11pt" }}>
                <strong>- Tổng giá trị hàng hóa mua vào viết bằng chữ:</strong> <em>{moneyWords}</em>.
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", textAlign: "center", gap: 12, marginTop: 12 }}>
                <div>
                  <div style={{ height: 18 }} />
                  <div style={{ fontWeight: 700 }}>Người bán ký nhận</div>
                  <div style={{ fontSize: "10pt", fontStyle: "italic" }}>(Ký, ghi rõ họ tên)</div>
                  <div style={{ height: 52 }} />
                  <div style={{ fontWeight: 700 }}>{data.counterpartyName}</div>
                </div>
                <div>
                  <div style={{ height: 18 }} />
                  <div style={{ fontWeight: 700 }}>Người lập bảng kê</div>
                  <div style={{ fontSize: "10pt", fontStyle: "italic" }}>(Ký, ghi rõ họ tên)</div>
                  <div style={{ height: 52 }} />
                  <div>Phụ trách thu mua</div>
                </div>
                <div>
                  <div style={{ fontSize: "10pt", fontStyle: "italic" }}>{formatVnDate(data.voucherDate)}</div>
                  <div style={{ fontWeight: 700 }}>Giám đốc doanh nghiệp</div>
                  <div style={{ fontSize: "10pt", fontStyle: "italic" }}>(Ký tên, đóng dấu)</div>
                  <div style={{ height: 52 }} />
                  <div>Nguyễn Văn Đạt</div>
                </div>
              </div>

              <div style={{ marginTop: 18, fontSize: "9.5pt", lineHeight: 1.4 }}>
                <div>
                  <strong>Ghi chú:</strong>
                </div>
                <div>
                  - Căn cứ vào số thực tế các mặt hàng trên mà đơn vị mua của người bán không có hóa đơn, lập bảng kê khai theo thứ tự thời gian mua hàng, ghi đầy đủ các chỉ tiêu trên bảng kê và có ký nhận của người bán và người mua.
                </div>
              </div>
            </>
          ) : (
            /* HÓA ĐƠN GIÁ TRỊ GIA TĂNG / HÓA ĐƠN BÁN HÀNG — CHUẨN NĐ 70/2025 & TT 32/2025 */
            <div style={{ border: "1.5px solid #000000", padding: "14px 18px" }}>
              {/* Header */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1.05fr 1.9fr 1.05fr",
                  alignItems: "start",
                  borderBottom: "1px solid #000000",
                  paddingBottom: 10,
                  marginBottom: 10
                }}
              >
                <div style={{ fontSize: "10pt", lineHeight: 1.35 }}>
                  <div style={{ fontWeight: 700, fontSize: "11.5pt", textTransform: "uppercase" }}>
                    PHÚ HẢI OIL
                  </div>
                  <div>MST: {ORG_INFO.taxCode}</div>
                </div>
                <div style={{ textAlign: "center" }}>
                  <div
                    style={{
                      fontSize: "15pt",
                      fontWeight: 700,
                      textTransform: "uppercase",
                      color: "#b91c1c",
                      letterSpacing: "0.02em"
                    }}
                  >
                    {data.mode === "SALES_RECEIPT" ? "HÓA ĐƠN BÁN HÀNG" : "HÓA ĐƠN GIÁ TRỊ GIA TĂNG"}
                  </div>
                  <div style={{ fontSize: "10pt", fontStyle: "italic" }}>
                    (Bản thể hiện của hóa đơn điện tử)
                  </div>
                  <div style={{ marginTop: 3, fontSize: "10.5pt", fontStyle: "italic" }}>
                    {formatVnDate(data.voucherDate)}
                  </div>
                  {data.taxAuthorityCode && (
                    <div style={{ fontSize: "10pt", marginTop: 2 }}>
                      Mã của cơ quan thuế: <strong>{data.taxAuthorityCode}</strong>
                    </div>
                  )}
                </div>
                <div style={{ fontSize: "10.5pt", lineHeight: 1.45, paddingLeft: 8 }}>
                  <div>
                    Ký hiệu mẫu số: <strong>{data.invoiceTemplate || (data.mode === "SALES_RECEIPT" ? "2" : "1")}</strong>
                  </div>
                  <div>
                    Ký hiệu: <strong>{data.invoiceSeries || "C26TNV"}</strong>
                  </div>
                  <div>
                    Số: <strong style={{ color: "#b91c1c", fontSize: "12pt" }}>{data.voucherNo}</strong>
                  </div>
                </div>
              </div>

              {/* Seller Info */}
              <div style={{ paddingBottom: 8, borderBottom: "1px solid #000000", marginBottom: 8, fontSize: "10.5pt", lineHeight: 1.5 }}>
                <div>
                  Đơn vị bán hàng: <strong>{seller.name}</strong>
                </div>
                <div>
                  Mã số thuế: <strong>{seller.taxCode}</strong>
                </div>
                <div>Địa chỉ: {seller.address}</div>
                {(seller.phone || seller.bankAccount) && (
                  <div>
                    {seller.phone ? `Điện thoại: ${seller.phone}` : ""}
                    {seller.phone && seller.bankAccount ? "   |   " : ""}
                    {seller.bankAccount ? `Số tài khoản: ${seller.bankAccount}` : ""}
                  </div>
                )}
              </div>

              {/* Buyer Info (NĐ 70/2025 includes Số định danh cá nhân / CCCD) */}
              <div style={{ paddingBottom: 8, borderBottom: "1px solid #000000", marginBottom: 10, fontSize: "10.5pt", lineHeight: 1.5 }}>
                <div>
                  Tên đơn vị / Họ tên người mua hàng: <strong>{buyer.name}</strong>
                </div>
                <div style={{ display: "flex", gap: 28, flexWrap: "wrap" }}>
                  <span>
                    Mã số thuế: <strong>{buyer.taxCode || "...................................."}</strong>
                  </span>
                  {buyer.idNo && (
                    <span>
                      Số định danh cá nhân (CCCD): <strong>{buyer.idNo}</strong>
                    </span>
                  )}
                </div>
                <div>Địa chỉ: {buyer.address}</div>
                <div style={{ display: "flex", gap: 28, flexWrap: "wrap" }}>
                  <span>
                    Hình thức thanh toán: <strong>{data.paymentMethodLabel || "TM/CK"}</strong>
                  </span>
                  <span>
                    Đồng tiền thanh toán: <strong>VND</strong>
                  </span>
                </div>
              </div>

              {/* Statutory 6-column Line Items Table with Numbering Row */}
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "10.5pt", marginBottom: 10 }}>
                <thead>
                  <tr>
                    <th style={{ ...thStyle, width: "6%" }}>STT</th>
                    <th style={{ ...thStyle, width: "39%" }}>Tên hàng hóa, dịch vụ</th>
                    <th style={{ ...thStyle, width: "10%" }}>Đơn vị tính</th>
                    <th style={{ ...thStyle, width: "12%" }}>Số lượng</th>
                    <th style={{ ...thStyle, width: "15%" }}>Đơn giá</th>
                    <th style={{ ...thStyle, width: "18%" }}>Thành tiền</th>
                  </tr>
                  <tr style={{ fontStyle: "italic", fontWeight: 400 }}>
                    <th style={numThStyle}>(1)</th>
                    <th style={numThStyle}>(2)</th>
                    <th style={numThStyle}>(3)</th>
                    <th style={numThStyle}>(4)</th>
                    <th style={numThStyle}>(5)</th>
                    <th style={numThStyle}>(6) = (4) × (5)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td style={{ ...tdStyle, textAlign: "center" }}>1</td>
                    <td style={tdStyle}>
                      <div>{data.itemName}</div>
                      {data.description && <div style={{ fontSize: "9.5pt", fontStyle: "italic" }}>{data.description}</div>}
                    </td>
                    <td style={{ ...tdStyle, textAlign: "center" }}>{data.unit}</td>
                    <td style={{ ...tdStyle, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{fmt(data.quantity)}</td>
                    <td style={{ ...tdStyle, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{fmt(data.unitPrice)}</td>
                    <td style={{ ...tdStyle, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{fmt(data.subtotal)}</td>
                  </tr>
                  <tr>
                    <td colSpan={5} style={{ ...tdStyle, textAlign: "right" }}>
                      Cộng tiền hàng (chưa có thuế GTGT):
                    </td>
                    <td style={{ ...tdStyle, textAlign: "right", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
                      {fmt(data.subtotal)}
                    </td>
                  </tr>
                  <tr>
                    <td colSpan={3} style={tdStyle}>
                      Thuế suất GTGT: <strong>{data.vatRateLabel || "8%"}</strong>
                    </td>
                    <td colSpan={2} style={{ ...tdStyle, textAlign: "right" }}>
                      Tiền thuế GTGT:
                    </td>
                    <td style={{ ...tdStyle, textAlign: "right", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
                      {fmt(data.vatAmount)}
                    </td>
                  </tr>
                  <tr>
                    <td colSpan={5} style={{ ...tdStyle, textAlign: "right", fontWeight: 700 }}>
                      Tổng cộng tiền thanh toán:
                    </td>
                    <td style={{ ...tdStyle, textAlign: "right", fontWeight: 700, fontSize: "11.5pt", fontVariantNumeric: "tabular-nums" }}>
                      {fmt(data.totalAmount)}
                    </td>
                  </tr>
                  <tr>
                    <td colSpan={6} style={{ ...tdStyle, padding: "6px 8px" }}>
                      Số tiền viết bằng chữ: <strong><em>{moneyWords}.</em></strong>
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* Signatures */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", textAlign: "center", gap: 20, marginTop: 14 }}>
                <div>
                  <div style={{ fontWeight: 700 }}>Người mua hàng</div>
                  <div style={{ fontSize: "10pt", fontStyle: "italic" }}>(Chữ ký số nếu có / Ký, ghi rõ họ tên)</div>
                  <div style={{ height: 58 }} />
                </div>
                <div>
                  <div style={{ fontWeight: 700 }}>Người bán hàng</div>
                  <div style={{ fontSize: "10pt", fontStyle: "italic" }}>(Chữ ký điện tử, chữ ký số)</div>
                  <div
                    style={{
                      margin: "8px auto 0",
                      maxWidth: 270,
                      border: "1.5px solid #b91c1c",
                      background: "#ffffff",
                      color: "#b91c1c",
                      padding: "6px 10px",
                      fontSize: "9.5pt",
                      textAlign: "left",
                      lineHeight: 1.35
                    }}
                  >
                    <div style={{ fontWeight: 700 }}>Signature Valid</div>
                    <div>Ký bởi: <strong>{seller.name}</strong></div>
                    <div>Ký ngày: {data.voucherDate}</div>
                  </div>
                </div>
              </div>

              <div style={{ textAlign: "center", fontSize: "9.5pt", fontStyle: "italic", marginTop: 14, borderTop: "1px dashed #000000", paddingTop: 6 }}>
                (Cần kiểm tra, đối chiếu khi lập, giao, nhận hóa đơn — Bản thể hiện theo Nghị định 70/2025/NĐ-CP &amp; Thông tư 32/2025/TT-BTC)
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const thStyle: React.CSSProperties = {
  border: "1px solid #000000",
  padding: "5px 6px",
  fontWeight: 700,
  textAlign: "center",
  verticalAlign: "middle",
  color: "#000000",
  background: "#ffffff"
};

const numThStyle: React.CSSProperties = {
  border: "1px solid #000000",
  padding: "2px 4px",
  fontWeight: 400,
  fontStyle: "italic",
  textAlign: "center",
  fontSize: "9.5pt",
  color: "#000000",
  background: "#ffffff"
};

const tdStyle: React.CSSProperties = {
  border: "1px solid #000000",
  padding: "5px 6px",
  verticalAlign: "top",
  color: "#000000",
  background: "#ffffff"
};
