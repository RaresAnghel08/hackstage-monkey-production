import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

// Fictional people only (architecture.md rule 5). Unique emails so reruns never collide.
const unique = (p: string) => `${p}-${Date.now()}-${Math.floor(Math.random() * 1e4)}@example.test`;
const PASSWORD = "correct-horse-battery";
// Labeled fictional synthetic portraits from the landing page (ADR-0006), never a real person.
const FACES = path.join(__dirname, "fixtures");
const MAILPIT = "http://127.0.0.1:54324/api/v1";
// Follows supabase/config.jsonc: the first "enable_confirmations" is the email provider's.
const EMAIL_CONFIRMATIONS = /"enable_confirmations":\s*true/.test(
  /"email":\s*\{[\s\S]*?"enable_confirmations":\s*(true|false)/.exec(
    readFileSync(path.join(__dirname, "../../../supabase/config.jsonc"), "utf8"),
  )?.[0] ?? "",
);

async function signUp(page: Page, type: "creator" | "brand", email: string) {
  await page.goto("/start");
  await page.getByRole("link", { name: type === "creator" ? /I am a creator/ : /I work for a brand/ }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  if (EMAIL_CONFIRMATIONS) {
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  } else {
    // No confirmation step: sign-up returns a session and lands in the account area.
    await expect(page).toHaveURL(/\/(account|creator|business)/);
  }
}

/** Reads the confirmation mail from the local Supabase mail catcher (Mailpit) and follows its link. */
async function confirmEmail(page: Page, email: string) {
  if (!EMAIL_CONFIRMATIONS) {
    await page.goto("/account"); // where the confirmation link would have led
    return;
  }
  let link = "";
  await expect(async () => {
    const found = (await (await page.request.get(`${MAILPIT}/search?query=${encodeURIComponent(`to:${email}`)}`)).json()) as { messages: { ID: string }[] };
    expect(found.messages.length).toBeGreaterThan(0);
    const msg = (await (await page.request.get(`${MAILPIT}/message/${found.messages[0]!.ID}`)).json()) as { HTML: string };
    link = /href="([^"]*auth\/confirm[^"]*)"/.exec(msg.HTML)?.[1]?.replaceAll("&amp;", "&") ?? "";
    expect(link).not.toBe("");
  }).toPass({ timeout: 15_000 });
  await page.goto(link);
}

test("creator reaches a model asset with one quick step, then finishes publish steps later", async ({ page }) => {
  test.setTimeout(90000);
  const email = unique("creator");
  await signUp(page, "creator", email);
  await confirmEmail(page, email);

  // Home leads with the model CTAs; only one step stands before them.
  await expect(page).toHaveURL(/\/creator$/);
  await expect(page.getByRole("heading", { name: "Welcome to Statueto" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Create your model asset" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Scan with camera" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Before you publish" }).getByText("Identity verification")).toBeVisible();

  // Upload goes through the one 30-second step, then back to the model page.
  await page.getByRole("link", { name: "Upload 3 photos" }).click();
  await expect(page).toHaveURL(/\/creator\/onboarding\?step=consent&next=%2Fcreator%2Fmodel$/);
  await expect(page.getByRole("heading", { name: "Confirm it's you" })).toBeVisible();
  await page.getByLabel(/face I will submit is my own/).check();
  await page.getByLabel(/permission to submit it/).check();
  await page.getByRole("button", { name: "Confirm and continue" }).click();
  await expect(page.getByText("You must be 18 or older")).toBeVisible();
  await page.getByLabel("I am 18 or older.").check();
  await page.getByRole("button", { name: "Confirm and continue" }).click();
  await expect(page).toHaveURL(/\/creator\/model$/);

  // Three projections of the same fictional face-08 mesh.
  const generate = page.getByRole("button", { name: "Generate my model" });
  await expect(generate).toBeDisabled();
  for (const [angle, file] of [["front", "scan-front.png"], ["left side", "scan-left.png"], ["right side", "scan-right.png"]] as const) {
    await page.getByLabel(`Upload ${angle} photo`).setInputFiles(path.join(FACES, file));
    await expect(page.getByRole("img", { name: new RegExp(angle + " photo", "i") })).toBeVisible();
  }
  await expect(page.getByRole("img", { name: "Right side photo" })).toBeVisible();
  await page.getByLabel(/same fictional character/).check();
  await page.getByLabel("Upload left side photo").setInputFiles(path.join(FACES, "scan-front.png"));
  await expect(page.getByLabel(/same fictional character/)).not.toBeChecked();
  await page.getByLabel(/same fictional character/).check();
  await generate.click();
  await expect(page.getByText(/Retake the left photo/)).toBeVisible({ timeout: 15000 });
  const front = await page.getByAltText("Front photo").getAttribute("src");
  const right = await page.getByAltText("Right side photo").getAttribute("src");
  await page.route("**/retake.png", route => route.fulfill({ path: path.join(FACES, "scan-left.png") }));
  await page.evaluate(async () => {
    const img = new Image();
    img.src = "/retake.png";
    await img.decode();
    navigator.mediaDevices.getUserMedia = async () => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1040;
      const ctx = canvas.getContext("2d")!;
      const stream = canvas.captureStream(25);
      const timer = setInterval(() => {
        if (!stream.active) return clearInterval(timer);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      }, 40);
      return stream;
    };
  });
  const retake = page.getByRole("button", { name: "Retake left side photo" });
  await retake.click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByText(/Retake the left photo/)).toBeVisible();
  await retake.click();
  await page.getByRole("button", { name: "Take photo in 3s" }).click();
  await expect(page.getByLabel(/same fictional character/)).not.toBeChecked();
  expect(await page.getByAltText("Front photo").getAttribute("src")).toBe(front);
  expect(await page.getByAltText("Right side photo").getAttribute("src")).toBe(right);
  await page.getByLabel(/same fictional character/).check();
  await generate.click();
  await expect(page.getByText("Your model asset is ready")).toBeVisible({ timeout: 30_000 });

  await expect(generate).toHaveCount(0);
  await expect(page.getByLabel("Upload front photo")).toHaveCount(0);
  await page.getByRole("button", { name: "Redo" }).click();
  await expect(page.getByLabel(/same fictional character/)).not.toBeChecked();
  await page.getByLabel("Upload front photo").setInputFiles(path.join(FACES, "scan-front.png"));
  await page.getByRole("button", { name: "Discard new photos and return to saved model" }).click();
  await page.getByText("Face description · AI draft").click();
  await page.getByRole("button", { name: "Edit description" }).click();
  const draft = page.getByRole("textbox", { name: "Face description" });
  await expect(draft).toHaveValue(/Jaw and chin.*Hair —.*Skin —/s);
  await draft.fill("Fictional portrait with a rounded chin.");
  await page.getByRole("button", { name: "Save description" }).click();
  await expect(page.getByText("Edited AI draft", { exact: false })).toBeVisible();
  await page.reload();
  await page.getByText("Face description · AI draft").click();
  await expect(page.getByText("Fictional portrait with a rounded chin.")).toBeVisible();
  await expect(page.getByRole("img", { name: /reference/ })).toHaveCount(3);
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Save GLB" }).click();
  const bytes = await (await import("node:fs/promises")).readFile(await (await download).path());
  expect(bytes.toString("ascii", 0, 4)).toBe("glTF");
  expect(bytes.readUInt32LE(8)).toBe(bytes.length);
  await expect(page.getByLabel("Rotate face")).toBeVisible();

  // Home now shows the model; name, city and verification are still open and optional for the demo.
  await page.getByRole("link", { name: "Continue", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your model asset is ready" })).toBeVisible();
  await expect(page.getByLabel("Textured 3D face")).toBeVisible();
  await expect(page.getByLabel("Rotate face")).toBeVisible();
  await expect(page.getByLabel("Steps to your model")).toHaveCount(0);
  await expect(page.getByText("Model: ready")).toBeVisible();
  await expect(page.getByText("Publish a listing").first()).toBeVisible();

  await page.goto("/creator/onboarding?step=about");
  await page.getByLabel("Name shown to brands").fill("Fiona F.");
  await page.getByLabel("City").fill("Cluj-Napoca");
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(page.getByRole("heading", { name: "Identity verification" })).toBeVisible();
  await page.getByRole("button", { name: "Run simulated check" }).click();
  await page.waitForURL(/\/creator$/);
  await page.goto("/creator");
  await expect(page.getByRole("heading", { name: "Hello, Fiona F." })).toBeVisible();
  await expect(page.getByText("Verification: passed")).toBeVisible();
  await expect(page.getByText("Listing: none")).toBeVisible();

  // Profile: edits persist after reload.
  await page.getByRole("link", { name: "Profile" }).click();
  await expect(page.getByRole("heading", { name: "Your profile" })).toBeVisible();
  await page.getByLabel("Country").selectOption("RO");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.locator("p.saved")).toContainText("Saved");
  await page.reload();
  await expect(page.getByLabel("Country")).toHaveValue("RO");
  await expect(page.getByText(/^Version 2026-12-creator-v1$/)).toBeVisible();

  // A creator cannot open the brand area.
  await page.goto("/business");
  await expect(page).toHaveURL(/\/creator$/);

  await page.goto("/creator/model");
  await page.getByText("Local storage", { exact: true }).click();
  await page.getByRole("button", { name: "Delete local scan and photos" }).click();
  await expect(page.getByRole("link", { name: "Save GLB" })).toHaveCount(0);
  await page.reload();
  await expect(page.getByLabel("Upload front photo")).toBeEnabled();
  await expect(page.getByRole("link", { name: "Save GLB" })).toHaveCount(0);

  // Signing out ends the session.
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/signin$/);
  await page.goto("/creator");
  await expect(page).toHaveURL(/\/signin\?next=%2Fcreator$/);
});

test("brand reaches the workspace at once; commercial use stays locked until a representative is verified", async ({ page }) => {
  const email = unique("brand");
  await signUp(page, "brand", email);
  await confirmEmail(page, email);
  await expect(page).toHaveURL(/\/business$/);
  await expect(page.getByText("Browse the catalog", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Draft and export approved ads: not yet")).toBeVisible();

  await page.getByRole("link", { name: "Continue: company details" }).click();
  await page.getByLabel("Company name").fill("Fictional Co");
  await page.getByLabel("CUI").fill("18547291");
  await page.getByLabel(/End client/).fill("Fictional Client");
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(page.getByText(/CUI does not look right/)).toBeVisible();
  await page.getByLabel("CUI").fill("RO18547290");
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(page.getByRole("heading", { name: "Representative verification" })).toBeVisible();

  // Home is reachable mid-way; the reviewer step waits on the representative.
  await page.goto("/business");
  await expect(page.getByRole("heading", { name: "Fictional Co" })).toBeVisible();
  await expect(page.getByText("Request a face", { exact: true })).toBeVisible();
  await page.goto("/business/onboarding?step=reviewer");
  await expect(page.getByText(/opens after representative verification/)).toBeVisible();

  await page.goto("/business/onboarding?step=representative");
  await page.getByLabel("Representative name").fill("Fictional Rep");
  await page.getByRole("button", { name: "Run simulated check" }).click();
  await expect(page.getByRole("heading", { name: "Draft reviewer" })).toBeVisible();
  await page.getByRole("button", { name: "I will review drafts" }).click();
  await page.waitForURL("**/business");
  await expect(page.getByText("Representative: passed")).toBeVisible();
  await expect(page.getByText("Draft and export approved ads", { exact: true })).toBeVisible();

  // Profile: optional extras save and stay.
  await page.getByRole("link", { name: "Profile" }).click();
  await page.getByLabel("Website").fill("fictional.example");
  await page.getByLabel("Industry").selectOption("beauty");
  // The chip hides the native checkbox, so click the visible label as a person would.
  await page.locator("label.acct-option", { hasText: "Higgsfield" }).click();
  await expect(page.getByLabel("Higgsfield")).toBeChecked();
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.locator("p.saved")).toContainText("Saved");
  await page.reload();
  await expect(page.getByLabel("Website")).toHaveValue("https://fictional.example");
  await expect(page.getByRole("cell", { name: /reviews drafts/ })).toBeVisible();

  // A brand cannot use Become a model.
  await page.goto("/become-a-model");
  await expect(page).toHaveURL(/\/business/);
});

test("sign in is refused until the email is confirmed", async ({ page }) => {
  test.skip(!EMAIL_CONFIRMATIONS, "email confirmation is off in supabase/config.jsonc");
  const email = unique("creator");
  await signUp(page, "creator", email);

  await page.goto("/signin");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator("p.error")).toContainText("Confirm your email first");
});

test("sign-in errors do not reveal accounts", async ({ page }) => {
  await page.goto("/signin");
  await page.getByLabel("Email").fill("nobody@example.test");
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator("p.error")).toContainText("Check your details");
});

test("landing: Log in works and Become a model needs a creator account", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/signin$/);

  await page.goto("/");
  await page.getByRole("link", { name: "Become a model" }).first().click();
  await expect(page).toHaveURL(/\/signin\?next=%2Fbecome-a-model$/);

  // Sign in as a confirmed creator and land back on the page.
  const email = unique("creator");
  await signUp(page, "creator", email);
  await confirmEmail(page, email);
  await page.goto("/creator");
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.goto("/signin?next=/become-a-model");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  // A new creator first confirms 18+ and likeness consent in one step (ADR-0010), then capture opens.
  await expect(page).toHaveURL(/\/creator\/onboarding\?step=consent&next=%2Fbecome-a-model$/);
});

test("camera hands three accepted views to the studio", async ({ page }) => {
  test.setTimeout(60000);
  const email = unique("camera");
  await signUp(page, "creator", email);
  await confirmEmail(page, email);
  await page.goto("/become-a-model");
  await page.getByLabel(/face I will submit is my own/).check();
  await page.getByLabel(/permission to submit it/).check();
  await page.getByLabel("I am 18 or older.").check();
  await page.getByRole("button", { name: "Confirm and continue" }).click();
  await page.waitForURL(/become-a-model$/);
  for (const angle of ["front","left","right"]) {
    await page.route("**/sample-"+angle+".png", route => route.fulfill({ path: path.join(FACES,"scan-"+angle+".png") }));
  }
  await page.evaluate(async () => {
    const images = await Promise.all(["front","left","right"].map(async angle => {
      const img = new Image();
      img.src = "/sample-"+angle+".png";
      await img.decode();
      return img;
    }));
    navigator.mediaDevices.getUserMedia = async () => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 520;
      const ctx = canvas.getContext("2d")!;
      // Compensate for the synthetic stream's additional video conversion.
      ctx.filter = "contrast(125%)";
      const stream = canvas.captureStream(25);
      const timer = setInterval(() => {
        if (!stream.active) { clearInterval(timer); return; }
        const text = document.querySelector(".cap-shot-label")?.textContent ?? "";
        const index = text.includes("Photo 3 of 3") ? 2 : text.includes("Photo 2 of 3") ? 1 : 0;
        ctx.drawImage(images[index]!, 0, 0);
      }, 40);
      return stream;
    };
  });
  await page.getByRole("button", { name: "Start camera" }).click();
  const left = page.getByRole("button", { name: "Take left photo in 3s" });
  await left.click({ timeout: 15000 });
  await page.getByRole("button", { name: "Cancel timer" }).click();
  await left.click();
  await page.getByRole("button", { name: "Take right photo in 3s" }).click({ timeout: 8000 });
  await page.getByRole("button", { name: "Use these photos" }).click({timeout:20000});
  await expect(page.getByText(/3 of 3 added/)).toBeVisible();
  await page.getByLabel(/same fictional character/).check();
  await page.route("**/selfie_multiclass_256x256.tflite", route => route.abort());
  await page.getByRole("button", { name: "Generate my model" }).click();
  await page.getByText("Face description · AI draft").click();
  await expect(page.getByText(/Hair and skin analysis was unavailable/)).toBeVisible({timeout:15000});
  await expect(page.getByRole("link", { name: "Save GLB" })).toBeVisible({timeout:15000});
});

test("published portrait to brand drafts, creator approval and immediate suspension",async({page,browser,request})=>{
  test.setTimeout(120000);
  page.setDefaultTimeout(12000);
  const creator=unique("creator");
  await signUp(page,"creator",creator);
  await confirmEmail(page,creator);
  await page.goto("/creator/model");
  await page.getByLabel(/face I will submit is my own/).check();
  await page.getByLabel(/permission to submit it/).check();
  await page.getByLabel("I am 18 or older.").check();
  await page.getByRole("button",{name:"Confirm and continue"}).click();
  for(const angle of ["front","left","right"]){
    const label=angle==="front"?angle:angle+" side";
    await expect(page.getByLabel("Upload "+label+" photo")).toBeEnabled();
    await page.getByLabel("Upload "+label+" photo").setInputFiles(path.join(FACES,"scan-"+angle+".png"));
    await expect(page.getByAltText(new RegExp(label+" photo","i"))).toBeVisible();
  }
  await page.getByLabel(/same fictional character/).check();
  await page.getByRole("button",{name:"Generate my model"}).click();
  await expect(page.getByText("Your model asset is ready")).toBeVisible({timeout:20000});
  await page.goto("/creator/onboarding?step=about");
  const name="Fictional "+Date.now();
  await page.getByLabel("Name shown to brands").fill(name);
  await page.getByLabel("City").fill("Cluj");
  await page.getByRole("button",{name:"Save and continue"}).click();
  await page.getByRole("button",{name:"Run simulated check"}).click();
  await page.waitForURL(/\/creator$/);
  await page.goto("/creator/model");
  await page.locator(".deal-publish summary").click();
  await page.getByLabel(/Fee per campaign/).fill("90");
  await page.getByLabel(/fictional adult/).check();
  await page.getByLabel(/authorize public/).check();
  await page.getByRole("button",{name:"Publish portrait"}).click();
  await expect(page.getByRole("button",{name:"Pause listing"})).toBeVisible({timeout:10000});
  const brand=await browser.newPage({baseURL:"http://localhost:3000"});
  brand.setDefaultTimeout(12000);
  const email=unique("brand");
  await signUp(brand,"brand",email);
  await confirmEmail(brand,email);
  await brand.goto("/business/onboarding?step=workspace");
  await brand.getByLabel("Company name").fill("Fictional Co");
  await brand.getByLabel("CUI").fill("RO18547290");
  await brand.getByLabel(/End client/).fill("Fictional Client");
  await brand.getByRole("button",{name:"Save and continue"}).click();
  await brand.getByLabel("Representative name").fill("Fictional Rep");
  await brand.getByRole("button",{name:"Run simulated check"}).click();
  await brand.getByRole("button",{name:"I will review drafts"}).click();
  await brand.waitForURL("**/business");
  await brand.goto("/marketplace");
  await brand.locator(".deal-card").filter({hasText:name}).click();
  await brand.getByLabel("Campaign name").fill("Winter footwear");
  await brand.getByRole("combobox",{name:"Media"}).selectOption("both");
  await brand.getByLabel(/represent this brand/).check();
  await brand.getByRole("button",{name:"Send inquiry"}).click();
  await brand.waitForURL("**/campaigns/*",{timeout:10000});
  await expect(brand.getByText("Generate image")).toHaveCount(0);
  const url=brand.url();
  const agreementUrl=url.replace("/campaigns/","/api/agreements/");
  expect((await request.get(agreementUrl)).status()).toBe(404);
  expect((await (await brand.request.get(agreementUrl)).json()).terms.fee).toBe(9000);
  await page.goto(url);
  await page.getByLabel(/agree to this scope/).check();
  await page.getByRole("button",{name:"Accept inquiry"}).click();
  await expect(page.getByText("Agreement: accepted")).toBeVisible();
  await brand.reload();
  await brand.getByRole("button",{name:"Generate image"}).click();
  await expect(brand.locator(".deal-file img")).toBeVisible({timeout:10000});
  const src=await brand.locator(".deal-file img").getAttribute("src");
  expect((await request.get(src!)).status()).toBe(404);
  expect((await brand.request.get(src!)).status()).toBe(200);
  await brand.getByRole("button",{name:"Submit for approval"}).click();
  await expect(brand.getByText("image: submitted")).toBeVisible();
  await brand.getByRole("button",{name:"Generate video"}).click();
  await expect(brand.locator(".deal-file video")).toBeVisible({timeout:15000});
  await page.reload();
  await page.getByLabel(/approve this exact file/).check();
  await page.getByRole("button",{name:"Approve file"}).click();
  await expect(page.getByText("image: approved")).toBeVisible();
  const clip=page.locator(".deal-file").filter({has:page.locator("video")});
  await clip.getByText("Report file").click();
  await clip.getByLabel(/Describe the issue/).fill("Outside agreed scope");
  await clip.getByRole("button",{name:"Report and suspend"}).click();
  await expect(page.getByText("Agreement: suspended")).toBeVisible();
  expect((await brand.request.get(src!)).status()).toBe(404);
  expect((await page.request.get(src!)).status()).toBe(200);
  await brand.reload();
  await expect(brand.locator(".deal-file")).toHaveCount(0);
  await brand.goto("/marketplace");
  await brand.locator(".deal-card").filter({hasText:name}).click();
  await brand.getByLabel("Campaign name").fill("Second campaign");
  await brand.getByLabel(/represent this brand/).check();
  await brand.getByRole("button",{name:"Send inquiry"}).click();
  await brand.waitForURL("**/campaigns/*");
  await page.goto(brand.url());
  await page.locator("summary").filter({hasText:"Decline inquiry"}).click();
  await page.getByRole("button",{name:"Decline",exact:true}).click();
  await expect(page.getByText("Agreement: declined")).toBeVisible();
  await brand.reload();
  await expect(brand.getByText("Generate image")).toHaveCount(0);
  await page.goto("/creator");
  await page.getByRole("button",{name:"Pause listing"}).click();
  await expect(page.getByText("Listing: paused")).toBeVisible();
  await brand.close();
});
