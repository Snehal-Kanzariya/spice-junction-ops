"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_ITEMS, screenTitle, type NavIcon } from "@/lib/nav";
import { RESTAURANT } from "@/lib/restaurant";

const COLLAPSE_KEY = "sj.sidebar.collapsed";

/** Light sidebar + top bar around every screen. */
export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "/floor";
  const [collapsed, setCollapsed] = useState(false);
  const [now, setNow] = useState<Date | null>(null);

  // Start collapsed on narrower tablets unless the staff chose otherwise.
  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(COLLAPSE_KEY);
    } catch {}
    setCollapsed(saved !== null ? saved === "1" : window.innerWidth < 1100);
  }, []);

  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(t);
  }, []);

  function toggle() {
    setCollapsed((c) => {
      try {
        localStorage.setItem(COLLAPSE_KEY, c ? "0" : "1");
      } catch {}
      return !c;
    });
  }

  return (
    <div className={`shell ${collapsed ? "is-collapsed" : ""}`}>
      <aside className="sidebar">
        <Link href="/floor" className="sb-brand" aria-label={`${RESTAURANT.name} home`}>
          <span className="sb-logo" aria-hidden>
            <FlameIcon />
          </span>
          <span className="sb-brand-text">
            <span className="sb-name">Spice</span>
            <span className="sb-name light">Junction</span>
          </span>
        </Link>

        <nav className="sb-nav" aria-label="Main">
          {NAV_ITEMS.map((item) => {
            const active = item.matches.some((m) => pathname.startsWith(m));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`sb-link ${active ? "is-active" : ""}`}
                aria-current={active ? "page" : undefined}
              >
                <Icon name={item.icon} />
                <span className="sb-label">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="sb-foot">
          <div className="sb-tip">
            <span className="sb-tip-photo" aria-hidden />
            <span className="sb-tip-text">
              <span className="sb-tip-title">Tonight&apos;s service</span>
              Tap a table on the floor to seat guests, take orders and bill.
            </span>
          </div>
        </div>
      </aside>

      <div className="shell-main">
        <header className="topbar">
          <button className="tb-menu" onClick={toggle} aria-label={collapsed ? "Show menu" : "Hide menu"}>
            <span />
            <span />
            <span />
          </button>
          <h1 className="tb-title">{screenTitle(pathname)}</h1>
          <div className="tb-right">
            {now && (
              <div className="tb-clock">
                <span className="tb-time">{now.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</span>
                <span className="tb-date">
                  {now.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}
                </span>
              </div>
            )}
            <div className="tb-avatar" aria-hidden>
              SJ
            </div>
          </div>
        </header>
        <main className="app-main">{children}</main>
      </div>
    </div>
  );
}

const svgProps = {
  width: 24,
  height: 24,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

function FlameIcon() {
  return (
    <svg {...svgProps} width={22} height={22}>
      <path d="M8 4c1.5 2-1.5 3.5 0 6M12 3c1.8 2.5-1.8 4.5 0 7.5M16 4c1.5 2-1.5 3.5 0 6" />
      <path d="M5 14h14a7 7 0 0 1-14 0Z" />
    </svg>
  );
}

function Icon({ name }: { name: NavIcon }) {
  if (name === "reports")
    return (
      <svg {...svgProps} className="sb-icon">
        <path d="M4 20V10M10 20V4M16 20v-7M21 20H3" />
      </svg>
    );
  return (
    <svg {...svgProps} className="sb-icon">
      <rect x="3" y="3" width="7.5" height="7.5" rx="2" />
      <rect x="13.5" y="3" width="7.5" height="7.5" rx="2" />
      <rect x="3" y="13.5" width="7.5" height="7.5" rx="2" />
      <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2" />
    </svg>
  );
}
