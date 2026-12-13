import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  checkScript,
  copy,
  cropFilter,
  defaultScript,
  generatorAspect,
  plan,
  platform,
  platformsFor,
  PLATFORMS,
  SPOKEN_DISCLOSURE,
  type CampaignBrief,
} from "../src/social.js";

const BRIEF: CampaignBrief = {
  title: "Autumn Layers",
  advertiser: "Northwind Apparel",
  product: "Clothing",
  scene: "Soft daylight studio",
  website: "https://www.northwind.example/autumn",
};

describe("platforms", () => {
  it("filters by the agreed format", () => {
    assert.ok(platformsFor("image", "Paid social").every((p) => p.kind === "image"));
    assert.ok(platformsFor("video", "Paid social").every((p) => p.kind === "video"));
    assert.equal(
      platformsFor("both", "Organic social").length + platformsFor("both", "Brand website").length,
      PLATFORMS.length,
    );
  });

  it("offers only placements the agreed channel covers", () => {
    assert.ok(platformsFor("both", "Organic social").every((p) => p.reach === "social"));
    assert.deepEqual(
      platformsFor("both", "Brand website").map((p) => p.id),
      ["website_banner", "website_video"],
    );
    assert.deepEqual(platformsFor("both", "Billboards"), []);
  });

  it("has unique ids and a disclosure instruction each", () => {
    assert.equal(new Set(PLATFORMS.map((p) => p.id)).size, PLATFORMS.length);
    for (const p of PLATFORMS) assert.ok(p.disclosure.length > 10, p.id);
  });
});

describe("plan", () => {
  it("builds a still prompt with framing and no script for image placements", () => {
    const p = plan(BRIEF, "instagram_feed");
    assert.equal(p.script, null);
    assert.match(p.prompt, /portrait framing/);
    assert.match(p.prompt, /no text, logos, claims or endorsements/);
  });

  it("gives video placements a script that passes its own guard", () => {
    const p = plan(BRIEF, "tiktok");
    assert.ok(p.script);
    assert.deepEqual(checkScript(p.script!, p.platform), []);
    assert.ok(p.script!.startsWith(SPOKEN_DISCLOSURE));
    assert.match(p.script!, /northwind\.example/);
  });

  it("rejects an unknown platform", () => {
    assert.throws(() => plan(BRIEF, "myspace"));
  });
});

describe("copy", () => {
  it("fits every platform's caption limit and always discloses AI", () => {
    const long = { ...BRIEF, title: "A".repeat(200) };
    for (const p of PLATFORMS) {
      const c = copy(long, p);
      assert.ok(c.caption.length <= p.captionMax, `${p.id}: ${c.caption.length}`);
      assert.ok(c.hashtags.length <= p.hashtagsMax, p.id);
      assert.equal(c.hashtags.includes("#AIgenerated"), p.hashtagsMax > 0, p.id);
      assert.match(c.caption, /AI-generated/);
    }
  });

  it("makes tidy hashtags and strips markup from user text", () => {
    const c = copy({ ...BRIEF, advertiser: "Café <b>Nord</b>" }, platform("instagram_feed")!);
    assert.ok(c.hashtags.every((t) => /^#[\p{L}\p{N}]+$/u.test(t)), c.hashtags.join(" "));
    assert.doesNotMatch(c.caption, /[<>]/);
  });
});

describe("checkScript", () => {
  const ok = defaultScript(BRIEF);
  it("accepts the default script", () => assert.deepEqual(checkScript(ok), []));
  it("requires the spoken disclosure first", () =>
    assert.equal(checkScript("Meet Autumn Layers.").length, 1));
  it("refuses testimonials", () =>
    assert.ok(checkScript(`${SPOKEN_DISCLOSURE} I wear this every day.`).some((r) => /third person/.test(r))));
  it("refuses claims and recommendations", () =>
    assert.ok(checkScript(`${SPOKEN_DISCLOSURE} The best jacket, clinically proven.`).some((r) => /claims/.test(r))));
  it("refuses links and very long scripts", () => {
    assert.ok(checkScript(`${SPOKEN_DISCLOSURE} Visit https://x.example now.`).some((r) => /domain/.test(r)));
    assert.ok(checkScript(`${SPOKEN_DISCLOSURE} ${"word ".repeat(80)}`).some((r) => /words/.test(r)));
  });
  it("refuses scripts for image placements", () =>
    assert.ok(checkScript(ok, platform("linkedin")).length > 0));
  it("refuses #1 claims and over-long text", () => {
    assert.ok(checkScript(`${SPOKEN_DISCLOSURE} The #1 jacket.`).some((r) => /claims/.test(r)));
    assert.match(checkScript(SPOKEN_DISCLOSURE + " " + "x".repeat(600))[0]!, /characters/);
  });
  it("does not trip on the agreed brand, title or domain", () => {
    const brief = { ...BRIEF, advertiser: "Best Love Co", title: "Our Results", website: "https://my-shop.example" };
    const script = defaultScript(brief);
    assert.deepEqual(checkScript(script, platform("tiktok"), brief), []);
    assert.ok(checkScript(script).length > 0, "without the brief the names would trip the guard");
  });
});

describe("ratios", () => {
  it("maps 4:5 to what each provider accepts", () => {
    assert.equal(generatorAspect("4:5", "higgsfield"), "3:4");
    assert.equal(generatorAspect("4:5", "heygen"), "4:5");
    assert.equal(generatorAspect("9:16", "higgsfield"), "9:16");
  });
  it("builds a centre crop", () => assert.equal(cropFilter("9:16"), "crop='min(iw,ih*9/16)':'min(ih,iw*16/9)'"));
});
