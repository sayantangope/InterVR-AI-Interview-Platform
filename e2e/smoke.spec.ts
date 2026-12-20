import { expect, test } from "@playwright/test";

// global.setup.ts sets the password only when a Cognito pool and E2E_COGNITO_USER_EMAIL are configured.
const testUserEmail = process.env.E2E_COGNITO_USER_EMAIL;
const testUserPassword = () => process.env.E2E_COGNITO_PASSWORD;

test.describe("public surface (no sign-in needed)", () => {
  test("health reports MongoDB up, and the legal pages are served", async ({ request, page }) => {
    const health = await request.get("/api/health");
    expect(health.status()).toBe(200);
    expect(await health.json()).toEqual({ status: "ok", checks: { mongodb: "up" } });

    await page.goto("/privacy");
    await expect(page.getByRole("heading", { level: 1, name: "Privacy Policy" })).toBeVisible();
    await page.goto("/terms");
    await expect(page.getByRole("heading", { level: 1, name: "Terms of Service" })).toBeVisible();
  });

  test("a signed-out visitor is sent to the sign-in page, and the API refuses without a session", async ({ page, request }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);
    expect((await request.get("/api/v1/me/profile")).status()).toBe(401);
  });
});

test.describe("signed-in smoke test (mocked AI)", () => {
  test.skip(!testUserEmail || !testUserPassword(), "Needs a Cognito development pool: set COGNITO_* (or E2E_COGNITO_*) and E2E_COGNITO_USER_EMAIL, with AWS credentials for the setup.");

  test("sign in, onboarding, consent, interview with typed answers, report", async ({ page }) => {
    // Sign in through the real form.
    await page.goto("/login");
    await page.getByLabel("Email").fill(testUserEmail!);
    await page.getByLabel("Password").fill(testUserPassword()!);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/(dashboard|onboarding)/);

    // A new database has no profile for this user, so onboarding comes first.
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/onboarding/);
    await page.locator('input[name="fullName"]').fill("E2E Tester");
    await page.locator('input[name="country"]').fill("India");
    await page.locator('input[name="state"]').fill("Karnataka");
    await page.locator('input[name="institutionName"]').fill("Mock Institute of Technology");
    await page.locator('select[name="yearOfStudy"]').selectOption("3rd Year");
    await page.locator('select[name="techStack"]').selectOption("Frontend Developer");
    await page.locator('input[type="file"]').setInputFiles("e2e/fixtures/resume.pdf");
    await page.locator('input[name="acceptTerms"]').check();
    await page.getByRole("button", { name: /Save & Continue/ }).click();

    // Dashboard: the camera and microphone notice comes before anything asks for them.
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByRole("heading", { name: /Before we use your camera and microphone/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /start simulation/i })).toBeDisabled();
    await page.getByRole("button", { name: "I agree" }).click();

    // Start an interview with the default setup (Short = 5 questions).
    await page.getByRole("button", { name: /start simulation/i }).click();
    await expect(page).toHaveURL(/\/interview\//, { timeout: 90_000 });
    await page.getByRole("button", { name: "Start Interview" }).click({ timeout: 90_000 });

    // Answer every question by typing.
    for (let question = 1; question <= 5; question++) {
      await page.getByRole("button", { name: "Type your answer instead" }).click({ timeout: 90_000 });
      await page
        .getByLabel("Type your answer")
        .fill(`Answer ${question}: I weighed the options, picked the simpler one and measured the result.`);
      await page.getByRole("button", { name: "Submit answer" }).click();
      await expect(page.getByText(/Mock feedback/)).toBeVisible({ timeout: 60_000 });
      const last = page.getByRole("button", { name: "Finish Interview" });
      if (await last.isVisible()) {
        await last.click();
        break;
      }
      await page.getByRole("button", { name: "Next Question" }).click();
    }

    // The report is built by the (inline) job; the mocked model scores it 78 / Hire.
    await page.getByRole("button", { name: /View Full Report/ }).click({ timeout: 120_000 });
    await expect(page).toHaveURL(/\/report\//);
    await expect(page.getByText("Recommendation: Hire")).toBeVisible();
    await expect(page.getByText("78", { exact: true }).first()).toBeVisible();
  });
});
