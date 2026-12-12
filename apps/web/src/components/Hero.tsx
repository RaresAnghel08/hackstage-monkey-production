import Link from "next/link";

export function Hero() {
  return (
    <section className="hero" id="top">
      <h1 className="hero-title">
        Models for any
        <br />
        content materials.
      </h1>
      <p className="hero-lede">
        Use real human faces as models for your generated ads and UGC. Every face in Statueto
        belongs to a person who opted in, set the terms and approves the final file before it
        ships.
      </p>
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
