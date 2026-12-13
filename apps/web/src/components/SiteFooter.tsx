import Link from "next/link";
import { Logo } from "./Logo";

const LINKS = [
  { label: "Marketplace", href: "/marketplace" },
  { label: "Library", href: "/#library" },
  { label: "Consent", href: "/#consent" },
  { label: "Contact", href: "#" },
] as const;

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="footer-top">
        <div className="footer-brand">
          <span className="wordmark">
            <Logo />
            Statueto
          </span>
          <p className="footer-tagline">Licensed faces for AI-generated ads. Consent first.</p>
        </div>
        <nav className="footer-nav" aria-label="Footer">
          {LINKS.map((link) => (
            <Link key={link.label} href={link.href}>
              {link.label}
            </Link>
          ))}
        </nav>
      </div>
      <div className="footer-bottom">
        <span>© 2026 Statueto</span>
        <span>
          Portraits are AI-generated and fictional. Synthetic Faces Dataset by HelixCipher,{" "}
          <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.
        </span>
      </div>
    </footer>
  );
}
