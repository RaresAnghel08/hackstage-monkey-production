import type { Metadata } from "next";
import { getFlags } from "@/lib/flags";
import { CreatorOnboarding } from "./creator-onboarding";

export const metadata: Metadata = { title: "Creator sign-up | Statueto" };

export default function CreatorOnboardingPage() {
  const { simulatedVerification } = getFlags();
  return <CreatorOnboarding simulatedVerification={simulatedVerification} />;
}
