import React, { useEffect, useState } from "react";
import Head from "next/head";
import type { TraderSupplierItem, TraderType } from "@domain/types";
import { AppShell } from "../components/app-shell";
import { AppIcon } from "../components/icons";
import { fetchApi } from "../lib/api";

function normalizePhone(phone?: string): string {
  if (!phone) return "";
  const digits = phone.replace(/[^0-9]/g, "");
  if (digits.startsWith("84") && digits.length >= 10) {
    return "0" + digits.slice(2);
  }
  return digits;
}

const currency = new Intl.NumberFormat("vi-VN", {
  style: "currency",
  currency: "VND",
  maximumFractionDigits: 0
});

export default function MasterDataScreen() {
  const [suppliers, setSuppliers] = useState<TraderSupplierItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"TRADER" | "VENDOR">("TRADER");
  const [searchQuery, setSearchQuery] = useState("");
  const [isMobileDevice, setIsMobileDevice] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);

  // Modal state
  const [showModal, setShowModal] = useState(false);
  const [editingItem, setEditingItem] = useState<TraderSupplierItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [formState, setFormState] = useState({
    name: "",
    code: "",
    traderType: "REGULAR" as TraderType,
    phone: "",
    address: "",
    vehiclePlate: "",
    taxCode: ""
  });

  useEffect(() => {
    setIsMobileDevice(/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent));
  }, []);

  async function loadSuppliers() {
    try {
      setLoading(true);
      const data = await fetchApi<TraderSupplierItem[]>("/suppliers");
      setSuppliers(Array.isArray(data) ? data : []);
    } catch (err: any) {
      console.error("Failed to load suppliers:", err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSuppliers();
  }, []);

  function openCreateModal(defaultType: TraderType) {
    setEditingItem(null);
    setFormState({
      name: "",
      code: "",
      traderType: defaultType,
      phone: "",
      address: "",
      vehiclePlate: "",
      taxCode: ""
    });
    setShowModal(true);
  }

  function openEditModal(item: TraderSupplierItem) {
    setEditingItem(item);
    setFormState({
      name: item.name || "",
      code: item.code || "",
      traderType: item.traderType || "REGULAR",
      phone: item.phone || "",
      address: item.address || "",
      vehiclePlate: item.vehiclePlate || "",
      taxCode: item.taxCode || ""
    });
    setShowModal(true);
  }

  async function handleSaveModal(e: React.FormEvent) {
    e.preventDefault();
    if (!formState.name.trim()) return;
    try {
      setSaving(true);
      setFeedback(null);
      const url = editingItem
        ? `http://localhost:4000/api/suppliers/${editingItem.id}`
        : "http://localhost:4000/api/suppliers";
      const method = editingItem ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formState.name.trim(),
          ...(formState.code.trim() ? { code: formState.code.trim() } : {}),
          traderType: formState.traderType,
          phone: formState.phone.trim(),
          address: formState.address.trim(),
          vehiclePlate: formState.vehiclePlate.trim(),
          taxCode: formState.taxCode.trim()
        })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || "Không thể lưu thông tin thương lái.");
      }
      setShowModal(false);
      setActiveTab(formState.traderType === "VENDOR" ? "VENDOR" : "TRADER");
      setFeedback({
        type: "success",
        message: editingItem
          ? `Đã cập nhật thông tin "${formState.name.trim()}".`
          : `Đã thêm mới "${formState.name.trim()}" vào danh mục.`
      });
      await loadSuppliers();
    } catch (err: any) {
      alert(err.message || "Lỗi khi lưu.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(item: TraderSupplierItem) {
    if (!confirm(`Xác nhận xóa "${item.name}" khỏi danh mục?`)) return;
    try {
      const res = await fetch(`http://localhost:4000/api/suppliers/${item.id}`, {
        method: "DELETE"
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || "Không thể xóa thương lái này.");
      }
      setFeedback({ type: "success", message: `Đã xóa "${item.name}".` });
      await loadSuppliers();
    } catch (err: any) {
      alert(err.message || "Lỗi khi xóa.");
    }
  }

  const traders = suppliers.filter((s) => s.traderType !== "VENDOR");
  const vendors = suppliers.filter((s) => s.traderType === "VENDOR");
  const traderRawTons = traders.reduce((sum, s) => sum + (s.totalRawKg || 0), 0) / 1000;

  const filtered = (activeTab === "TRADER" ? traders : vendors).filter((s) => {
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        s.name.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        (s.phone || "").toLowerCase().includes(q) ||
        (s.address || "").toLowerCase().includes(q) ||
        (s.vehiclePlate || "").toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <AppShell activeModule="masterData">
      <Head>
        <title>Danh mục Thương lái &amp; Đối tác | Dầu Dừa</title>
      </Head>

      <div className="workspace">
        {/* Header Bar */}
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
            padding: "14px 18px"
          }}
        >
          <div>
            <div className="breadcrumb" style={{ margin: "0 0 4px" }}>
              <a className="breadcrumb-link" href="/dashboard">Trang chủ</a>
              <span>/</span>
              <span>Danh mục Thương lái &amp; Đối tác</span>
            </div>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: "#0f172a" }}>
              Danh mục Thương lái &amp; Nhà cung cấp
            </h2>
            <p style={{ margin: "2px 0 0", fontSize: 12.5, color: "var(--muted)" }}>
              Quản lý thông tin liên hệ thương lái, gọi trực tiếp qua SIM (trên điện thoại) hoặc gọi Zalo (PC &amp; điện thoại).
            </p>
          </div>

          <button
            type="button"
            className="button primary"
            onClick={() => openCreateModal(activeTab === "VENDOR" ? "VENDOR" : "REGULAR")}
            style={{ fontWeight: 700 }}
          >
            <AppIcon name="UserPlus" size={15} />
            + Thêm Thương lái / Đối tác
          </button>
        </div>

        {/* 2 KPI Summary Cards */}
        <div className="kpi-grid" style={{ marginTop: 14, gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))" }}>
          <article className="kpi-card">
            <div className="kpi-label">Tổng số Thương lái Cơm dừa</div>
            <div className="kpi-value tabular-nums" style={{ color: "#059669" }}>
              {traders.length} thương lái
            </div>
            <div className="kpi-delta tabular-nums">
              Tổng sản lượng đã cấp: {traderRawTons.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Tấn
            </div>
          </article>

          <article className="kpi-card">
            <div className="kpi-label">Nhà cung cấp dịch vụ / VAT</div>
            <div className="kpi-value tabular-nums" style={{ color: "#0f172a" }}>
              {vendors.length} đơn vị
            </div>
            <div className="kpi-delta">
              Điện lực, màng lọc, cơ khí, bao bì, vận hành
            </div>
          </article>
        </div>

        {feedback && (
          <div
            style={{
              marginTop: 14,
              padding: "10px 14px",
              borderRadius: 8,
              background: feedback.type === "success" ? "#ecfdf5" : "#fef2f2",
              border: `1px solid ${feedback.type === "success" ? "#a7f3d0" : "#fecaca"}`,
              color: feedback.type === "success" ? "#065f46" : "#b91c1c",
              fontSize: 13,
              fontWeight: 600
            }}
          >
            {feedback.message}
          </div>
        )}

        {/* Tabs & Table */}
        <section className="panel" style={{ marginTop: 16, padding: 0, overflow: "hidden" }}>
          <div
            style={{
              padding: "12px 18px",
              borderBottom: "1px solid var(--line)",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 10
            }}
          >
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className={`button ${activeTab === "TRADER" ? "primary" : ""}`}
                onClick={() => setActiveTab("TRADER")}
                style={{ fontWeight: 700, fontSize: 13 }}
              >
                <AppIcon name="Users" size={14} />
                Thương lái ({traders.length})
              </button>
              <button
                type="button"
                className={`button ${activeTab === "VENDOR" ? "primary" : ""}`}
                onClick={() => setActiveTab("VENDOR")}
                style={{ fontWeight: 600, fontSize: 13 }}
              >
                <AppIcon name="Building2" size={14} />
                NCC Dịch vụ / VAT ({vendors.length})
              </button>
            </div>

            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input
                type="text"
                placeholder="Tìm tên, SĐT, biển số xe, địa bàn..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{ width: 250, padding: "6px 10px", fontSize: 13 }}
              />
              <button type="button" className="button" onClick={loadSuppliers} title="Tải lại">
                <AppIcon name="RefreshCw" size={13} />
              </button>
            </div>
          </div>

          <div style={{ overflowX: "auto", width: "100%" }}>
            <table className="data-table">
              <thead style={{ background: "#edf5f2" }}>
                <tr>
                  <th style={{ minWidth: 210 }}>Thương lái / Đối tác</th>
                  <th style={{ minWidth: 220 }}>Thông tin liên hệ &amp; Xe</th>
                  <th style={{ width: 150, textAlign: "right", whiteSpace: "nowrap" }}>Giao dịch</th>
                  <th style={{ width: 230, textAlign: "center", whiteSpace: "nowrap" }}>Liên hệ nhanh</th>
                  <th style={{ width: 120, textAlign: "center", whiteSpace: "nowrap" }}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={5} style={{ textAlign: "center", padding: 28, color: "var(--muted)" }}>
                      Đang tải danh sách thương lái...
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ textAlign: "center", padding: 32, color: "var(--muted)" }}>
                      Chưa có dữ liệu thương lái trong nhóm này.
                    </td>
                  </tr>
                ) : (
                  filtered.map((item) => {
                    const cleanPhone = normalizePhone(item.phone);

                    return (
                      <tr key={item.id}>
                        <td>
                          <div style={{ fontWeight: 700, color: "#0f172a", fontSize: 13.5 }}>{item.name}</div>
                          <div style={{ fontSize: 11.5, color: "#64748b", fontFamily: "monospace", marginTop: 2 }}>
                            {item.code} {item.taxCode ? `• MST: ${item.taxCode}` : ""}
                          </div>
                        </td>

                        <td>
                          <div style={{ fontSize: 12.5, color: "#1e293b", fontWeight: 600 }}>
                            {item.phone ? `SĐT: ${item.phone}` : <span style={{ color: "#94a3b8", fontWeight: 400 }}>Chưa có SĐT</span>}
                            {item.vehiclePlate ? ` • Xe: ${item.vehiclePlate}` : ""}
                          </div>
                          <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 2 }}>
                            {item.address || "Chưa cập nhật địa chỉ / vựa"}
                          </div>
                        </td>

                        <td style={{ textAlign: "right" }}>
                          <div className="tabular-nums" style={{ fontWeight: 700, color: "#0f172a", fontSize: 13 }}>
                            {item.totalRawKg > 0
                              ? `${(item.totalRawKg / 1000).toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Tấn`
                              : item.totalAmount > 0
                              ? currency.format(item.totalAmount)
                              : "0 chuyến"}
                          </div>
                          <div className="tabular-nums" style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>
                            {item.transactionCount} chứng từ {item.lastTransactionDate ? `• ${item.lastTransactionDate}` : ""}
                          </div>
                        </td>

                        <td style={{ textAlign: "center" }}>
                          {cleanPhone ? (
                            <div style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                              {isMobileDevice ? (
                                <a
                                  href={`tel:${cleanPhone}`}
                                  title={`Gọi SIM thường tới ${item.phone}`}
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: 4,
                                    padding: "5px 10px",
                                    borderRadius: 6,
                                    background: "var(--brand)",
                                    color: "#ffffff",
                                    fontSize: 12,
                                    fontWeight: 700,
                                    whiteSpace: "nowrap",
                                    textDecoration: "none"
                                  }}
                                >
                                  <AppIcon name="PhoneCall" size={12} />
                                  Gọi SIM
                                </a>
                              ) : (
                                <button
                                  type="button"
                                  disabled
                                  title="Gọi SIM chỉ khả dụng khi mở trên trình duyệt điện thoại"
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: 4,
                                    padding: "5px 10px",
                                    borderRadius: 6,
                                    background: "#f1f5f9",
                                    color: "#94a3b8",
                                    border: "1px solid #e2e8f0",
                                    fontSize: 12,
                                    fontWeight: 600,
                                    whiteSpace: "nowrap",
                                    cursor: "not-allowed"
                                  }}
                                >
                                  <AppIcon name="PhoneCall" size={12} />
                                  Gọi SIM
                                </button>
                              )}

                              <a
                                href={`https://zalo.me/${cleanPhone}`}
                                target="_blank"
                                rel="noreferrer"
                                title={`Gọi / Nhắn Zalo ${item.phone}`}
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 4,
                                  padding: "5px 10px",
                                  borderRadius: 6,
                                  background: "#0068FF",
                                  color: "#ffffff",
                                  fontSize: 12,
                                  fontWeight: 700,
                                  whiteSpace: "nowrap",
                                  textDecoration: "none"
                                }}
                              >
                                <AppIcon name="MessageCircle" size={12} />
                                Gọi Zalo
                              </a>
                            </div>
                          ) : (
                            <button
                              type="button"
                              className="button"
                              onClick={() => openEditModal(item)}
                              style={{
                                padding: "4px 9px",
                                fontSize: 11,
                                color: "#64748b",
                                background: "#f8fafc",
                                border: "1px dashed #cbd5e1",
                                whiteSpace: "nowrap"
                              }}
                            >
                              + Thêm SĐT
                            </button>
                          )}
                        </td>

                        <td style={{ textAlign: "center" }}>
                          <div style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                            <button
                              type="button"
                              className="button"
                              onClick={() => openEditModal(item)}
                              title="Chỉnh sửa thông tin"
                              style={{ padding: "4px 8px", fontSize: 11.5 }}
                            >
                              <AppIcon name="Edit" size={12} />
                              Sửa
                            </button>
                            <button
                              type="button"
                              className="button"
                              onClick={() => handleDelete(item)}
                              title="Xóa"
                              style={{ padding: "4px 7px", fontSize: 11.5, color: "#dc2626", background: "#fef2f2", border: "1px solid #fecaca" }}
                            >
                              <AppIcon name="Trash2" size={12} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Add / Edit Trader Modal */}
      {showModal && (
        <div
          onClick={() => setShowModal(false)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.5)",
            zIndex: 50,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: "#ffffff",
              borderRadius: 12,
              width: "100%",
              maxWidth: 500,
              border: "1px solid #e2e8f0",
              boxShadow: "0 20px 25px -5px rgba(0,0,0,0.15)",
              overflow: "hidden"
            }}
          >
            <div style={{ padding: "14px 18px", borderBottom: "1px solid #e2e8f0", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: "#0f172a" }}>
                {editingItem ? `Cập nhật: ${editingItem.name}` : "Thêm Thương lái / Đối tác mới"}
              </h3>
              <button type="button" onClick={() => setShowModal(false)} style={{ border: "none", background: "#f1f5f9", borderRadius: 6, padding: 6, cursor: "pointer" }}>
                <AppIcon name="X" size={15} />
              </button>
            </div>

            <form onSubmit={handleSaveModal} style={{ padding: "16px 18px", display: "flex", flexDirection: "column", gap: 12 }}>
              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Nhóm đối tác *</label>
                <div style={{ display: "flex", gap: 8 }}>
                  {(
                    [
                      { id: "REGULAR", label: "Thương lái cơm dừa" },
                      { id: "VENDOR", label: "NCC Dịch vụ / VAT" }
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`button ${
                        (opt.id === "REGULAR" && formState.traderType !== "VENDOR") || formState.traderType === opt.id
                          ? "primary"
                          : ""
                      }`}
                      onClick={() => setFormState((p) => ({ ...p, traderType: opt.id }))}
                      style={{ flex: 1, justifyContent: "center", fontSize: 12.5, padding: "7px 8px" }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 4 }}>Tên Thương lái / Đối tác *</label>
                <input
                  type="text"
                  required
                  value={formState.name}
                  onChange={(e) => setFormState((p) => ({ ...p, name: e.target.value }))}
                  placeholder="VD: Thương lái Ba Dừa (Bến Tre)"
                  style={{ width: "100%" }}
                />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 4 }}>
                    Số điện thoại / Zalo
                  </label>
                  <input
                    type="text"
                    value={formState.phone}
                    onChange={(e) => setFormState((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="0913xxxxxx"
                    style={{ width: "100%" }}
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 4 }}>Biển số xe quen</label>
                  <input
                    type="text"
                    value={formState.vehiclePlate}
                    onChange={(e) => setFormState((p) => ({ ...p, vehiclePlate: e.target.value }))}
                    placeholder="VD: 71C-123.45"
                    style={{ width: "100%" }}
                  />
                </div>
              </div>

              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 4 }}>
                  Địa bàn / Địa chỉ vựa
                </label>
                <input
                  type="text"
                  value={formState.address}
                  onChange={(e) => setFormState((p) => ({ ...p, address: e.target.value }))}
                  placeholder="VD: Xã Sơn Đông, TP. Bến Tre"
                  style={{ width: "100%" }}
                />
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 6 }}>
                <button type="button" className="button" onClick={() => setShowModal(false)}>Hủy</button>
                <button type="submit" className="button primary" disabled={saving}>
                  <AppIcon name="Save" size={14} />
                  {saving ? "Đang lưu..." : "Lưu thông tin"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
