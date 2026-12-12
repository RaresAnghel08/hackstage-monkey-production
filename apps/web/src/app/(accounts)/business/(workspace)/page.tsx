import type { Metadata } from "next";
import Link from "next/link";
import { ALERTS, COMPANY, CREATORS, LICENSES } from "@/content/accounts";
import { licenseState, matchesFilter, type LicenseFilter } from "@/lib/accounts/license";
import { EmptyState, FacePortrait, LicenseChip } from "../../../_ui/components";
import { Icon } from "../../../_ui/icon";
import { AlertList } from "./alerts";

export const metadata: Metadata = { title: "Library | Statueto" };

const FILTERS: readonly { id: LicenseFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "active", label: "Active" },
  { id: "expiring", label: "Ending soon" },
  { id: "ended", label: "Ended" },
];

export default async function LibraryPage({ searchParams }: { searchParams: Promise<{ filter?: string }> }) {
  const { filter: raw } = await searchParams;
  const filter: LicenseFilter = FILTERS.some((f) => f.id === raw) ? (raw as LicenseFilter) : "all";
  const now = new Date();

  const rows = LICENSES.flatMap((license) => {
    const creator = CREATORS.find((c) => c.id === license.creatorId);
    return creator ? [{ license, creator, state: licenseState(license, now) }] : [];
  });
  const shown = rows.filter((r) => matchesFilter(r.state, filter));

  return (
    <main className="ui-page">
      <div className="ui-page-head">
        <div className="ui-stack ui-gap-8">
          <h1 className="ui-display-l">Library</h1>
          <p className="ui-muted">The faces you are allowed to use, and where.</p>
        </div>
        <Link href="/business/discover" className="ui-btn ui-btn-primary">
          <Icon name="search" size={18} /> Find a face
        </Link>
      </div>

      <div className="ui-split">
        <div className="ui-main ui-stack ui-gap-24">
          <nav className="ui-tabs ui-tabs-sm" aria-label="Filter licenses" style={{ alignSelf: "flex-start" }}>
            {FILTERS.map((f) => (
              <Link key={f.id} href={f.id === "all" ? "/business" : `/business?filter=${f.id}`} className="ui-tab" aria-current={filter === f.id ? "page" : undefined}>
                {f.label}
                {f.id === "all" && <span className="ui-num"> · {rows.length}</span>}
              </Link>
            ))}
          </nav>

          {shown.length === 0 ? (
            <EmptyState icon="license" title="Nothing here" body="No license matches this filter." action={<Link href="/business" className="ui-btn ui-btn-secondary">Show all</Link>} />
          ) : (
            <ul className="ui-grid-3" style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {shown.map(({ license, creator, state }) => {
                const ended = state.status === "withdrawn" || state.status === "expired";
                return (
                  <li key={license.id}>
                    <Link href={`/business/faces/${creator.id}`} className="ui-face-tile" data-inactive={ended}>
                      <FacePortrait face={creator.portrait} sizes="(max-width: 720px) 100vw, 280px" />
                      <span className="ui-stack ui-gap-4">
                        <span style={{ fontWeight: 500 }}>{creator.name}</span>
                        <span className="ui-small ui-muted">
                          {license.channels.join(", ")} · {license.territories.join(", ")}
                        </span>
                      </span>
                      <span className="ui-row ui-between">
                        <LicenseChip state={state} />
                        <span className="ui-caption ui-muted ui-num">
                          {license.materialsUsed} of {license.materialsAllowed} materials
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <aside className="ui-aside ui-card" aria-label="Alerts">
          <AlertList alerts={ALERTS} companyName={COMPANY.name} now={now} />
        </aside>
      </div>
    </main>
  );
}
