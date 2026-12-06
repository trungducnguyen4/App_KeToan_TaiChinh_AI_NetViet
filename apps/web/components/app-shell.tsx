import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import { workitModules } from "@domain/index";
import { supabase } from "../lib/supabase";
import { AppIcon } from "./icons";

export function AppShell({ children, activeModule = "accounting" }: { children: React.ReactNode; activeModule?: string }) {
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setSidebarCollapsed(localStorage.getItem("daudua_sidebar_collapsed") === "1");
    }
  }, []);

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      if (typeof window !== "undefined") {
        localStorage.setItem("daudua_sidebar_collapsed", next ? "1" : "0");
      }
      return next;
    });
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    router.replace("/login");
  };

  return (
    <div className={`app-shell ${sidebarCollapsed ? "is-sidebar-collapsed" : ""}`}>
      <style>{`
        .desktop-sidebar-toggle {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 32px;
          height: 32px;
          border-radius: 7px;
          border: 1px solid #e2e8f0;
          background: #ffffff;
          color: #334155;
          cursor: pointer;
          flex-shrink: 0;
        }
        .desktop-sidebar-toggle:hover {
          background: #f1f5f9;
        }
        @media (max-width: 900px) {
          .desktop-sidebar-toggle {
            display: none;
          }
        }
        @media (min-width: 901px) {
          .app-shell.is-sidebar-collapsed {
            grid-template-columns: 0 1fr !important;
          }
          .app-shell.is-sidebar-collapsed .sidebar {
            width: 0 !important;
            min-width: 0 !important;
            padding: 0 !important;
            overflow: hidden !important;
            border: none !important;
          }
        }
      `}</style>
      {/* Mobile Backdrop */}
      <div
        className={`sidebar-backdrop ${mobileMenuOpen ? "is-open" : ""}`}
        onClick={() => setMobileMenuOpen(false)}
        aria-hidden="true"
      />

      <aside className={`sidebar ${mobileMenuOpen ? "is-open" : ""}`}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 26 }}>
          <a href="/dashboard" className="brand" style={{ marginBottom: 0 }} onClick={() => setMobileMenuOpen(false)}>
            <span
              className="brand-mark"
              style={{
                background: "#18181b",
                border: "1px solid rgba(212, 177, 142, 0.55)",
                boxShadow: "0 4px 12px rgba(0, 0, 0, 0.35)",
                borderRadius: "10px",
                overflow: "hidden",
                padding: 0,
                display: "block"
              }}
            >
              <img
                src="/phu-hai-oil-logo.jpg"
                alt="Phú Hải Oil"
                style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
              />
            </span>
            <span>
              <span className="brand-title" style={{ letterSpacing: "0.01em" }}>Phú Hải Oil</span>
              <span className="brand-subtitle">Quản trị Xưởng &amp; Giá thành</span>
            </span>
          </a>
          <button
            type="button"
            className="mobile-nav-toggle"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Đóng menu"
            style={{ color: "#ffffff", borderColor: "rgba(255, 255, 255, 0.2)" }}
          >
            <AppIcon name="X" size={18} />
          </button>
        </div>

        <nav className="nav-section" aria-label="Tổng quan điều hành">
          <p className="nav-section-title">Trung tâm Điều hành</p>
          <a
            href="/dashboard"
            onClick={() => setMobileMenuOpen(false)}
            className={`module-link ${activeModule === "dashboard" ? "is-active" : ""}`}
          >
            <span className="module-icon">
              <AppIcon name="LayoutGrid" />
            </span>
            <span className="module-copy">
              <span className="module-name">Trang chủ</span>
            </span>
          </a>
        </nav>

        <nav className="nav-section" aria-label="Quy trình nghiệp vụ">
          <p className="nav-section-title">Quy trình Vận hành Xưởng</p>
          {workitModules.slice(0, 7).map((module) => (
            <a
              key={module.key}
              href={module.route}
              onClick={() => setMobileMenuOpen(false)}
              className={`module-link ${activeModule === module.key ? "is-active" : ""}`}
            >
              <span className="module-icon">
                <AppIcon name={module.icon} />
              </span>
              <span className="module-copy">
                <span className="module-name">{module.name}</span>
              </span>
            </a>
          ))}
        </nav>

        <nav className="nav-section" aria-label="Hệ thống và danh mục">
          <p className="nav-section-title">Hệ thống & Danh mục</p>
          {workitModules.slice(7).map((module) => (
            <a
              key={module.key}
              href={module.route}
              onClick={() => setMobileMenuOpen(false)}
              className={`module-link ${activeModule === module.key ? "is-active" : ""}`}
            >
              <span className="module-icon">
                <AppIcon name={module.icon} />
              </span>
              <span className="module-copy">
                <span className="module-name">{module.name}</span>
              </span>
            </a>
          ))}
        </nav>
      </aside>

      <main className="content">
        <header className="topbar">
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <button
              type="button"
              className="mobile-nav-toggle"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-label="Mở danh mục điều hướng"
            >
              <AppIcon name="Menu" size={20} />
            </button>
            <button
              type="button"
              className="desktop-sidebar-toggle"
              onClick={toggleSidebar}
              title={sidebarCollapsed ? "Mở thanh điều hướng" : "Thu gọn thanh điều hướng"}
              aria-label={sidebarCollapsed ? "Mở thanh điều hướng" : "Thu gọn thanh điều hướng"}
            >
              <AppIcon name="Menu" size={17} />
            </button>
            <h1>Phú Hải Oil — Quản trị Thu mua &amp; Ép lọc Dầu dừa</h1>
          </div>
          <div className="topbar-actions">
            <span className="avatar" title="Quản trị Xưởng (admin1)">AD</span>
            <button
              type="button"
              onClick={handleLogout}
              title="Đăng xuất khỏi hệ thống"
              className="btn-logout"
              style={{ cursor: "pointer" }}
            >
              <AppIcon name="LogOut" size={13} />
              Đăng xuất
            </button>
          </div>
        </header>
        {children}
      </main>
    </div>
  );
}
