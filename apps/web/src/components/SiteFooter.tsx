const LINKS = [
  { label: "Library", href: "#library" },
  { label: "Consent", href: "#consent" },
  { label: "Contact", href: "#" },
] as const;

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="footer-top">
        <div className="footer-brand">
          <span className="wordmark">Statueto</span>
          <p className="footer-tagline">Licensed faces for AI-generated ads. Consent first.</p>
        </div>
        <nav className="footer-nav" aria-label="Footer">
          {LINKS.map((link) => (
            <a key={link.label} href={link.href}>
              {link.label}
            </a>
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
