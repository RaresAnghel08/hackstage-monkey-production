"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { label: "Marketplace", href: "/marketplace" },
] as const;

export function SiteHeader() {
  const pathname = usePathname();
  return (
    <header className="site-header">
      <Link className="wordmark" href="/" aria-label="Statueto home">
        Statueto
      </Link>
      <nav className="site-nav" aria-label="Primary">
        {LINKS.map((link) => (
          <Link key={link.href} href={link.href} aria-current={pathname === link.href ? "page" : undefined}>
            {link.label}
          </Link>
        ))}
      </nav>
      <div className="site-actions">
        <a className="btn btn-outline" href="#">
          Contact us
        </a>
        <a className="btn btn-solid" href="#">
          Log in
        </a>
      </div>
    </header>
  );
}
