import Link from "next/link";

export function Hero() {
  return (
    <section className="hero" id="top">
      <h1 className="hero-title">
        Models for any
        <br />
        content materials.
      </h1>
      <div className="hero-lede">
        <p className="hero-eyebrow">Consent-first likeness licensing</p>
        <p className="hero-statement">
          Statueto connects brands with <em>real people who license their own faces</em> for
          AI-generated ads. Creators set the terms and approve every final file. Brands receive a
          verifiable license behind every frame.
        </p>
        <ul className="hero-points" aria-label="What every face includes">
          <li>Verified opt-in</li>
          <li>Scoped license</li>
          <li>QR proof on every ad</li>
        </ul>
      </div>
      <div className="hero-actions">
        <Link className="btn btn-solid btn-lg" href="/become-a-model">
          Become a model
        </Link>
        <Link className="btn btn-outline btn-lg" href="/marketplace">
          Explore marketplace
        </Link>
      </div>
    </section>
  );
}
