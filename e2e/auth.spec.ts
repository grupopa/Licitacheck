import { test, expect } from "@playwright/test";

test.describe("Authentication", () => {
  test("login page renders correctly", async ({ page }) => {
    await page.goto("/login");
    await expect(page).toHaveTitle(/LicitaCheck/i);
    await expect(page.locator("input[type='email'], input[name='email']")).toBeVisible();
    await expect(page.locator("input[type='password'], input[name='password']")).toBeVisible();
  });

  test("login with invalid credentials shows error", async ({ page }) => {
    await page.goto("/login");
    await page.fill("input[type='email'], input[name='email']", "invalid@test.com");
    await page.fill("input[type='password'], input[name='password']", "wrongpassword123");
    await page.click("button[type='submit']");
    await expect(page.locator("text=/credenciais|inválid|incorret|error/i")).toBeVisible({
      timeout: 10_000
    });
  });

  test("unauthenticated user is redirected from protected routes", async ({ page }) => {
    await page.goto("/dashboard");
    await page.waitForURL(/login|signin|auth/i, { timeout: 10_000 });
    expect(page.url()).toMatch(/login|signin|auth/i);
  });
});
