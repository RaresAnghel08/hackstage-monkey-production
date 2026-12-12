import type { Metadata } from "next";
import { Marketplace } from "@/components/Marketplace";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata: Metadata = {
  title: "Marketplace | Statueto",
  description: "Browse faces for generated ads and UGC. This preview catalog is fictional and AI-generated.",
};

export default function MarketplacePage() {
  return (
    <div className="frame">
      <SiteHeader />
      <main className="marketplace">
        <Marketplace />
      </main>
      <SiteFooter />
    </div>
  );
}
