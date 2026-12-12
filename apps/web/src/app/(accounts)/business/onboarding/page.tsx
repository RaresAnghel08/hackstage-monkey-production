import type { Metadata } from "next";
import { BusinessOnboarding } from "./business-onboarding";

export const metadata: Metadata = { title: "Business sign-up | Statueto" };

export default function BusinessOnboardingPage() {
  return <BusinessOnboarding />;
}
