import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ALWAYS_EXCLUDED, OPTIONAL_EXCLUSIONS } from "@/lib/accounts/creator-profile";
import { MATERIALS, findCreator, formatDate, formatEuro, licenseFor } from "@/content/accounts";
import { canStartNewMaterial, licenseState } from "@/lib/accounts/license";
import { getFlags } from "@/lib/flags";
import { FacePortrait, LicenseChip, MaterialChip, SimulatedChip, StatusChip } from "../../../../../_ui/components";
import { Icon } from "../../../../../_ui/icon";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  return { title: `${findCreator(id)?.name ?? "Face"} | Statueto` };
}

function exclusionLabel(id: string) {
  return OPTIONAL_EXCLUSIONS.find((x) => x.id === id)?.label.toLowerCase() ?? id;
}

export default async function FacePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const creator = findCreator(id);
  if (!creator) notFound();

  const { simulatedVerification } = getFlags();
  const license = licenseFor(creator.id);
  const state = license ? licenseState(license, new Date()) : undefined;
  const materials = license ? MATERIALS.filter((m) => m.licenseId === license.id) : [];
  const canCreate = license && state ? canStartNewMaterial(state, license.materialsUsed, license.materialsAllowed) : false;
  const never = [...ALWAYS_EXCLUDED.map((x) => x.label.toLowerCase()), ...creator.excludedCategories.map(exclusionLabel)];

  return (
    <main className="ui-page">
      <Link href="/business" className="ui-btn ui-btn-ghost" style={{ alignSelf: "flex-start", paddingLeft: 8 }}>
        <Icon name="chevronLeft" size={18} /> Library
      </Link>

      <div className="ui-split" style={{ gap: 64 }}>
        <div style={{ width: "min(360px, 100%)", flexShrink: 0 }}>
          <FacePortrait face={creator.portrait} sizes="360px" priority />
        </div>

        <div className="ui-main ui-stack ui-gap-32">
          <div className="ui-stack ui-gap-12">
            <h1 className="ui-display-l">{creator.name}</h1>
            <p className="ui-muted">
              Creator · {creator.niches.join(", ")} · {creator.city}
            </p>
            <div className="ui-row ui-wrap ui-gap-8">
              {state && <LicenseChip state={state} />}
              {creator.verified && (
                <StatusChip tone="sage" icon="verified">
                  Identity verified
                </StatusChip>
              )}
              {simulatedVerification && <SimulatedChip />}
            </div>
          </div>

          {license && state ? (
            <section className="ui-stack ui-gap-8" aria-labelledby="scope-title">
              <span className="ui-label" id="scope-title">What you may do</span>
              <dl className="ui-dl">
                <div>
                  <dt>Where</dt>
                  <dd>{license.channels.join(", ")}</dd>
                </div>
                <div>
                  <dt>Countries</dt>
                  <dd>{license.territories.join(", ")}</dd>
                </div>
                <div>
                  <dt>Period</dt>
                  <dd className="ui-num">
                    {formatDate(license.startsAt)} to {formatDate(license.endsAt)}
                  </dd>
                </div>
                <div>
                  <dt>Materials</dt>
                  <dd className="ui-row ui-gap-12">
                    <span className="ui-meter" aria-hidden="true">
                      <span style={{ width: `${Math.round((license.materialsUsed / license.materialsAllowed) * 100)}%` }} />
                    </span>
                    <span className="ui-num">
                      {license.materialsUsed} of {license.materialsAllowed}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt>Never in ads for</dt>
                  <dd>{never.join(", ")}</dd>
                </div>
              </dl>
            </section>
          ) : (
            <p className="ui-muted">You have no license for this face yet. From {formatEuro(creator.priceMinor)} per image.</p>
          )}

          {state?.status === "withdrawn" ? (
            <div className="ui-row ui-gap-12" style={{ alignItems: "flex-start" }}>
              <span style={{ color: "var(--status-danger)" }}>
                <Icon name="denied" />
              </span>
              <span className="ui-stack ui-gap-4">
                <span>{creator.name} withdrew this license. New material is blocked.</span>
                <span className="ui-small ui-muted">What you already published keeps its certificate. Find another face in Discover.</span>
              </span>
            </div>
          ) : (
            <div className="ui-row ui-wrap ui-gap-12">
              {canCreate ? (
                <button type="button" className="ui-btn ui-btn-primary">
                  Create material
                </button>
              ) : (
                <button type="button" className="ui-btn ui-btn-primary" disabled>
                  Create material
                </button>
              )}
              <button type="button" className="ui-btn ui-btn-secondary">
                {state?.status === "expiring" ? "Renew license" : license ? "Extend license" : "Request license"}
              </button>
              {creator.approvesEachMaterial && <span className="ui-small ui-muted">{creator.name.split(" ")[0]} approves every material.</span>}
            </div>
          )}
        </div>
      </div>

      {materials.length > 0 && license && (
        <section className="ui-stack ui-gap-16" aria-labelledby="materials-title">
          <div className="ui-row ui-between">
            <h2 className="ui-body-l" id="materials-title" style={{ margin: 0, fontWeight: 400 }}>
              Materials with {creator.name}
            </h2>
            <span className="ui-mono ui-muted">{license.id}</span>
          </div>
          <ul className="ui-grid-4" style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {materials.map((m) => (
              <li key={m.id} className="ui-card ui-stack ui-gap-8" style={{ padding: 16 }}>
                <span className="ui-small">{m.title}</span>
                <span className="ui-caption ui-muted ui-num">{formatDate(m.createdAt)}</span>
                <span className="ui-row ui-between">
                  <MaterialChip state={m.state} />
                  {m.certificateId && (
                    <Link href="/business/compliance" className="ui-icon-btn" aria-label={`Certificate for ${m.title}`} title="Certificate">
                      <Icon name="qr" size={18} />
                    </Link>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
