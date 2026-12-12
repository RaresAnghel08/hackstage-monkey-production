import type { Metadata } from "next";
import { getFlags } from "@/lib/flags";
import { CreatorHome } from "./creator-home";

export const metadata: Metadata = { title: "Creator | Statueto" };

export default function CreatorPage() {
  const { simulatedVerification, simulatedPayment } = getFlags();
  return <CreatorHome simulatedVerification={simulatedVerification} simulatedPayment={simulatedPayment} />;
}
