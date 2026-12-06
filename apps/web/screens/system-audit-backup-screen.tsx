import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "../components/app-shell";
import { AppIcon } from "../components/icons";
import { HelpTooltip } from "../components/help-tooltip";
import { fetchApi, postApi } from "../lib/api";
import { getAccessToken } from "../lib/supabase";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api";

type AuditItem = {
  id: string;
  action: string;
  entityName: string;
  entityId: string;
  beforeData: unknown;
  afterData: unknown;
  beforeRaw: string | null;
  afterRaw: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  requestId: string | null;
  createdAt: string;
  actor: {
    id: string | null;
    username: string;
    fullName: string;
  };
};

type AuditResponse = {
  items: AuditItem[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
  summary: {
    todayCount: number;
    totalEvents: number;
    entityNames: string[];
    actions: string[];
    actors: Array<{ id: string; username: string; fullName: string }>;
  };
};

type BackupItem = {
  id: string;
  fileName: string;
  format: string;
  triggerType: "MANUAL" | "SCHEDULED" | "PRE_RESTORE" | string;
  sizeBytes: number;
  checksumSha256: string;
  tableCounts: Record<string, number> | null;
  status: string;
  notes: string | null;
  fileExists: boolean;
  createdAt: string;
};

type BackupsResponse = {
  items: BackupItem[];
  summary: {
    totalCount: number;
    totalBytes: number;
    latestBackupAt: string | null;
  };
};

type BackupSchedule = {
  enabled: boolean;
  cronTime: string;
  retentionCount: number;
  lastRunAt: string | null;
  nextRunAt: string | null;
  updatedAt: string;
};

function formatDateTime(iso: string | null | undefined) {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleString("vi-VN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });
}

function formatBytes(bytes: number) {
  if (!bytes || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getActionBadgeStyle(action: string): { bg: string; color: string; border: string } {
  const upper = action.toUpperCase();
  if (upper.includes("DELETE")) {
    return { bg: "#fef2f2", color: "#b91c1c", border: "#fecaca" };
  }
  if (upper.includes("RESTORE")) {
    return { bg: "#fffbeb", color: "#b45309", border: "#fde68a" };
  }
  if (upper.includes("CREATE") || upper.includes("BACKUP_CREATED") || upper.includes("RECEIVED")) {
    return { bg: "#ecfdf5", color: "#047857", border: "#a7f3d0" };
  }
  return { bg: "#f1f5f9", color: "#334155", border: "#e2e8f0" };
}

function getTriggerLabel(triggerType: string) {
  if (triggerType === "SCHEDULED") return "Tự động";
  if (triggerType === "PRE_RESTORE") return "An toàn (Pre-Restore)";
  return "Thủ công";
}

function sumRecords(counts: Record<string, number> | null) {
  if (!counts) return 0;
  return Object.values(counts).reduce((acc, val) => acc + (Number(val) || 0), 0);
}

export default function SystemAuditBackupScreen() {
  const [activeTab, setActiveTab] = useState<"audit" | "backup">("audit");
  const [toast, setToast] = useState<{ type: "success" | "error"; message: string } | null>(null);

  // Audit State
  const [auditData, setAuditData] = useState<AuditResponse | null>(null);
  const [auditLoading, setAuditLoading] = useState(true);
  const [q, setQ] = useState("");
  const [actionFilter, setActionFilter] = useState("ALL");
  const [entityFilter, setEntityFilter] = useState("ALL");
  const [actorFilter, setActorFilter] = useState("ALL");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [page, setPage] = useState(1);
  const [selectedAudit, setSelectedAudit] = useState<AuditItem | null>(null);

  // Backup State
  const [backupsData, setBackupsData] = useState<BackupsResponse | null>(null);
  const [backupsLoading, setBackupsLoading] = useState(true);
  const [backupNotes, setBackupNotes] = useState("");
  const [creatingBackup, setCreatingBackup] = useState(false);

  // Schedule State
  const [schedule, setSchedule] = useState<BackupSchedule>({
    enabled: true,
    cronTime: "23:00",
    retentionCount: 14,
    lastRunAt: null,
    nextRunAt: null,
    updatedAt: ""
  });
  const [savingSchedule, setSavingSchedule] = useState(false);

  // Restore Modal State
  const [restoreTarget, setRestoreTarget] = useState<{ id?: string; fileName: string; file?: File } | null>(null);
  const [restoreConfirmText, setRestoreConfirmText] = useState("");
  const [restoring, setRestoring] = useState(false);

  const showNotice = (type: "success" | "error", message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 5000);
  };

  const loadAuditLogs = useCallback(async () => {
    setAuditLoading(true);
    try {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("pageSize", "15");
      if (q.trim()) params.set("q", q.trim());
      if (actionFilter !== "ALL") params.set("action", actionFilter);
      if (entityFilter !== "ALL") params.set("entityName", entityFilter);
      if (actorFilter !== "ALL") params.set("actorUserId", actorFilter);
      if (fromDate) params.set("fromDate", fromDate);
      if (toDate) params.set("toDate", toDate);

      const res = await fetchApi<AuditResponse>(`/system/audit-logs?${params.toString()}`);
      setAuditData(res);
    } catch (err: any) {
      showNotice("error", err?.message || "Không thể tải nhật ký hệ thống.");
    } finally {
      setAuditLoading(false);
    }
  }, [page, q, actionFilter, entityFilter, actorFilter, fromDate, toDate]);

  const loadBackupsAndSchedule = useCallback(async () => {
    setBackupsLoading(true);
    try {
      const [backupsRes, scheduleRes] = await Promise.all([
        fetchApi<BackupsResponse>("/system/backups"),
        fetchApi<BackupSchedule>("/system/backup-schedule")
      ]);
      setBackupsData(backupsRes);
      setSchedule(scheduleRes);
    } catch (err: any) {
      showNotice("error", err?.message || "Không thể tải danh sách sao lưu.");
    } finally {
      setBackupsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAuditLogs();
  }, [loadAuditLogs]);

  useEffect(() => {
    void loadBackupsAndSchedule();
  }, [loadBackupsAndSchedule]);

  const handleExportCsv = async () => {
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (actionFilter !== "ALL") params.set("action", actionFilter);
    if (entityFilter !== "ALL") params.set("entityName", entityFilter);
    if (actorFilter !== "ALL") params.set("actorUserId", actorFilter);
    if (fromDate) params.set("fromDate", fromDate);
    if (toDate) params.set("toDate", toDate);
    const token = await getAccessToken();
    if (token) params.set("token", token);
    window.open(`${API_BASE_URL}/system/audit-logs/export?${params.toString()}`, "_blank");
  };

  const handleCreateBackup = async () => {
    setCreatingBackup(true);
    try {
      const created = await postApi<BackupItem>("/system/backups", {
        notes: backupNotes.trim() || undefined
      });
      setBackupNotes("");
      showNotice("success", `Đã tạo bản sao lưu ${created.fileName} (${formatBytes(created.sizeBytes)}).`);
      await Promise.all([loadBackupsAndSchedule(), loadAuditLogs()]);
    } catch (err: any) {
      showNotice("error", err?.message || "Lỗi khi tạo bản sao lưu.");
    } finally {
      setCreatingBackup(false);
    }
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSchedule(true);
    try {
      const response = await fetch(`${API_BASE_URL}/system/backup-schedule`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled: schedule.enabled,
          cronTime: schedule.cronTime,
          retentionCount: Number(schedule.retentionCount)
        })
      });
      if (!response.ok) {
        const errBody = await response.json().catch(() => null);
        throw new Error(errBody?.message || "Không thể lưu cấu hình.");
      }
      const updated = (await response.json()) as BackupSchedule;
      setSchedule(updated);
      showNotice("success", "Đã cập nhật cấu hình sao lưu tự động.");
      await loadAuditLogs();
    } catch (err: any) {
      showNotice("error", err?.message || "Lỗi lưu cấu hình sao lưu.");
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleDeleteBackup = async (item: BackupItem) => {
    if (!window.confirm(`Xóa bản sao lưu "${item.fileName}" khỏi máy chủ?`)) return;
    try {
      const res = await fetch(`${API_BASE_URL}/system/backups/${item.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Không thể xóa bản sao lưu.");
      showNotice("success", `Đã xóa ${item.fileName}.`);
      await Promise.all([loadBackupsAndSchedule(), loadAuditLogs()]);
    } catch (err: any) {
      showNotice("error", err?.message || "Lỗi xóa bản sao lưu.");
    }
  };

  const handleExecuteRestore = async () => {
    if (!restoreTarget) return;
    if (restoreConfirmText.trim().toUpperCase() !== "KHOI-PHUC") {
      showNotice("error", 'Vui lòng nhập chính xác "KHOI-PHUC" để xác nhận.');
      return;
    }

    setRestoring(true);
    try {
      if (restoreTarget.id) {
        await postApi(`/system/backups/${restoreTarget.id}/restore`, {});
      } else if (restoreTarget.file) {
        const formData = new FormData();
        formData.append("file", restoreTarget.file);
        const res = await fetch(`${API_BASE_URL}/system/backups/restore-upload`, {
          method: "POST",
          body: formData
        });
        if (!res.ok) {
          const errBody = await res.json().catch(() => null);
          throw new Error(errBody?.message || "Khôi phục từ tệp thất bại.");
        }
      }

      setRestoreTarget(null);
      setRestoreConfirmText("");
      showNotice("success", "Khôi phục dữ liệu thành công! Bản sao lưu an toàn Pre-Restore đã được lưu tự động.");
      await Promise.all([loadBackupsAndSchedule(), loadAuditLogs()]);
    } catch (err: any) {
      showNotice("error", err?.message || "Khôi phục dữ liệu thất bại.");
    } finally {
      setRestoring(false);
    }
  };

  const renderDiffRows = (beforeObj: unknown, afterObj: unknown) => {
    const b = beforeObj && typeof beforeObj === "object" && !Array.isArray(beforeObj) ? (beforeObj as Record<string, unknown>) : {};
    const a = afterObj && typeof afterObj === "object" && !Array.isArray(afterObj) ? (afterObj as Record<string, unknown>) : {};
    const keys = Array.from(new Set([...Object.keys(b), ...Object.keys(a)]));

    if (keys.length === 0) {
      return (
        <div style={{ padding: 16, background: "#f8fafc", borderRadius: 8, fontSize: 12.5, color: "#64748b" }}>
          Sự kiện này không có dữ liệu JSON chi tiết trước/sau.
        </div>
      );
    }

    return (
      <table className="data-table compact tabular-nums" style={{ width: "100%" }}>
        <thead>
          <tr>
            <th>Trường dữ liệu</th>
            <th>Trước (Before)</th>
            <th>Sau (After)</th>
          </tr>
        </thead>
        <tbody>
          {keys.map((key) => {
            const valB = b[key] === undefined ? "—" : typeof b[key] === "object" ? JSON.stringify(b[key]) : String(b[key]);
            const valA = a[key] === undefined ? "—" : typeof a[key] === "object" ? JSON.stringify(a[key]) : String(a[key]);
            const changed = valB !== valA;
            return (
              <tr key={key} style={changed ? { background: "#f8fafc" } : undefined}>
                <td style={{ fontWeight: 600, color: "#0f172a", fontFamily: "monospace", fontSize: 12 }}>{key}</td>
                <td style={{ color: changed && valB !== "—" ? "#b91c1c" : "#64748b", wordBreak: "break-word", fontSize: 12.5 }}>{valB}</td>
                <td style={{ color: changed && valA !== "—" ? "#047857" : "#0f172a", fontWeight: changed ? 600 : 400, wordBreak: "break-word", fontSize: 12.5 }}>{valA}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    );
  };

  return (
    <AppShell activeModule="system">
      <div className="page-header" style={{ marginBottom: 16 }}>
        <div>
          <div className="breadcrumb" style={{ fontSize: 12, color: "#64748b", marginBottom: 4 }}>
            Trang chủ / Hệ thống &amp; Danh mục / <strong>Kiểm toán &amp; Sao lưu Dữ liệu</strong>
          </div>
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: "#0f172a" }}>
            Hệ thống: Nhật ký Audit &amp; Sao lưu Dữ liệu
          </h2>
        </div>

        <div style={{ display: "inline-flex", background: "#f1f5f9", padding: 3, borderRadius: 8, border: "1px solid #e2e8f0" }}>
          <button
            type="button"
            onClick={() => setActiveTab("audit")}
            style={{
              padding: "7px 14px",
              fontSize: 13,
              fontWeight: activeTab === "audit" ? 700 : 500,
              background: activeTab === "audit" ? "#0f172a" : "transparent",
              color: activeTab === "audit" ? "#ffffff" : "#475569",
              border: "none",
              borderRadius: 6,
              cursor: "pointer"
            }}
          >
            Nhật ký Hệ thống (Audit Log)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("backup")}
            style={{
              padding: "7px 14px",
              fontSize: 13,
              fontWeight: activeTab === "backup" ? 700 : 500,
              background: activeTab === "backup" ? "#0f172a" : "transparent",
              color: activeTab === "backup" ? "#ffffff" : "#475569",
              border: "none",
              borderRadius: 6,
              cursor: "pointer"
            }}
          >
            Sao lưu &amp; Khôi phục (Backup)
          </button>
        </div>
      </div>

      {toast && (
        <div
          style={{
            marginBottom: 14,
            padding: "10px 14px",
            borderRadius: 8,
            fontSize: 13,
            fontWeight: 600,
            background: toast.type === "success" ? "#ecfdf5" : "#fef2f2",
            color: toast.type === "success" ? "#065f46" : "#991b1b",
            border: `1px solid ${toast.type === "success" ? "#a7f3d0" : "#fecaca"}`
          }}
        >
          {toast.message}
        </div>
      )}

      {activeTab === "audit" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {/* Summary KPI Strip */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 14 }}>
            <div className="kpi-card">
              <div className="kpi-label" style={{ display: "flex", alignItems: "center" }}>
                Tổng sự kiện khớp bộ lọc
                <HelpTooltip
                  align="left"
                  text="Tổng số bản ghi nhật ký kiểm toán khớp điều kiện lọc, lưu trữ đầy đủ dữ liệu thay đổi Trước/Sau (Before/After JSON)."
                />
              </div>
              <div className="kpi-value tabular-nums" style={{ color: "#0f172a", marginTop: 4 }}>
                {(auditData?.pagination.total ?? 0).toLocaleString("vi-VN")}
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label" style={{ display: "flex", alignItems: "center" }}>
                Thao tác ghi nhận hôm nay
                <HelpTooltip
                  text="Số thao tác tạo mới, chỉnh sửa, xóa, thanh toán hoặc sao lưu được hệ thống tự động ghi nhận theo thời gian thực trong ngày."
                />
              </div>
              <div className="kpi-value tabular-nums" style={{ color: "#0f172a", marginTop: 4 }}>
                {(auditData?.summary.todayCount ?? 0).toLocaleString("vi-VN")}
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label" style={{ display: "flex", alignItems: "center" }}>
                Phân hệ / Bảng được giám sát
                <HelpTooltip
                  align="right"
                  text="Số phân hệ nghiệp vụ đang được theo dõi vết kiểm toán (Chứng từ, Thương lái, Tài sản cố định, Sao lưu/Khôi phục)."
                />
              </div>
              <div className="kpi-value tabular-nums" style={{ color: "#0f172a", marginTop: 4 }}>
                {auditData?.summary.entityNames.length ?? 0}
              </div>
            </div>
          </div>

          {/* Filter Toolbar */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 10,
              background: "#ffffff",
              padding: "12px 14px",
              borderRadius: 8,
              border: "1px solid #e2e8f0"
            }}
          >
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", flex: 1 }}>
              <input
                type="text"
                placeholder="Tìm mã chứng từ, nội dung, người thao tác..."
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setPage(1);
                }}
                style={{ padding: "6px 10px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13, width: 250 }}
              />
              <select
                value={entityFilter}
                onChange={(e) => {
                  setEntityFilter(e.target.value);
                  setPage(1);
                }}
                style={{ padding: "6px 10px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13, width: "auto" }}
              >
                <option value="ALL">Tất cả phân hệ</option>
                {(auditData?.summary.entityNames ?? []).map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
              <select
                value={actionFilter}
                onChange={(e) => {
                  setActionFilter(e.target.value);
                  setPage(1);
                }}
                style={{ padding: "6px 10px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13, width: "auto" }}
              >
                <option value="ALL">Tất cả hành động</option>
                {(auditData?.summary.actions ?? []).map((act) => (
                  <option key={act} value={act}>
                    {act}
                  </option>
                ))}
              </select>
              <select
                value={actorFilter}
                onChange={(e) => {
                  setActorFilter(e.target.value);
                  setPage(1);
                }}
                style={{ padding: "6px 10px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13, width: "auto" }}
              >
                <option value="ALL">Tất cả người dùng</option>
                {(auditData?.summary.actors ?? []).map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName} ({u.username})
                  </option>
                ))}
              </select>
              <div style={{ display: "inline-flex", alignItems: "center", gap: 4, border: "1px solid #cbd5e1", borderRadius: 6, padding: "2px 6px", background: "#fff" }}>
                <span style={{ fontSize: 12, color: "#64748b" }}>Ngày:</span>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => {
                    setFromDate(e.target.value);
                    setPage(1);
                  }}
                  style={{ border: "none", fontSize: 12, outline: "none", width: "auto" }}
                />
                <span style={{ color: "#94a3b8" }}>–</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => {
                    setToDate(e.target.value);
                    setPage(1);
                  }}
                  style={{ border: "none", fontSize: 12, outline: "none", width: "auto" }}
                />
              </div>
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              className="button"
              style={{
                background: "#ffffff",
                border: "1px solid #cbd5e1",
                color: "#0f172a",
                fontWeight: 600,
                display: "inline-flex",
                alignItems: "center",
                gap: 6
              }}
            >
              <AppIcon name="Download" size={14} />
              Xuất CSV
            </button>
          </div>

          {/* Audit Table */}
          <div className="table-card" style={{ background: "#ffffff", borderRadius: 8, border: "1px solid #e2e8f0", overflow: "hidden" }}>
            <div style={{ overflowX: "auto" }}>
              <table className="data-table compact tabular-nums" style={{ width: "100%" }}>
                <thead style={{ background: "#f8fafc", borderBottom: "1px solid #e2e8f0" }}>
                  <tr>
                    <th style={{ width: 165 }}>Thời gian</th>
                    <th style={{ width: 160 }}>Người thực hiện</th>
                    <th style={{ width: 185 }}>Hành động</th>
                    <th style={{ width: 130 }}>Phân hệ</th>
                    <th style={{ minWidth: 200 }}>Tóm tắt / Mã đối tượng</th>
                    <th style={{ width: 110, textAlign: "center" }}>Chi tiết</th>
                  </tr>
                </thead>
                <tbody>
                  {auditLoading ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: "center", padding: 28, color: "#64748b" }}>
                        Đang tải nhật ký hệ thống...
                      </td>
                    </tr>
                  ) : (auditData?.items.length ?? 0) === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: "center", padding: 28, color: "#64748b" }}>
                        Chưa có bản ghi kiểm toán nào khớp bộ lọc.
                      </td>
                    </tr>
                  ) : (
                    auditData?.items.map((item) => {
                      const badge = getActionBadgeStyle(item.action);
                      const previewPayload = item.afterData || item.beforeData;
                      const previewStr = previewPayload ? JSON.stringify(previewPayload).slice(0, 95) : "—";
                      return (
                        <tr key={item.id}>
                          <td style={{ whiteSpace: "nowrap", fontSize: 12, color: "#334155" }}>
                            {formatDateTime(item.createdAt)}
                          </td>
                          <td>
                            <div style={{ fontWeight: 600, fontSize: 12.5, color: "#0f172a" }}>{item.actor.fullName}</div>
                            <div style={{ fontSize: 11, color: "#64748b" }}>@{item.actor.username}</div>
                          </td>
                          <td>
                            <span
                              style={{
                                display: "inline-block",
                                padding: "2px 8px",
                                borderRadius: 4,
                                fontSize: 11,
                                fontWeight: 700,
                                background: badge.bg,
                                color: badge.color,
                                border: `1px solid ${badge.border}`,
                                whiteSpace: "nowrap"
                              }}
                            >
                              {item.action}
                            </span>
                          </td>
                          <td style={{ fontSize: 12.5, fontWeight: 600, color: "#334155" }}>{item.entityName}</td>
                          <td>
                            <div style={{ fontFamily: "monospace", fontSize: 11.5, color: "#475569" }}>
                              ID: {item.entityId.slice(0, 14)}…
                            </div>
                            <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 2 }}>{previewStr}</div>
                          </td>
                          <td style={{ textAlign: "center" }}>
                            <button
                              type="button"
                              onClick={() => setSelectedAudit(item)}
                              style={{
                                padding: "4px 10px",
                                fontSize: 12,
                                fontWeight: 600,
                                background: "#f8fafc",
                                color: "#0f172a",
                                border: "1px solid #cbd5e1",
                                borderRadius: 6,
                                cursor: "pointer"
                              }}
                            >
                              Xem Diff
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 14px", borderTop: "1px solid #e2e8f0", background: "#f8fafc", fontSize: 12.5 }}>
              <span style={{ color: "#475569" }}>
                Trang {auditData?.pagination.page ?? 1} / {auditData?.pagination.totalPages ?? 1} ({auditData?.pagination.total ?? 0} bản ghi)
              </span>
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  style={{ padding: "4px 10px", borderRadius: 6, border: "1px solid #cbd5e1", background: "#fff", cursor: page <= 1 ? "not-allowed" : "pointer", opacity: page <= 1 ? 0.5 : 1 }}
                >
                  Trước
                </button>
                <button
                  type="button"
                  disabled={!auditData || page >= auditData.pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  style={{ padding: "4px 10px", borderRadius: 6, border: "1px solid #cbd5e1", background: "#fff", cursor: !auditData || page >= auditData.pagination.totalPages ? "not-allowed" : "pointer", opacity: !auditData || page >= auditData.pagination.totalPages ? 0.5 : 1 }}
                >
                  Sau
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === "backup" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {/* Summary KPI Strip */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 14 }}>
            <div className="kpi-card">
              <div className="kpi-label">Bản sao lưu gần nhất</div>
              <div className="kpi-value tabular-nums" style={{ color: "#0f172a", fontSize: 18, marginTop: 6 }}>
                {formatDateTime(backupsData?.summary.latestBackupAt)}
              </div>
              <div className="kpi-delta" style={{ color: "#64748b" }}>Định dạng JSON Snapshot + SHA-256</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Kho lưu trữ trên máy chủ</div>
              <div className="kpi-value tabular-nums" style={{ color: "#0f172a", marginTop: 4 }}>
                {backupsData?.summary.totalCount ?? 0} bản ({formatBytes(backupsData?.summary.totalBytes ?? 0)})
              </div>
              <div className="kpi-delta" style={{ color: "#64748b" }}>Tự động giữ {schedule.retentionCount} bản gần nhất</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Sao lưu tự động hằng ngày</div>
              <div className="kpi-value tabular-nums" style={{ color: schedule.enabled ? "#047857" : "#64748b", marginTop: 4 }}>
                {schedule.enabled ? `Đang bật (${schedule.cronTime})` : "Đang tắt"}
              </div>
              <div className="kpi-delta" style={{ color: "#64748b" }}>
                Chạy gần nhất: {formatDateTime(schedule.lastRunAt)}
              </div>
            </div>
          </div>

          {/* Action & Schedule Row */}
          <div style={{ display: "grid", gridTemplateColumns: "1.1fr 0.9fr", gap: 16 }}>
            {/* Manual Backup & Upload Restore */}
            <div className="panel" style={{ padding: 18, background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: 10 }}>
              <h3 style={{ margin: "0 0 10px", fontSize: 15, fontWeight: 700, color: "#0f172a" }}>
                Sao lưu Thủ công &amp; Khôi phục từ Tệp
              </h3>
              <p style={{ margin: "0 0 12px", fontSize: 12.5, color: "#64748b" }}>
                Tạo ảnh chụp toàn bộ dữ liệu kế toán, thu mua, bán hàng, kho, tài sản và đối tác của xưởng ngay lập tức.
              </p>

              <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
                <input
                  type="text"
                  placeholder="Ghi chú bản sao lưu (vd: Trước khi chốt sổ tháng 11)..."
                  value={backupNotes}
                  onChange={(e) => setBackupNotes(e.target.value)}
                  style={{ flex: 1, padding: "7px 10px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13 }}
                />
                <button
                  type="button"
                  disabled={creatingBackup}
                  onClick={handleCreateBackup}
                  className="button primary"
                  style={{ fontWeight: 700, whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: 6 }}
                >
                  <AppIcon name="Database" size={14} />
                  {creatingBackup ? "Đang sao lưu..." : "Sao lưu ngay"}
                </button>
              </div>

              <div style={{ paddingTop: 12, borderTop: "1px solid #f1f5f9", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                <span style={{ fontSize: 12.5, color: "#475569" }}>
                  Khôi phục từ tệp <code>.json</code> đã tải về máy trước đó:
                </span>
                <label
                  style={{
                    padding: "6px 12px",
                    borderRadius: 6,
                    border: "1px solid #cbd5e1",
                    background: "#f8fafc",
                    color: "#0f172a",
                    fontSize: 12.5,
                    fontWeight: 600,
                    cursor: "pointer"
                  }}
                >
                  Chọn tệp Backup để Khôi phục
                  <input
                    type="file"
                    accept=".json,application/json"
                    style={{ display: "none" }}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        setRestoreTarget({ fileName: file.name, file });
                        setRestoreConfirmText("");
                      }
                      e.target.value = "";
                    }}
                  />
                </label>
              </div>
            </div>

            {/* Auto-Backup Schedule Config */}
            <form
              onSubmit={handleSaveSchedule}
              className="panel"
              style={{ padding: 18, background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: 10 }}
            >
              <h3 style={{ margin: "0 0 10px", fontSize: 15, fontWeight: 700, color: "#0f172a" }}>
                Cấu hình Lịch Sao lưu Tự động
              </h3>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, marginBottom: 14 }}>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "#475569" }}>
                  Trạng thái
                  <select
                    value={schedule.enabled ? "ON" : "OFF"}
                    onChange={(e) => setSchedule({ ...schedule, enabled: e.target.value === "ON" })}
                    style={{ padding: "6px 8px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13 }}
                  >
                    <option value="ON">Tự động bật</option>
                    <option value="OFF">Tạm tắt</option>
                  </select>
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "#475569" }}>
                  Giờ chạy hằng ngày
                  <input
                    type="time"
                    value={schedule.cronTime}
                    onChange={(e) => setSchedule({ ...schedule, cronTime: e.target.value })}
                    style={{ padding: "5px 8px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13 }}
                  />
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "#475569" }}>
                  Giữ tối đa (bản)
                  <input
                    type="number"
                    min={1}
                    max={90}
                    value={schedule.retentionCount}
                    onChange={(e) => setSchedule({ ...schedule, retentionCount: Number(e.target.value) })}
                    style={{ padding: "6px 8px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13 }}
                  />
                </label>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 11.5, color: "#64748b" }}>
                  Các bản cũ vượt quá giới hạn sẽ tự động dọn dẹp.
                </span>
                <button
                  type="submit"
                  disabled={savingSchedule}
                  style={{
                    padding: "6px 14px",
                    borderRadius: 6,
                    border: "1px solid #0f172a",
                    background: "#0f172a",
                    color: "#ffffff",
                    fontSize: 12.5,
                    fontWeight: 600,
                    cursor: "pointer"
                  }}
                >
                  {savingSchedule ? "Đang lưu..." : "Lưu cấu hình"}
                </button>
              </div>
            </form>
          </div>

          {/* Backup Snapshots List */}
          <div className="table-card" style={{ background: "#ffffff", borderRadius: 8, border: "1px solid #e2e8f0", overflow: "hidden" }}>
            <div style={{ overflowX: "auto" }}>
              <table className="data-table compact tabular-nums" style={{ width: "100%" }}>
                <thead style={{ background: "#f8fafc", borderBottom: "1px solid #e2e8f0" }}>
                  <tr>
                    <th>Tệp sao lưu &amp; Ghi chú</th>
                    <th style={{ width: 155 }}>Thời gian tạo</th>
                    <th style={{ width: 135 }}>Loại</th>
                    <th style={{ width: 95, textAlign: "right" }}>Bản ghi</th>
                    <th style={{ width: 95, textAlign: "right" }}>Dung lượng</th>
                    <th style={{ width: 125 }}>SHA-256</th>
                    <th style={{ width: 225, textAlign: "center" }}>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {backupsLoading ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: "center", padding: 28, color: "#64748b" }}>
                        Đang tải danh sách bản sao lưu...
                      </td>
                    </tr>
                  ) : (backupsData?.items.length ?? 0) === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: "center", padding: 28, color: "#64748b" }}>
                        Chưa có bản sao lưu nào. Bấm <strong>Sao lưu ngay</strong> để tạo bản đầu tiên.
                      </td>
                    </tr>
                  ) : (
                    backupsData?.items.map((b) => (
                      <tr key={b.id}>
                        <td>
                          <div style={{ fontWeight: 600, fontSize: 12.5, color: "#0f172a", fontFamily: "monospace" }}>
                            {b.fileName}
                          </div>
                          <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 2 }}>{b.notes || "—"}</div>
                        </td>
                        <td style={{ fontSize: 12, color: "#334155", whiteSpace: "nowrap" }}>
                          {formatDateTime(b.createdAt)}
                        </td>
                        <td>
                          <span
                            style={{
                              padding: "2px 8px",
                              borderRadius: 4,
                              fontSize: 11,
                              fontWeight: 600,
                              background: b.triggerType === "PRE_RESTORE" ? "#fffbeb" : "#f1f5f9",
                              color: b.triggerType === "PRE_RESTORE" ? "#b45309" : "#334155",
                              border: "1px solid #e2e8f0"
                            }}
                          >
                            {getTriggerLabel(b.triggerType)}
                          </span>
                        </td>
                        <td style={{ textAlign: "right", fontWeight: 600 }}>
                          {sumRecords(b.tableCounts).toLocaleString("vi-VN")}
                        </td>
                        <td style={{ textAlign: "right", color: "#475569" }}>{formatBytes(b.sizeBytes)}</td>
                        <td style={{ fontFamily: "monospace", fontSize: 11.5, color: "#64748b" }}>
                          {b.checksumSha256.slice(0, 12)}…
                        </td>
                        <td style={{ textAlign: "center" }}>
                          <div style={{ display: "inline-flex", gap: 6 }}>
                            <a
                              href={`${API_BASE_URL}/system/backups/${b.id}/download`}
                              style={{
                                padding: "4px 8px",
                                borderRadius: 5,
                                border: "1px solid #cbd5e1",
                                background: "#fff",
                                color: "#0f172a",
                                fontSize: 11.5,
                                fontWeight: 600,
                                textDecoration: "none"
                              }}
                            >
                              Tải về
                            </a>
                            <button
                              type="button"
                              onClick={() => {
                                setRestoreTarget({ id: b.id, fileName: b.fileName });
                                setRestoreConfirmText("");
                              }}
                              style={{
                                padding: "4px 8px",
                                borderRadius: 5,
                                border: "1px solid #fde68a",
                                background: "#fffbeb",
                                color: "#b45309",
                                fontSize: 11.5,
                                fontWeight: 600,
                                cursor: "pointer"
                              }}
                            >
                              Khôi phục
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteBackup(b)}
                              style={{
                                padding: "4px 8px",
                                borderRadius: 5,
                                border: "1px solid #fecaca",
                                background: "#fef2f2",
                                color: "#b91c1c",
                                fontSize: 11.5,
                                fontWeight: 600,
                                cursor: "pointer"
                              }}
                            >
                              Xóa
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Slide-over Drawer: Audit Diff */}
      {selectedAudit && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.45)",
            zIndex: 60,
            display: "flex",
            justifyContent: "flex-end"
          }}
          onClick={() => setSelectedAudit(null)}
        >
          <div
            style={{
              width: "min(620px, 100vw)",
              height: "100%",
              background: "#ffffff",
              display: "flex",
              flexDirection: "column",
              boxShadow: "-8px 0 24px rgba(15, 23, 42, 0.14)"
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: "16px 20px", borderBottom: "1px solid #e2e8f0", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <div style={{ fontSize: 16, fontWeight: 700, color: "#0f172a" }}>
                  Chi tiết Nhật ký Kiểm toán
                </div>
                <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
                  {selectedAudit.action} • {selectedAudit.entityName} ({selectedAudit.entityId})
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAudit(null)}
                style={{ border: "1px solid #cbd5e1", background: "#fff", borderRadius: 6, padding: "4px 10px", cursor: "pointer", fontWeight: 600 }}
              >
                Đóng
              </button>
            </div>

            <div style={{ padding: 20, overflowY: "auto", flex: 1, display: "flex", flexDirection: "column", gap: 16 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, background: "#f8fafc", padding: 12, borderRadius: 8, border: "1px solid #e2e8f0", fontSize: 12.5 }}>
                <div>
                  <span style={{ color: "#64748b" }}>Người thực hiện: </span>
                  <strong>{selectedAudit.actor.fullName} (@{selectedAudit.actor.username})</strong>
                </div>
                <div>
                  <span style={{ color: "#64748b" }}>Thời gian: </span>
                  <strong>{formatDateTime(selectedAudit.createdAt)}</strong>
                </div>
                <div>
                  <span style={{ color: "#64748b" }}>IP: </span>
                  <span style={{ fontFamily: "monospace" }}>{selectedAudit.ipAddress || "—"}</span>
                </div>
                <div>
                  <span style={{ color: "#64748b" }}>Request ID: </span>
                  <span style={{ fontFamily: "monospace" }}>{selectedAudit.requestId?.slice(0, 14) || "—"}</span>
                </div>
              </div>

              <div>
                <h4 style={{ margin: "0 0 8px", fontSize: 13.5, fontWeight: 700, color: "#0f172a" }}>
                  So sánh Thay đổi Dữ liệu (Before vs After)
                </h4>
                {renderDiffRows(selectedAudit.beforeData, selectedAudit.afterData)}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Restore Confirmation Modal */}
      {restoreTarget && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.5)",
            zIndex: 70,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16
          }}
        >
          <div style={{ width: "min(480px, 100%)", background: "#ffffff", borderRadius: 10, padding: 22, boxShadow: "0 20px 35px rgba(15, 23, 42, 0.2)" }}>
            <h3 style={{ margin: "0 0 8px", fontSize: 16, fontWeight: 700, color: "#b91c1c" }}>
              Xác nhận Khôi phục Dữ liệu
            </h3>
            <p style={{ margin: "0 0 12px", fontSize: 13, color: "#334155", lineHeight: 1.5 }}>
              Hệ thống sẽ khôi phục dữ liệu từ tệp <strong style={{ fontFamily: "monospace" }}>{restoreTarget.fileName}</strong>.
              Trước khi ghi đè, hệ thống sẽ tự động tạo một bản sao lưu an toàn <strong>PRE_RESTORE</strong>.
            </p>
            <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12.5, color: "#0f172a", marginBottom: 14 }}>
              <span>
                Nhập <strong>KHOI-PHUC</strong> để xác nhận:
              </span>
              <input
                type="text"
                value={restoreConfirmText}
                onChange={(e) => setRestoreConfirmText(e.target.value)}
                placeholder="KHOI-PHUC"
                style={{ padding: "8px 10px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13, fontFamily: "monospace" }}
              />
            </label>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button
                type="button"
                disabled={restoring}
                onClick={() => setRestoreTarget(null)}
                style={{ padding: "7px 14px", borderRadius: 6, border: "1px solid #cbd5e1", background: "#fff", cursor: "pointer", fontWeight: 600 }}
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={restoring}
                onClick={handleExecuteRestore}
                style={{
                  padding: "7px 14px",
                  borderRadius: 6,
                  border: "none",
                  background: "#b91c1c",
                  color: "#ffffff",
                  cursor: "pointer",
                  fontWeight: 700
                }}
              >
                {restoring ? "Đang khôi phục..." : "Xác nhận Khôi phục"}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
