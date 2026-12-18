import { expect, test } from "@playwright/test";

test("foundation renders in Indonesian without claiming a live integration", async ({ page }) => {
  const response = await page.goto("/");
  expect(response?.ok()).toBe(true);
  await expect(page.getByRole("heading", { name: "Travel Planner" })).toBeVisible();
  await expect(page.getByText("Mode pengembangan: mock")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "id");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
