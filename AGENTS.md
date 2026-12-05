# Canonical UI/UX Design Standard — Hệ thống Quản trị Xưởng Dầu Dừa

Whenever creating or modifying any form, module screen, drawer, or table UI in this workspace, **MUST follow `apps/web/screens/purchasing-screen.tsx` ("Phiếu cân thu mua cơm dừa") as the canonical baseline UI**.

## 0. Top KPI Summary Grid (`.kpi-grid` + 4 `.kpi-card`)
- Every operational module screen uses `<div className="kpi-grid">` containing **4 `<article className="kpi-card">`** cards above the inline form:
  1. **Tổng doanh thu / Tổng chi phí kỳ này:** `.kpi-value` `style={{ color: "#15936b" }}` + `.kpi-delta`.
  2. **Sản lượng vật chất (`Tấn` / `kg`):** `.kpi-value` `style={{ color: "#0f7bbf" }}` + `.kpi-delta`.
  3. **Công nợ chưa thu / chưa trả:** `.kpi-value` `style={{ color: "#dc2626" }}` + `.kpi-delta`.
  4. **Đã thanh toán / Đã thực thu:** `.kpi-value` `style={{ color: "#16a34a" }}` + `.kpi-delta`.

## 1. Inline Entry Form Container & Header (`section.panel` + `.subsection`)
- Place primary data-entry forms **inline on the screen** inside `<section className="panel">` (do NOT hide primary voucher/invoice creation behind popup modals).
- **Header (`.subsection`):**
  - Left: `<h3 style={{ fontSize: "16px", fontWeight: 700, margin: 0, display: "flex", alignItems: "center", gap: 8 }}>` with `<AppIcon ... size={18} style={{ color: "var(--brand)" }} />`, plus subtitle `<p style={{ margin: "4px 0 0", fontSize: "13px", color: "var(--muted)" }}>`.
  - Right: Segmented mode/document-type switcher pill container:
    `style={{ display: "flex", gap: "8px", background: "#f1f5f9", padding: "4px", borderRadius: "8px" }}` with `<button className={\`button \${active ? "primary" : ""}\`}>`.

## 2. 12-Column Form Grid (`.form-grid` + `.form-field.span-*`)
- Always use `<div className="form-grid">` and `<div className="form-field span-3 | span-4 | span-6 | span-8 | span-12">` from `styles/globals.css` rather than ad-hoc custom input heights or cramped inline grids.
- **Key Field Conventions:**
  - **Primary Quantity (`kg` / `lít`):** `style={{ fontWeight: 700, color: "#0f766e" }}` with `tabular-nums`.
  - **Read-only Computed Subtotals / VAT:** `readOnly` input with `style={{ background: "#f8fafc" }}`.
  - **Read-only Grand Total (`TỔNG TIỀN THANH TOÁN (VNĐ) *`):** `span-6` `readOnly` input with `style={{ background: "#ecfdf5", color: "#065f46", fontWeight: 800, fontSize: "16px" }}`.
  - **Attachments Zone (when applicable):** Full-width (`span-12`) dashed border dropzone (`border: 1px dashed #cbd5e1`, `background: #f8fafc`) with emerald upload icon badge and `Chọn tệp (0/3)` button on the right.

## 3. Form Footer Actions
- Right-aligned footer bar (`style={{ marginTop: "16px", display: "flex", justifyContent: "flex-end", gap: "12px" }}`):
  1. Secondary reset button: `<button type="button" className="button">Làm mới form</button>`
  2. Primary submit button: `<button type="submit" className="button primary"><AppIcon name="Save" /> Lưu vào hệ thống</button>`

## 4. Tables, Typography & Verification
- Wrap data tables below the form in `<section className="panel" style={{ marginTop: "24px", padding: 0, overflow: "hidden" }}>` with `.subsection` header (`padding: "16px 20px"`).
- Enforce Vietnamese-friendly typography (`Be Vietnam Pro`), `tabular-nums` for all numbers/amounts, restrained neutral palette (`#0F172A`, `#334155`, `#F8FAFC`) with emerald (`#15936b` / `#059669`) for primary brand/positive states and soft red (`#fef2f2` / `#dc2626`) for overdue/errors.
- Every UI verification (`/verification-visual-proof`) MUST be accompanied by creating or updating the GitHub Pull Request (`/pull-request`).
