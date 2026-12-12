import type { Metadata } from "next";
import Link from "next/link";
import { COMPANY, CREATORS, formatEuro } from "@/content/accounts";
import { searchFaces } from "@/lib/accounts/search";
import { EmptyState, FacePortrait, StatusChip } from "../../../../_ui/components";
import { Icon } from "../../../../_ui/icon";

export const metadata: Metadata = { title: "Discover | Statueto" };

const EXAMPLES = ["woman 25-30 sport", "curly hair smile", "man music"];

export default async function DiscoverPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  const query = q.slice(0, 200);
  const hits = searchFaces(CREATORS, { query, brandCategory: COMPANY.category });

  return (
    <main className="ui-page">
      <div className="ui-stack ui-gap-24" style={{ maxWidth: 820 }}>
        <h1 className="ui-display-xl">Describe the person you need</h1>
        <form action="/business/discover" role="search" className="ui-search">
          <Icon name="search" />
          <input name="q" defaultValue={query} placeholder="For example: woman, 25-30, sport, natural smile" aria-label="Describe the face you need" />
          <button type="submit" className="ui-btn ui-btn-primary">
            Search
          </button>
        </form>
        <div className="ui-row ui-wrap ui-gap-8">
          {EXAMPLES.map((e) => (
            <Link key={e} href={`/business/discover?q=${encodeURIComponent(e)}`} className="ui-pill" style={{ textDecoration: "none" }}>
              {e}
            </Link>
          ))}
        </div>
        <div className="ui-row ui-gap-8 ui-small ui-muted">
          <Icon name="verified" size={16} />
          Only verified creators who accept {COMPANY.industry.toLowerCase()} ads are shown.
        </div>
      </div>

      {hits.length === 0 ? (
        <EmptyState
          icon="search"
          title="No face matches yet"
          body="Try fewer words or a wider age range. We use searches like this to decide who to invite next."
          action={<Link href="/business/discover" className="ui-btn ui-btn-secondary">Clear search</Link>}
        />
      ) : (
        <section className="ui-panel ui-stack ui-gap-24" aria-labelledby="results-title">
          <div className="ui-row ui-between ui-wrap ui-gap-8">
            <h2 id="results-title" className="ui-body-l" style={{ margin: 0, fontWeight: 400 }}>
              {hits.length} {hits.length === 1 ? "creator fits" : "creators fit"}
            </h2>
            <span className="ui-small ui-strong-muted">Best match first</span>
          </div>
          <ul className="ui-grid-4" style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {hits.map(({ face, matched }) => (
              <li key={face.id} className="ui-stack" style={{ background: "var(--surface)", borderRadius: "var(--radius-card)", overflow: "hidden" }}>
                <FacePortrait face={face.portrait} sizes="(max-width: 720px) 100vw, 300px">
                  <button type="button" className="ui-icon-btn ui-face-action" aria-label={`Save ${face.name} to shortlist`} title="Save to shortlist">
                    <Icon name="bookmark" size={18} />
                  </button>
                </FacePortrait>
                <div className="ui-stack ui-gap-12" style={{ padding: "16px 20px 20px" }}>
                  <div className="ui-stack ui-gap-4">
                    <span style={{ fontWeight: 500 }}>{face.name}</span>
                    <span className="ui-small ui-muted">
                      {face.age} · {face.niches.slice(0, 2).join(", ")} · {face.city}
                    </span>
                  </div>
                  {matched.length > 0 && <span className="ui-caption ui-muted">Matches: {matched.join(", ")}</span>}
                  <div className="ui-row ui-between">
                    <StatusChip tone="sage" icon="verified">
                      Verified
                    </StatusChip>
                    <span className="ui-small ui-num">from {formatEuro(face.priceMinor)}</span>
                  </div>
                  <Link href={`/business/faces/${face.id}`} className="ui-btn ui-btn-secondary">
                    Request license
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
