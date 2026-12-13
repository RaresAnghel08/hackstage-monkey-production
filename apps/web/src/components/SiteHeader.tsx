"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "./Logo";

const LINKS = [
  { label: "Marketplace", href: "/marketplace" },
] as const;

export function SiteHeader() {
  const pathname = usePathname();
  return (
    <header className="site-header">
      <Link className="wordmark" href="/" aria-label="Statueto home">
        <Logo size={34} />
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
        <Link className="btn btn-outline" href="/become-a-model">
          Become a model
        </Link>
        <Link className="btn btn-solid" href="/signin">
          Log in
        </Link>
      </div>
    </header>
  );
}
