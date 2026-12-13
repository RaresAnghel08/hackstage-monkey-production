import { CardArt, type ArtVariant, type PaletteName } from "./CardArt";

interface PromiseCard {
  readonly title: string;
  readonly body: string;
  readonly badge: string;
  readonly palette: PaletteName;
  readonly variant: ArtVariant;
  /** Shown in the card's drop-down on hover or keyboard focus. */
  readonly details: readonly string[];
}

const PROMISES = [
  {
    title: "Opt-in only",
    badge: "Consent",
    palette: "blushApricot",
    variant: "ribbons",
    body: "Faces come from the people themselves, captured and verified. Nothing is scraped and nothing is listed without a yes.",
    details: [
      "Every creator is a verified adult who captured their own face.",
      "Consent is recorded with its date, scope and version.",
      "Raw captures and ID checks stay private. Brands only see approved references.",
    ],
  },
  {
    title: "Licensed per use",
    badge: "License",
    palette: "mistLavender",
    variant: "weave",
    body: "Each license names the brand, campaign, placements, territory and term. A changed file needs a new approval.",
    details: [
      "The creator sets the fee, placements, territory and term.",
      "Each approved file gets a signed manifest and a public QR verification page.",
      "Generated output is always labeled as AI-made (EU AI Act, art. 50).",
    ],
  },
  {
    title: "Withdraw any time",
    badge: "Control",
    palette: "sageButter",
    variant: "waves",
    body: "Creators can pause or withdraw a face. The listing disappears and new requests stop.",
    details: [
      "Pause or withdraw from the creator dashboard at any moment.",
      "Withdrawal blocks every new generation straight away.",
      "Files already approved keep only the term agreed in their license.",
    ],
  },
] as const satisfies readonly PromiseCard[];

export function Consent() {
  return (
    <section className="block" id="consent" aria-labelledby="consent-title">
      <h2 id="consent-title" className="block-title">
        The face stays theirs. You license the use.
      </h2>
      <ul className="grid grid-3 promise-grid">
        {PROMISES.map((promise, index) => (
          <li className="card promise-card" key={promise.title} tabIndex={0}>
            <CardArt uid={`promise-${index}`} palette={promise.palette} variant={promise.variant} badge={promise.badge} />
            <div className="card-body">
              <h3>{promise.title}</h3>
              <p>{promise.body}</p>
              <div className="promise-more">
                <p className="promise-more-label" aria-hidden="true">
                  Good to know
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </p>
                <div className="promise-more-panel">
                  <ul>
                    {promise.details.map((d) => (
                      <li key={d}>{d}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
