import type { Metadata } from "next";
import { FaceCapture } from "@/components/capture/FaceCapture";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { redirect } from "next/navigation";
import { loadCreator } from "@/server/accounts/service";
import { requireAccount } from "@/server/accounts/session";

export const metadata: Metadata = {
  title: "Become a model | Statueto",
  description: "Scan your face in three guided photos: front, left side and right side.",
};

/**
 * Creator accounts only: signed-out visitors go to sign in, brand accounts to their workspace.
 * Capture needs the adult confirmation and likeness consent first (I-8, ADR-0010); nothing else is required.
 */
export default async function BecomeAModelPage() {
  const { user, db } = await requireAccount("creator", "/become-a-model");
  const { state } = await loadCreator(db, user.id, user.emailVerified);
  if (!state.milestones.capture) {
    const missing = state.steps.find((s) => (s.id === "about" || s.id === "consent") && s.status !== "done");
    redirect(`/creator/onboarding?step=${missing?.id ?? "about"}&next=${encodeURIComponent("/become-a-model")}`);
  }
  return (
    <div className="frame">
      <SiteHeader />
      <main className="become">
        <FaceCapture />
      </main>
      <SiteFooter />
    </div>
  );
}
