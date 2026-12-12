"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon, type IconName } from "../../../_ui/icon";

const TABS: readonly { href: string; label: string; icon: IconName }[] = [
  { href: "/business", label: "Library", icon: "license" },
  { href: "/business/discover", label: "Discover", icon: "search" },
  { href: "/business/compliance", label: "Compliance", icon: "qr" },
];

function isActive(pathname: string, href: string) {
  if (href === "/business") return pathname === "/business" || pathname.startsWith("/business/faces");
  return pathname.startsWith(href);
}

export function TopBar({ companyName, alertCount, alerts }: { companyName: string; alertCount: number; alerts: React.ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <header className="ui-topbar">
      <Link href="/" className="ui-wordmark">
        Statueto
      </Link>
      <nav className="ui-tabs" aria-label="Workspace">
        {TABS.map((t) => (
          <Link key={t.href} href={t.href} className="ui-tab" aria-current={isActive(pathname, t.href) ? "page" : undefined}>
            <Icon name={t.icon} size={18} />
            <span className="ui-tab-label">{t.label}</span>
          </Link>
        ))}
      </nav>
      <div className="ui-row ui-gap-8">
        <div ref={boxRef} style={{ position: "relative" }}>
          <button
            type="button"
            className="ui-icon-btn"
            aria-label={`Alerts, ${alertCount} new`}
            aria-expanded={open}
            title="Alerts"
            onClick={() => setOpen((o) => !o)}
          >
            <Icon name="bell" />
            {alertCount > 0 && <span className="ui-badge-count ui-num">{alertCount}</span>}
          </button>
          {open && (
            <div className="ui-popover" role="dialog" aria-label="Alerts">
              {alerts}
            </div>
          )}
        </div>
        <Link href="/business/company" className="ui-account-pill" aria-current={pathname.startsWith("/business/company") ? "page" : undefined}>
          <span className="ui-avatar ui-avatar-sm" style={{ width: 28, height: 28, background: "var(--apricot-100)", color: "var(--apricot-ink)" }}>
            <Icon name="building" size={16} />
          </span>
          <span className="ui-account-name">{companyName}</span>
        </Link>
      </div>
    </header>
  );
}
