import { scanVault } from "./vault";
import { redirect } from "next/navigation";
import { flags } from "@/lib/flags";
import { loadCreator } from "@/server/accounts/service";
import { requireAccount } from "@/server/accounts/session";
import { Bar } from "../../ui";
import { ModelStudio } from "./studio";

/** Private path from photos to a model asset. Needs only the adult confirmation and consent (I-8, ADR-0010). */
export default async function CreatorModel() {
  const { user, db } = await requireAccount("creator", "/creator/model");
  const { state, profile } = await loadCreator(db, user.id, user.emailVerified);
  if (!state.milestones.capture) redirect(`/creator/onboarding?step=consent&next=${encodeURIComponent("/creator/model")}`);

  return (
    <>
      <Bar signedIn area="/creator" />
      <main className="acct-main acct-model creator">
        <ModelStudio
          vault={scanVault(user.id)}
          modelReady={profile.modelStatus === "ready"}
          readyAt={profile.modelReadyAt ? profile.modelReadyAt.toISOString().slice(0, 10) : null}
          fictionalOnly={flags.fictionalOnly}
        />
      </main>
    </>
  );
}
