import { FaceCarousel } from "@/components/FaceCarousel";
import { Hero } from "@/components/Hero";
import { Consent } from "@/components/Sections";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

export default function Home() {
  return (
    <div className="frame">
      <SiteHeader />
      <main>
        <Hero />
        <FaceCarousel />
        <Consent />
      </main>
      <SiteFooter />
    </div>
  );
}
