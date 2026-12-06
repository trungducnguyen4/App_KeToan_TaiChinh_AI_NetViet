"use client";

import React from "react";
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
  name: "CÔNG TY TNHH CHẾ BIẾN DẦU DỪA BẾN TRE (XƯỞNG ÉP DẦU DỪA)",
  taxCode: "1300999888",
  address: "Ấp Tân Phú, Xã Sơn Định, Huyện Chợ Lách, Tỉnh Bến Tre",
  bankAccount: "102874920184 — Ngân hàng TMCP Ngoại Thương Việt Nam (Vietcombank) CN Bến Tre"
};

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
  if (!data) return null;

  const is01Tndn = data.mode === "PURCHASE_SLIP_01_TNDN";
  const isSales = data.mode === "VAT_INVOICE_OUT" || data.mode === "SALES_RECEIPT";

  const seller = isSales
    ? ORG_INFO
    : {
        name: data.counterpartyName,
        taxCode: data.counterpartyTaxCode || "—",
        address: data.counterpartyAddress || "Chưa cập nhật địa chỉ",
        bankAccount: ""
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
        padding: "24px 16px"
      }}
      onClick={onClose}
    >
      <div
        className="legal-print-sheet"
        style={{
          background: "#ffffff",
          width: "100%",
          maxWidth: 820,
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
              ? "Xem trước Bảng kê thu mua nông sản (Mẫu số 01/TNDN)"
              : data.mode === "SALES_RECEIPT"
                ? "Xem trước Hóa đơn bán hàng / Phiếu xuất bán (Mẫu số 2)"
                : "Xem trước Hóa đơn GTGT Điện tử (Nghị định 70/2025/NĐ-CP)"}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="button primary" onClick={() => window.print()}>
              <AppIcon name="Printer" size={15} />
              In chứng từ (A4)
            </button>
            <button type="button" className="button" onClick={onClose}>
              <AppIcon name="X" size={15} />
              Đóng
            </button>
          </div>
        </div>

        {/* Printable A4 Content */}
        <div style={{ padding: "28px 34px", color: "#0f172a", fontSize: 13, lineHeight: 1.55 }}>
          {is01Tndn ? (
            <>
              {/* MẪU SỐ 01/TNDN */}
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 14 }}>
                <div style={{ maxWidth: "60%" }}>
                  <div style={{ fontWeight: 800, fontSize: 13 }}>{ORG_INFO.name}</div>
                  <div>MST: <strong>{ORG_INFO.taxCode}</strong></div>
                  <div>Địa chỉ: {ORG_INFO.address}</div>
                </div>
                <div style={{ textAlign: "center", fontSize: 12 }}>
                  <div style={{ fontWeight: 800 }}>Mẫu số: 01/TNDN</div>
                  <div style={{ fontStyle: "italic" }}>(Ban hành kèm theo TT 78/2014 &amp; TT 96/2015/TT-BTC)</div>
                </div>
              </div>

              <div style={{ textAlign: "center", margin: "12px 0 18px" }}>
                <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800, textTransform: "uppercase" }}>
                  BẢNG KÊ THU MUA HÀNG HÓA, DỊCH VỤ MUA VÀO KHÔNG CÓ HÓA ĐƠN
                </h2>
                <div style={{ marginTop: 4, fontStyle: "italic" }}>
                  {formatVnDate(data.voucherDate)} • Số phiếu cân: <strong>{data.voucherNo}</strong>
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginBottom: 14, background: "#f8fafc", padding: "10px 14px", borderRadius: 6, border: "1px solid #e2e8f0" }}>
                <div>– Tên doanh nghiệp: <strong>{ORG_INFO.name}</strong></div>
                <div>– Mã số thuế: <strong>{ORG_INFO.taxCode}</strong></div>
                <div>– Địa chỉ nơi tổ chức thu mua: Xưởng ép dầu dừa Chợ Lách, Bến Tre</div>
                <div>– Hình thức thanh toán: <strong>{data.paymentMethodLabel || "TM"}</strong> {data.vehiclePlate ? `• Xe cân: ${data.vehiclePlate}` : ""}</div>
              </div>

              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, marginBottom: 14 }}>
                <thead>
                  <tr style={{ background: "#f1f5f9" }}>
                    <th style={thStyle}>STT</th>
                    <th style={thStyle}>Ngày mua</th>
                    <th style={thStyle}>Họ tên người bán</th>
                    <th style={thStyle}>Địa chỉ người bán</th>
                    <th style={thStyle}>Số CCCD / CMND</th>
                    <th style={thStyle}>Tên mặt hàng</th>
                    <th style={{ ...thStyle, textAlign: "right" }}>SL ({data.unit})</th>
                    <th style={{ ...thStyle, textAlign: "right" }}>Đơn giá</th>
                    <th style={{ ...thStyle, textAlign: "right" }}>Thành tiền (VNĐ)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td style={{ ...tdStyle, textAlign: "center" }}>1</td>
                    <td style={{ ...tdStyle, textAlign: "center" }}>{data.voucherDate}</td>
                    <td style={{ ...tdStyle, fontWeight: 600 }}>{data.counterpartyName}</td>
                    <td style={tdStyle}>{data.counterpartyAddress || "Chưa cập nhật"}</td>
                    <td style={{ ...tdStyle, fontFamily: "var(--font-mono)" }}>{data.counterpartyIdNo || "Chưa cập nhật"}</td>
                    <td style={tdStyle}>{data.itemName}</td>
                    <td style={{ ...tdStyle, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{fmt(data.quantity)}</td>
                    <td style={{ ...tdStyle, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{fmt(data.unitPrice)}</td>
                    <td style={{ ...tdStyle, textAlign: "right", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{fmt(data.totalAmount)}</td>
                  </tr>
                  <tr style={{ background: "#f8fafc", fontWeight: 700 }}>
                    <td colSpan={8} style={{ ...tdStyle, textAlign: "right" }}>Tổng giá trị hàng hóa mua vào:</td>
                    <td style={{ ...tdStyle, textAlign: "right", color: "#065f46", fontVariantNumeric: "tabular-nums" }}>{fmt(data.totalAmount)} đ</td>
                  </tr>
                </tbody>
              </table>

              <div style={{ marginBottom: 22 }}>
                <strong>Số tiền viết bằng chữ:</strong> <em>{moneyWords}</em>.
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", textAlign: "center", gap: 16, marginTop: 18 }}>
                <div>
                  <div style={{ fontWeight: 700 }}>Người bán ký nhận</div>
                  <div style={{ fontSize: 11.5, fontStyle: "italic", color: "#64748b" }}>(Ký, ghi rõ họ tên)</div>
                  <div style={{ height: 56 }} />
                  <div style={{ fontWeight: 600 }}>{data.counterpartyName}</div>
                </div>
                <div>
                  <div style={{ fontWeight: 700 }}>Người lập bảng kê</div>
                  <div style={{ fontSize: 11.5, fontStyle: "italic", color: "#64748b" }}>(Ký, ghi rõ họ tên)</div>
                  <div style={{ height: 56 }} />
                  <div>Phụ trách thu mua</div>
                </div>
                <div>
                  <div style={{ fontWeight: 700 }}>Giám đốc / Đại diện PL</div>
                  <div style={{ fontSize: 11.5, fontStyle: "italic", color: "#64748b" }}>(Ký tên, đóng dấu)</div>
                  <div style={{ height: 56 }} />
                  <div>Đóng dấu doanh nghiệp</div>
                </div>
              </div>
            </>
          ) : (
            <>
              {/* HÓA ĐƠN GIÁ TRỊ GIA TĂNG (NĐ 70/2025/NĐ-CP & TT 32/2025/TT-BTC) */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1.6fr 1fr", alignItems: "start", borderBottom: "2px solid #0f766e", paddingBottom: 12, marginBottom: 14 }}>
                <div style={{ fontSize: 12, color: "#475569" }}>
                  <div style={{ fontWeight: 800, color: "#0f766e", fontSize: 14 }}>DẦU DỪA NETVIET</div>
                  <div>Hệ thống Kế toán ERP</div>
                </div>
                <div style={{ textAlign: "center" }}>
                  <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: "#0f172a" }}>
                    {data.mode === "SALES_RECEIPT" ? "HÓA ĐƠN BÁN HÀNG" : "HÓA ĐƠN GIÁ TRỊ GIA TĂNG"}
                  </h2>
                  <div style={{ fontSize: 12, fontStyle: "italic", color: "#475569" }}>
                    (Bản thể hiện của hóa đơn điện tử theo NĐ 70/2025/NĐ-CP)
                  </div>
                  <div style={{ marginTop: 4, fontWeight: 600 }}>{formatVnDate(data.voucherDate)}</div>
                  {data.taxAuthorityCode && (
                    <div style={{ fontSize: 11.5, marginTop: 2 }}>
                      Mã của CQT: <strong style={{ fontFamily: "var(--font-mono)" }}>{data.taxAuthorityCode}</strong>
                    </div>
                  )}
                </div>
                <div style={{ fontSize: 12.5, textAlign: "right" }}>
                  <div>Mẫu số: <strong>{data.invoiceTemplate || (data.mode === "SALES_RECEIPT" ? "2" : "1")}</strong></div>
                  <div>Ký hiệu: <strong style={{ fontFamily: "var(--font-mono)" }}>{data.invoiceSeries || "C26TNV"}</strong></div>
                  <div>Số: <strong style={{ fontFamily: "var(--font-mono)", color: "#dc2626", fontSize: 14 }}>{data.voucherNo}</strong></div>
                </div>
              </div>

              {/* Seller Info */}
              <div style={{ paddingBottom: 10, borderBottom: "1px dashed #cbd5e1", marginBottom: 10 }}>
                <div>Đơn vị bán hàng: <strong>{seller.name}</strong></div>
                <div>Mã số thuế: <strong style={{ fontFamily: "var(--font-mono)" }}>{seller.taxCode}</strong></div>
                <div>Địa chỉ: {seller.address}</div>
                {seller.bankAccount && <div>Số tài khoản: {seller.bankAccount}</div>}
              </div>

              {/* Buyer Info (NĐ 70/2025 includes CCCD / Số định danh cá nhân) */}
              <div style={{ paddingBottom: 10, borderBottom: "1px dashed #cbd5e1", marginBottom: 14 }}>
                <div>Tên đơn vị / Người mua hàng: <strong>{buyer.name}</strong></div>
                <div style={{ display: "flex", gap: 24, flexWrap: "wrap" }}>
                  <span>Mã số thuế: <strong style={{ fontFamily: "var(--font-mono)" }}>{buyer.taxCode || "—"}</strong></span>
                  {buyer.idNo && (
                    <span>Số định danh cá nhân (CCCD): <strong style={{ fontFamily: "var(--font-mono)" }}>{buyer.idNo}</strong></span>
                  )}
                </div>
                <div>Địa chỉ: {buyer.address}</div>
                <div>Hình thức thanh toán: <strong>{data.paymentMethodLabel || "CK"}</strong></div>
              </div>

              {/* Line Items Table */}
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, marginBottom: 12 }}>
                <thead>
                  <tr style={{ background: "#f1f5f9" }}>
                    <th style={{ ...thStyle, width: 42 }}>STT</th>
                    <th style={thStyle}>Tên hàng hóa, dịch vụ</th>
                    <th style={{ ...thStyle, width: 65 }}>ĐVT</th>
                    <th style={{ ...thStyle, textAlign: "right", width: 90 }}>Số lượng</th>
                    <th style={{ ...thStyle, textAlign: "right", width: 115 }}>Đơn giá</th>
                    <th style={{ ...thStyle, textAlign: "right", width: 135 }}>Thành tiền (VNĐ)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td style={{ ...tdStyle, textAlign: "center" }}>1</td>
                    <td style={tdStyle}>
                      <div style={{ fontWeight: 600 }}>{data.itemName}</div>
                      {data.description && <div style={{ fontSize: 11.5, color: "#64748b" }}>{data.description}</div>}
                    </td>
                    <td style={{ ...tdStyle, textAlign: "center" }}>{data.unit}</td>
                    <td style={{ ...tdStyle, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{fmt(data.quantity)}</td>
                    <td style={{ ...tdStyle, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{fmt(data.unitPrice)}</td>
                    <td style={{ ...tdStyle, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{fmt(data.subtotal)}</td>
                  </tr>
                  <tr>
                    <td colSpan={5} style={{ ...tdStyle, textAlign: "right" }}>Cộng tiền hàng (chưa thuế GTGT):</td>
                    <td style={{ ...tdStyle, textAlign: "right", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{fmt(data.subtotal)}</td>
                  </tr>
                  <tr>
                    <td colSpan={5} style={{ ...tdStyle, textAlign: "right" }}>
                      Thuế suất GTGT: <strong>{data.vatRateLabel || "8%"}</strong> — Tiền thuế GTGT:
                    </td>
                    <td style={{ ...tdStyle, textAlign: "right", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{fmt(data.vatAmount)}</td>
                  </tr>
                  <tr style={{ background: "#ecfdf5" }}>
                    <td colSpan={5} style={{ ...tdStyle, textAlign: "right", fontWeight: 800, color: "#065f46" }}>
                      Tổng cộng tiền thanh toán:
                    </td>
                    <td style={{ ...tdStyle, textAlign: "right", fontWeight: 800, color: "#065f46", fontSize: 14, fontVariantNumeric: "tabular-nums" }}>
                      {fmt(data.totalAmount)} đ
                    </td>
                  </tr>
                </tbody>
              </table>

              <div style={{ marginBottom: 20 }}>
                <strong>Số tiền viết bằng chữ:</strong> <em>{moneyWords}</em>.
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", textAlign: "center", gap: 24, marginTop: 18 }}>
                <div>
                  <div style={{ fontWeight: 700 }}>Người mua hàng</div>
                  <div style={{ fontSize: 11.5, fontStyle: "italic", color: "#64748b" }}>(Chữ ký số nếu có / Ký, ghi rõ họ tên)</div>
                  <div style={{ height: 54 }} />
                </div>
                <div>
                  <div style={{ fontWeight: 700 }}>Người bán hàng</div>
                  <div style={{ fontSize: 11.5, fontStyle: "italic", color: "#64748b" }}>(Ký số điện tử)</div>
                  <div
                    style={{
                      margin: "10px auto 0",
                      maxWidth: 260,
                      border: "1.5px solid #16a34a",
                      background: "#f0fdf4",
                      color: "#166534",
                      borderRadius: 6,
                      padding: "6px 10px",
                      fontSize: 11.5,
                      textAlign: "left"
                    }}
                  >
                    <div style={{ fontWeight: 700 }}>Signature Valid</div>
                    <div>Ký bởi: {seller.name}</div>
                    <div>Ngày ký: {data.voucherDate}</div>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

const thStyle: React.CSSProperties = {
  border: "1px solid #cbd5e1",
  padding: "7px 8px",
  fontWeight: 700,
  textAlign: "left"
};

const tdStyle: React.CSSProperties = {
  border: "1px solid #cbd5e1",
  padding: "7px 8px",
  verticalAlign: "top"
};
