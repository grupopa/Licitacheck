import { test, expect } from "@playwright/test";

test.describe("Health & Public Pages", () => {
  test("health endpoint returns 200", async ({ request }) => {
    const response = await request.get("/api/health");
    expect(response.status()).toBe(200);
  });

  test("home page loads", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/LicitaCheck/i);
  });

  test("login page is accessible", async ({ page }) => {
    await page.goto("/login");
    expect(page.url()).toContain("/login");
    await expect(page.locator("body")).not.toBeEmpty();
  });
});
