import { NavLink, useNavigate } from "react-router-dom";
import { useState, type ReactNode } from "react";
import { useWorkspace } from "../WorkspaceContext";
import { useAuth } from "../AuthContext";
import { useTheme } from "../ThemeContext";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return (parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "");
}

export default function AppLayout({ children }: { children: ReactNode }) {
  const { workspace, clear } = useWorkspace();
  const { user, logout } = useAuth();
  const { theme, toggle } = useTheme();
  const nav = useNavigate();
  const [navOpen, setNavOpen] = useState(false);
  const [wsMenuOpen, setWsMenuOpen] = useState(false);

  function handleLogout() {
    logout();
    clear();
    nav("/login");
  }

  function switchWorkspace() {
    setWsMenuOpen(false);
    clear();
    nav("/onboarding");
  }

  return (
    <div className="app-shell">
      {/* Mobile top bar */}
      <div className="mobile-topbar">
        <button className="mt-menu" onClick={() => setNavOpen(true)} aria-label="Open menu">☰</button>
        <div className="brand" style={{ padding: 0 }}>
          <span className="mark">▲</span>
          <span className="word">Klever<span>Klimb</span></span>
        </div>
        <button className="lp-icon-btn" onClick={toggle} aria-label="Toggle theme">{theme === "dark" ? "🌙" : "☀️"}</button>
      </div>

      {navOpen && <div className="nav-backdrop" onClick={() => setNavOpen(false)} />}

      <aside className={`sidebar ${navOpen ? "open" : ""}`}>
        <div className="brand">
          <span className="mark">▲</span>
          <span className="word">Klever<span>Klimb</span></span>
        </div>

        <div className="section-label">Workspace</div>
        <div className="ws-switcher-wrap">
          <button
            className="ws-switcher"
            onClick={() => setWsMenuOpen((o) => !o)}
            title="Workspace options"
            aria-expanded={wsMenuOpen}
          >
            <div className="ws-avatar">
              {workspace ? initials(workspace.brand_name) : "?"}
            </div>
            <div style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
              <div className="ws-name">{workspace?.brand_name ?? "No workspace"}</div>
              <div className="ws-sub">{workspace?.category ?? "—"}</div>
            </div>
            <span className="ws-caret" style={{ transform: wsMenuOpen ? "rotate(180deg)" : "none" }}>⌄</span>
          </button>

          {wsMenuOpen && (
            <>
              <div className="ws-menu-backdrop" onClick={() => setWsMenuOpen(false)} />
              <div className="ws-menu">
                <div className="ws-menu-label">Current workspace</div>
                <div className="ws-menu-current">
                  <div className="ws-avatar sm">{workspace ? initials(workspace.brand_name) : "?"}</div>
                  <div style={{ minWidth: 0 }}>
                    <div className="ws-name">{workspace?.brand_name ?? "—"}</div>
                    <div className="ws-sub">{workspace?.company_name ?? ""}</div>
                  </div>
                </div>
                <div className="ws-menu-divider" />
                <button className="ws-menu-item" onClick={switchWorkspace}>
                  <span>🔄</span> Switch workspace
                </button>
                <button className="ws-menu-item" onClick={switchWorkspace}>
                  <span>➕</span> Create new workspace
                </button>
              </div>
            </>
          )}
        </div>

        <NavLink to="/dashboard" className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`} onClick={() => setNavOpen(false)}>
          <span className="ico">▦</span> Dashboard
        </NavLink>

        <div className="section-label">Compliance</div>
        <NavLink to="/compliance-rules" className={({ isActive }) => `nav-item featured ${isActive ? "active" : ""}`} onClick={() => setNavOpen(false)}>
          <span className="ico">🛡</span> Compliance Engine
          <span className="nav-badge">Core</span>
        </NavLink>

        <div className="section-label">Tools</div>
        <NavLink to="/listing" className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`} onClick={() => setNavOpen(false)}>
          <span className="ico">✨</span> Listing AI
        </NavLink>
        <NavLink to="/analysis" className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`} onClick={() => setNavOpen(false)}>
          <span className="ico">📊</span> Competitor Analysis
        </NavLink>
        <NavLink to="/whats-working" className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`} onClick={() => setNavOpen(false)}>
          <span className="ico">📈</span> What's working
        </NavLink>
        {user?.is_admin && (
          <NavLink to="/rdmetrics" className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`} onClick={() => setNavOpen(false)}>
            <span className="ico">🔬</span> R&D Metrics
          </NavLink>
        )}

        <div className="spacer" />

        {/* Theme toggle */}
        <button
          className="theme-toggle"
          onClick={toggle}
          title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
        >
          <span className="tt-track">
            <span className="tt-knob">{theme === "dark" ? "🌙" : "☀️"}</span>
          </span>
          <span className="tt-label">{theme === "dark" ? "Dark mode" : "Light mode"}</span>
        </button>


        <div className="user-card">
          <div className="avatar">{user?.full_name ? initials(user.full_name) : (user?.email?.[0]?.toUpperCase() ?? "KK")}</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="u-name" style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
              {user?.full_name || user?.email || "KleverKlimb"}
            </div>
            <div className="u-plan">{user?.is_admin ? "Admin · Free plan" : "Free plan"}</div>
          </div>
          <button
            className="ghost mini"
            onClick={handleLogout}
            title="Sign out"
            style={{ whiteSpace: "nowrap" }}
          >
            Sign out
          </button>
        </div>
      </aside>

      <main className="main">{children}</main>
    </div>
  );
}
