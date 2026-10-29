import { Link, NavLink, useNavigate } from "react-router-dom";
import { useRef, useState, type ReactNode } from "react";
import { useTheme } from "../ThemeContext";
import { ISun, IMoon } from "./Icons";

const LINKS = [
  { to: "/", label: "Home", end: true },
  { to: "/services", label: "Services" },
  { to: "/pricing", label: "Pricing" },
  { to: "/about", label: "About" },
  { to: "/reviews", label: "Reviews" },
  { to: "/faqs", label: "FAQs" },
  { to: "/contact", label: "Contact" },
];

export default function MarketingLayout({ children }: { children: ReactNode }) {
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const { theme, toggle } = useTheme();

  function onMove(e: React.MouseEvent<HTMLDivElement>) {
    const el = rootRef.current;
    if (!el) return;
    el.style.setProperty("--mx", `${e.clientX}px`);
    el.style.setProperty("--my", `${e.clientY}px`);
  }

  return (
    <div className="mk" ref={rootRef} onMouseMove={onMove}>
      <div className="mk-cursor-glow" aria-hidden="true" />
      <div className="mk-nav-shell">
        <header className="mk-nav">
          <Link to="/" className="mk-logo" onClick={() => setOpen(false)}>
            Klever<span>Klimb</span>
          </Link>

          <nav className={`mk-links ${open ? "open" : ""}`}>
            {LINKS.map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                end={l.end}
                className={({ isActive }) => `mk-link ${isActive ? "active" : ""}`}
                onClick={() => setOpen(false)}
              >
                {l.label}
              </NavLink>
            ))}
          </nav>

          <div className="mk-nav-actions">
            <button
              className="mk-theme-toggle"
              onClick={toggle}
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              title={theme === "dark" ? "Light mode" : "Dark mode"}
            >
              {theme === "dark" ? <ISun /> : <IMoon />}
            </button>
            <button className="mk-btn ghost" onClick={() => nav("/login")}>Sign in</button>
            <button className="mk-btn solid" onClick={() => nav("/login")}>Get started</button>
            <button className="mk-burger" onClick={() => setOpen((o) => !o)} aria-label="Menu">
              {open ? "✕" : "☰"}
            </button>
          </div>
        </header>
      </div>

      <main>{children}</main>

      <footer className="mk-footer">
        <div className="mk-footer-grid">
          <div className="mk-footer-brand">
            <div className="mk-logo">Klever<span>Klimb</span></div>
            <p>The UK compliance-first AI listing engine. Verify every claim against real evidence.</p>
          </div>
          <div className="mk-footer-col">
            <h4>Product</h4>
            <Link to="/services">Services</Link>
            <Link to="/pricing">Pricing</Link>
            <Link to="/reviews">Reviews</Link>
            <Link to="/faqs">FAQs</Link>
          </div>
          <div className="mk-footer-col">
            <h4>Company</h4>
            <Link to="/about">About us</Link>
            <Link to="/contact">Contact</Link>
            <button className="mk-linklike" onClick={() => nav("/login")}>Sign in</button>
          </div>
          <div className="mk-footer-col">
            <h4>Get started</h4>
            <button className="mk-btn solid sm" onClick={() => nav("/login")}>Create free account</button>
            <p className="mk-mini">No card required.</p>
          </div>
        </div>
        <div className="mk-footer-base">
          <span>© {new Date().getFullYear()} KleverKlimb</span>
          <span>United Kingdom · Built for UK marketplaces</span>
        </div>
      </footer>
    </div>
  );
}
