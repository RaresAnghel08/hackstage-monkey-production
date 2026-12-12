import { CardArt, type ArtVariant, type PaletteName } from "./CardArt";

interface PromiseCard {
  readonly title: string;
  readonly body: string;
  readonly badge: string;
  readonly palette: PaletteName;
  readonly variant: ArtVariant;
}

const PROMISES = [
  {
    title: "Opt-in only",
    badge: "Consent",
    palette: "blushApricot",
    variant: "ribbons",
    body: "Faces come from the people themselves, captured and verified. Nothing is scraped and nothing is listed without a yes.",
  },
  {
    title: "Licensed per use",
    badge: "License",
    palette: "mistLavender",
    variant: "weave",
    body: "Each license names the brand, campaign, placements, territory and term. A changed file needs a new approval.",
  },
  {
    title: "Withdraw any time",
    badge: "Control",
    palette: "sageButter",
    variant: "waves",
    body: "Creators can pause or withdraw a face. The listing disappears and new requests stop.",
  },
] as const satisfies readonly PromiseCard[];

export function Consent() {
  return (
    <section className="block" id="consent" aria-labelledby="consent-title">
      <h2 id="consent-title" className="block-title">
        The face stays theirs. You license the use.
      </h2>
      <ul className="grid grid-3">
        {PROMISES.map((promise, index) => (
          <li className="card" key={promise.title}>
            <CardArt uid={`promise-${index}`} palette={promise.palette} variant={promise.variant} badge={promise.badge} />
            <div className="card-body">
              <h3>{promise.title}</h3>
              <p>{promise.body}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
