import React, { useEffect, useState } from "react";
import Head from "next/head";
import type { TraderSupplierItem, TraderType } from "@domain/types";
import { AppShell } from "../components/app-shell";
import { AppIcon } from "../components/icons";
import { fetchApi } from "../lib/api";

function normalizeZaloPhone(phone?: string): string {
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
  const [activeTab, setActiveTab] = useState<TraderType>("REGULAR");
  const [searchQuery, setSearchQuery] = useState("");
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
      setActiveTab(formState.traderType);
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

  async function handlePromoteToRegular(item: TraderSupplierItem) {
    try {
      const res = await fetch(`http://localhost:4000/api/suppliers/${item.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ traderType: "REGULAR" })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || "Không thể chuyển đổi.");
      }
      setFeedback({
        type: "success",
        message: `Đã lưu "${item.name}" thành Mối quen!`
      });
      await loadSuppliers();
      setActiveTab("REGULAR");
    } catch (err: any) {
      alert(err.message || "Lỗi chuyển đổi.");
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

  const regularCount = suppliers.filter((s) => s.traderType === "REGULAR").length;
  const walkInCount = suppliers.filter((s) => s.traderType === "WALK_IN").length;
  const vendorCount = suppliers.filter((s) => s.traderType === "VENDOR").length;

  const regularRawTons = suppliers
    .filter((s) => s.traderType === "REGULAR")
    .reduce((sum, s) => sum + (s.totalRawKg || 0), 0) / 1000;
  const walkInRawTons = suppliers
    .filter((s) => s.traderType === "WALK_IN")
    .reduce((sum, s) => sum + (s.totalRawKg || 0), 0) / 1000;

  const filtered = suppliers.filter((s) => {
    if (s.traderType !== activeTab) return false;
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
              Quản lý Thương lái (Mối quen &amp; Mối vãng lai)
            </h2>
            <p style={{ margin: "2px 0 0", fontSize: 12.5, color: "var(--muted)" }}>
              Mối quen lưu thông tin cơ bản &amp; gọi nhanh qua Zalo; Mối vãng lai tự động lưu lại khi nhập phiếu cân thu mua.
            </p>
          </div>

          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              className="button"
              onClick={() => openCreateModal("WALK_IN")}
              style={{ fontWeight: 600 }}
            >
              <AppIcon name="UserPlus" size={15} />
              + Thêm Mối vãng lai
            </button>
            <button
              type="button"
              className="button primary"
              onClick={() => openCreateModal("REGULAR")}
              style={{ fontWeight: 700 }}
            >
              <AppIcon name="UserCheck" size={15} />
              + Thêm Mối quen
            </button>
          </div>
        </div>

        {/* 3 KPI Summary Cards */}
        <div className="kpi-grid" style={{ marginTop: 14, gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))" }}>
          <article className="kpi-card">
            <div className="kpi-label">Thương lái Mối quen</div>
            <div className="kpi-value tabular-nums" style={{ color: "#059669" }}>
              {regularCount} mối quen
            </div>
            <div className="kpi-delta tabular-nums">
              Đã cấp {regularRawTons.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Tấn cơm dừa • Có nút gọi Zalo
            </div>
          </article>

          <article className="kpi-card">
            <div className="kpi-label">Thương lái Mối vãng lai</div>
            <div className="kpi-value tabular-nums" style={{ color: "#d97706" }}>
              {walkInCount} mối vãng lai
            </div>
            <div className="kpi-delta tabular-nums">
              Đã cấp {walkInRawTons.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Tấn • Tự lưu khi thu mua
            </div>
          </article>

          <article className="kpi-card">
            <div className="kpi-label">Nhà cung cấp dịch vụ / VAT</div>
            <div className="kpi-value tabular-nums" style={{ color: "#0f172a" }}>
              {vendorCount} đơn vị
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
                className={`button ${activeTab === "REGULAR" ? "primary" : ""}`}
                onClick={() => setActiveTab("REGULAR")}
                style={{ fontWeight: 700, fontSize: 13 }}
              >
                <AppIcon name="UserCheck" size={14} />
                Mối quen ({regularCount})
              </button>
              <button
                type="button"
                className={`button ${activeTab === "WALK_IN" ? "primary" : ""}`}
                onClick={() => setActiveTab("WALK_IN")}
                style={{ fontWeight: 700, fontSize: 13 }}
              >
                <AppIcon name="Users" size={14} />
                Mối vãng lai ({walkInCount})
              </button>
              <button
                type="button"
                className={`button ${activeTab === "VENDOR" ? "primary" : ""}`}
                onClick={() => setActiveTab("VENDOR")}
                style={{ fontWeight: 600, fontSize: 13 }}
              >
                <AppIcon name="Building2" size={14} />
                NCC Dịch vụ / VAT ({vendorCount})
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
                  <th style={{ width: 130, whiteSpace: "nowrap" }}>Phân loại</th>
                  <th style={{ minWidth: 210 }}>Thông tin cơ bản &amp; Xe quen</th>
                  <th style={{ width: 150, textAlign: "right", whiteSpace: "nowrap" }}>Giao dịch</th>
                  <th style={{ width: 140, textAlign: "center", whiteSpace: "nowrap" }}>Liên hệ Zalo</th>
                  <th style={{ width: 190, textAlign: "center", whiteSpace: "nowrap" }}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: "center", padding: 28, color: "var(--muted)" }}>
                      Đang tải danh sách thương lái...
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: "center", padding: 32, color: "var(--muted)" }}>
                      Chưa có dữ liệu thương lái trong nhóm này.
                    </td>
                  </tr>
                ) : (
                  filtered.map((item) => {
                    const zaloPhone = normalizeZaloPhone(item.phone);
                    const isRegular = item.traderType === "REGULAR";
                    const isWalkIn = item.traderType === "WALK_IN";

                    return (
                      <tr key={item.id}>
                        <td>
                          <div style={{ fontWeight: 700, color: "#0f172a", fontSize: 13.5 }}>{item.name}</div>
                          <div style={{ fontSize: 11.5, color: "#64748b", fontFamily: "monospace", marginTop: 2 }}>
                            {item.code} {item.taxCode ? `• MST: ${item.taxCode}` : ""}
                          </div>
                        </td>

                        <td>
                          <span
                            style={{
                              display: "inline-block",
                              padding: "3px 9px",
                              borderRadius: 9999,
                              fontSize: 11,
                              fontWeight: 700,
                              whiteSpace: "nowrap",
                              background: isRegular ? "#dcfce7" : isWalkIn ? "#fef3c7" : "#f1f5f9",
                              color: isRegular ? "#15803d" : isWalkIn ? "#b45309" : "#475569",
                              border: isRegular ? "1px solid #bbf7d0" : isWalkIn ? "1px solid #fde68a" : "1px solid #e2e8f0"
                            }}
                          >
                            {isRegular ? "Mối quen" : isWalkIn ? "Mối vãng lai" : "NCC Dịch vụ"}
                          </span>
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
                          {zaloPhone ? (
                            <a
                              href={`https://zalo.me/${zaloPhone}`}
                              target="_blank"
                              rel="noreferrer"
                              title={`Gọi / Nhắn Zalo ${item.phone}`}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 5,
                                padding: "5px 11px",
                                borderRadius: 6,
                                background: "#0068FF",
                                color: "#ffffff",
                                fontSize: 12,
                                fontWeight: 700,
                                whiteSpace: "nowrap",
                                textDecoration: "none",
                                boxShadow: "0 1px 2px rgba(0, 104, 255, 0.25)"
                              }}
                            >
                              <AppIcon name="PhoneCall" size={13} />
                              Gọi Zalo
                            </a>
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
                              + Thêm SĐT Zalo
                            </button>
                          )}
                        </td>

                        <td style={{ textAlign: "center" }}>
                          <div style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                            {isWalkIn && (
                              <button
                                type="button"
                                className="button"
                                onClick={() => handlePromoteToRegular(item)}
                                title="Chuyển thương lái này thành Mối quen"
                                style={{
                                  padding: "4px 8px",
                                  fontSize: 11,
                                  background: "#ecfdf5",
                                  color: "#059669",
                                  border: "1px solid #a7f3d0",
                                  fontWeight: 700,
                                  whiteSpace: "nowrap"
                                }}
                              >
                                <AppIcon name="UserCheck" size={12} />
                                Lưu quen
                              </button>
                            )}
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
              maxWidth: 520,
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
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Phân loại thương lái *</label>
                <div style={{ display: "flex", gap: 8 }}>
                  {(
                    [
                      { id: "REGULAR", label: "Mối quen (Lưu đủ TT + Zalo)" },
                      { id: "WALK_IN", label: "Mối vãng lai (Giao lẻ)" },
                      { id: "VENDOR", label: "NCC Dịch vụ" }
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`button ${formState.traderType === opt.id ? "primary" : ""}`}
                      onClick={() => setFormState((p) => ({ ...p, traderType: opt.id }))}
                      style={{ flex: 1, justifyContent: "center", fontSize: 12, padding: "7px 8px" }}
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
                    Số điện thoại / Zalo {formState.traderType === "REGULAR" ? "*" : "(tùy chọn)"}
                  </label>
                  <input
                    type="text"
                    required={formState.traderType === "REGULAR"}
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
                  Địa bàn / Địa chỉ vựa {formState.traderType === "WALK_IN" ? "(tùy chọn)" : ""}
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
