const LINKS = [
  { label: "Library", href: "#library" },
  { label: "Consent", href: "#consent" },
] as const;

export function SiteHeader() {
  return (
    <header className="site-header">
      <a className="wordmark" href="#top" aria-label="Statueto home">
        Statueto
      </a>
      <nav className="site-nav" aria-label="Primary">
        {LINKS.map((link) => (
          <a key={link.href} href={link.href}>
            {link.label}
          </a>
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
