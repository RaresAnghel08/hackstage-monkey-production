import { describe, expect, it } from "vitest";
import { MAX_SOCIAL_LINKS, parseSocialLink, parseSocialLinks } from "./socials";

describe("parseSocialLink", () => {
  it.each([
    ["https://www.instagram.com/fictional.fay/", "instagram", "fictional.fay"],
    ["instagram.com/fictional.fay", "instagram", "fictional.fay"],
    ["https://www.tiktok.com/@fictional.fay", "tiktok", "fictional.fay"],
    ["https://www.youtube.com/@FayMakes", "youtube", "FayMakes"],
    ["https://youtu.be/abc123", "youtube", null],
    ["https://twitter.com/fay_f", "x", "fay_f"],
    ["https://x.com/fay_f/status/1", "x", "fay_f"],
    ["https://m.facebook.com/fay.fictional", "facebook", "fay.fictional"],
    ["https://www.linkedin.com/in/fay-fictional", "linkedin", "fay-fictional"],
    ["https://www.threads.net/@fay", "threads", "fay"],
    ["https://ro.pinterest.com/fay/", "pinterest", "fay"],
    ["https://www.pinterest.co.uk/fay/", "pinterest", "fay"],
    ["https://www.twitch.tv/fay", "twitch", "fay"],
    ["https://t.me/fay", "telegram", "fay"],
    ["https://fay-portfolio.example", "website", null],
  ])("detects %s", (input, platform, handle) => {
    expect(parseSocialLink(input)).toMatchObject({ platform, handle });
  });

  it("normalizes to https without the hash, trailing slash or mobile host", () => {
    expect(parseSocialLink("http://m.facebook.com/fay/#about")?.url).toBe("https://facebook.com/fay");
    expect(parseSocialLink("instagram.com/fay/")?.url).toBe("https://instagram.com/fay");
  });

  it("does not take a post path for a handle", () => {
    expect(parseSocialLink("https://www.instagram.com/p/Cx12/")?.handle).toBeNull();
    expect(parseSocialLink("https://www.instagram.com/reel/Cx12/")?.handle).toBeNull();
  });

  it("does not match a look-alike host", () => {
    expect(parseSocialLink("https://notinstagram.com/fay")?.platform).toBe("website");
    expect(parseSocialLink("https://instagram.com.evil.example/fay")?.platform).toBe("website");
  });

  it.each(["", "fay", "@fay", "javascript:alert(1)", "ftp://x.com/fay", "https://user:pw@x.com/fay", "two words.com", "https://localhost/fay"])(
    "rejects %j",
    (input) => expect(parseSocialLink(input)).toBeNull(),
  );
});

describe("parseSocialLinks", () => {
  it("skips blanks and duplicates", () => {
    const r = parseSocialLinks(["instagram.com/fay", "", "https://www.instagram.com/fay/", "tiktok.com/@fay"]);
    expect(r).toMatchObject({ ok: true });
    if (r.ok) expect(r.links.map((l) => l.platform)).toEqual(["instagram", "tiktok"]);
  });

  it("names the link that is not one", () => {
    expect(parseSocialLinks(["instagram.com/fay", "fay"])).toEqual({ ok: false, error: expect.stringContaining("“fay”") });
  });

  it("caps the list", () => {
    const many = Array.from({ length: MAX_SOCIAL_LINKS + 1 }, (_, i) => `https://site${i}.example`);
    expect(parseSocialLinks(many)).toMatchObject({ ok: false });
  });
});
