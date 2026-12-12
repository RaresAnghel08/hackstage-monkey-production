import { expect, test, type Page } from "@playwright/test";

// Fictional people only (architecture.md rule 5). Unique emails so reruns never collide.
const unique = (p: string) => `${p}-${Date.now()}-${Math.floor(Math.random() * 1e4)}@example.test`;
const PASSWORD = "correct-horse-battery";
const MAILPIT = "http://127.0.0.1:54324/api/v1";

async function signUp(page: Page, type: "creator" | "brand", email: string) {
  await page.goto("/start");
  await page.getByRole("link", { name: type === "creator" ? /I am a creator/ : /I work for a brand/ }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
}

/** Reads the confirmation mail from the local Supabase mail catcher (Mailpit) and follows its link. */
async function confirmEmail(page: Page, email: string) {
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

test("creator lands on home after sign-up, sets up at their own pace and edits the profile", async ({ page }) => {
  const email = unique("creator");
  await signUp(page, "creator", email);
  await confirmEmail(page, email);

  // No wall: home with progress and a checklist that explains each step.
  await expect(page).toHaveURL(/\/creator$/);
  await expect(page.getByRole("heading", { name: "Welcome to Statueto" })).toBeVisible();
  await expect(page.getByText("1 of 4 required steps")).toBeVisible();
  await expect(page.getByText("Capture your face: not yet")).toBeVisible();
  await expect(page.getByRole("region", { name: "After that" }).getByText("Likeness and permission")).toBeVisible();

  // Capture asks only for the two steps it needs, then returns to capture.
  await page.goto("/become-a-model");
  await expect(page).toHaveURL(/\/creator\/onboarding\?step=about&next=%2Fbecome-a-model$/);
  await expect(page.getByRole("heading", { name: "About you" })).toBeVisible();
  await page.getByLabel("Name shown to brands").fill("Fiona F.");
  await page.getByLabel("City").fill("Cluj-Napoca");
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(page.getByText("You must be 18 or older")).toBeVisible();
  await page.getByLabel("I am 18 or older.").check();
  await page.getByRole("button", { name: "Save and continue" }).click();

  await expect(page.getByRole("heading", { name: "Likeness and permission" })).toBeVisible();
  await page.getByLabel(/face I will submit is my own/).check();
  await page.getByRole("button", { name: "Confirm and continue" }).click();
  await expect(page.getByText("Both confirmations are needed")).toBeVisible();
  await page.getByLabel(/permission to submit it/).check();
  await page.getByRole("button", { name: "Confirm and continue" }).click();
  await expect(page).toHaveURL(/\/become-a-model$/);

  // Verification is still open and can wait.
  await page.goto("/creator");
  await expect(page.getByText("3 of 4 required steps")).toBeVisible();
  await expect(page.getByText("Publish a listing: not yet")).toBeVisible();
  await expect(page.getByRole("link", { name: "Capture your face" })).toBeVisible();
  await page.getByRole("link", { name: "Next step: identity verification" }).click();
  await expect(page.getByText("Simulated").first()).toBeVisible();
  await page.getByRole("link", { name: "Do this later" }).click();
  await expect(page).toHaveURL(/\/creator$/);

  await page.goto("/creator/onboarding?step=verification");
  await page.getByRole("button", { name: "Run simulated check" }).click();
  await page.waitForURL("**/creator");
  await expect(page.getByText("4 of 4 required steps")).toBeVisible();
  await expect(page.getByText("Listing: none")).toBeVisible();

  // Profile: edits persist after reload.
  await page.getByRole("link", { name: "Profile" }).click();
  await expect(page.getByRole("heading", { name: "Your profile" })).toBeVisible();
  await page.getByLabel("Short bio").fill("Calm on camera.");
  await page.getByLabel("Romanian").check();
  await page.getByLabel("Country").selectOption("RO");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.locator("p.saved")).toContainText("Saved");
  await page.reload();
  await expect(page.getByLabel("Short bio")).toHaveValue("Calm on camera.");
  await expect(page.getByLabel("Romanian")).toBeChecked();
  await expect(page.getByText(/^Version 2026-12-creator-v1$/)).toBeVisible();

  // A creator cannot open the brand area.
  await page.goto("/business");
  await expect(page).toHaveURL(/\/creator$/);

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
  await page.getByLabel("Higgsfield").check();
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.locator("p.saved")).toContainText("Saved");
  await page.reload();
  await expect(page.getByLabel("Website")).toHaveValue("https://fictional.example");
  await expect(page.getByRole("cell", { name: /reviews drafts/ })).toBeVisible();

  // A brand cannot use Become a model.
  await page.goto("/become-a-model");
  await expect(page).toHaveURL(/\/business/);
});

test("sign in is refused until the email is confirmed, and errors do not reveal accounts", async ({ page }) => {
  const email = unique("creator");
  await signUp(page, "creator", email);

  await page.goto("/signin");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator("p.error")).toContainText("Confirm your email first");

  await page.getByLabel("Email").fill("nobody@example.test");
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
  // A new creator first confirms 18+ and likeness consent (ADR-0010), then capture opens.
  await expect(page).toHaveURL(/\/creator\/onboarding\?step=about&next=%2Fbecome-a-model$/);
});
