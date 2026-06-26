# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: smoke.spec.ts >> Health & Public Pages >> health endpoint responds (200 or 503)
- Location: e2e/smoke.spec.ts:4:7

# Error details

```
Error: expect(received).toContain(expected) // indexOf

Expected value: 500
Received array: [200, 503]
```

# Test source

```ts
  1  | import { test, expect } from "@playwright/test";
  2  | 
  3  | test.describe("Health & Public Pages", () => {
  4  |   test("health endpoint responds (200 or 503)", async ({ request }) => {
  5  |     const response = await request.get("/api/health");
  6  |     // 200 = DB connected, 503 = DB unavailable — both confirm the endpoint works
> 7  |     expect([200, 503]).toContain(response.status());
     |                        ^ Error: expect(received).toContain(expected) // indexOf
  8  |     const body = await response.json();
  9  |     expect(body).toHaveProperty("ok");
  10 |     expect(body).toHaveProperty("db");
  11 |   });
  12 | 
  13 |   test("home page loads", async ({ page }) => {
  14 |     await page.goto("/");
  15 |     await expect(page).toHaveTitle(/LicitaCheck/i);
  16 |   });
  17 | 
  18 |   test("login page is accessible", async ({ page }) => {
  19 |     await page.goto("/login");
  20 |     expect(page.url()).toContain("/login");
  21 |     await expect(page.locator("body")).not.toBeEmpty();
  22 |   });
  23 | });
  24 | 
```