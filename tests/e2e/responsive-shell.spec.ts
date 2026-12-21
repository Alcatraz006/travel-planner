import { expect, test } from "@playwright/test";

test("global shell uses responsive navigation and grid, with accessible focus", async ({ page }) => {
  await page.goto("/");
  const width = page.viewportSize()!.width;
  const desktop = width >= 1024;
  const columns = desktop ? 12 : width >= 768 ? 8 : 4;
  const navigation = page.getByRole("navigation", { name: "Navigasi utama" });
  await expect(navigation).toHaveCount(1);
  await expect(navigation.getByRole("link", { name: "Jelajahi" })).toBeVisible();
  await expect(navigation.getByRole("link", { name: "Akun" })).toBeVisible();
  if (!desktop) await expect(navigation.getByRole("link", { name: "Beranda" })).toHaveAttribute("aria-current", "page");
  else await expect(navigation.getByRole("link", { name: "Buat perjalanan" })).toBeVisible();
  expect(await page.locator(".responsive-grid").evaluate(el => getComputedStyle(el).gridTemplateColumns.split(" ").length)).toBe(columns);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Lewati ke konten" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#main-content")).toBeFocused();
  await navigation.getByRole("link", { name: "Jelajahi" }).click();
  await expect(page).toHaveURL(/\/explore$/);
  await expect(page.getByRole("heading", { name: "Jelajahi", exact: true, level: 1 })).toBeVisible();
  await expect(navigation.getByRole("link", { name: "Jelajahi" })).toHaveAttribute("aria-current", "page");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  for (const target of await navigation.getByRole("link").all()) {
    const bounds = await target.boundingBox();
    expect(bounds?.height).toBeGreaterThanOrEqual(44);
    expect(bounds?.width).toBeGreaterThanOrEqual(44);
  }
});

test("wizard has no global navigation, handles both methods and retains local selection", async ({ page }) => {
  await page.goto("/planning-preview");
  await expect(page.getByRole("navigation", { name: "Navigasi utama" })).toHaveCount(0);
  await expect(page.getByText("Langkah 1 dari 2")).toBeVisible();
  await expect(page.getByRole("button", { name: "Lanjutkan demo" })).toBeDisabled();
  for (const method of ["Pilih sendiri", "Buatkan untuk saya"]) {
    const radio = page.getByRole("radio", { name: new RegExp(method) });
    await radio.focus();
    await page.keyboard.press("Space");
    await expect(radio).toBeChecked();
    await page.getByRole("button", { name: "Lanjutkan demo" }).click();
    await expect(page.getByRole("heading", { name: "Ringkasan pilihan demo" })).toBeFocused();
    await expect(page.getByRole("heading", { name: method })).toBeVisible();
    await page.getByRole("button", { name: "Kembali" }).click();
    await expect(radio).toBeChecked();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("link", { name: "Kembali" }).click();
  await expect(page.getByRole("heading", { name: "Travel Planner" })).toBeVisible();
});

test("component preview provides labels, state, and reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/ui-preview");
  const field = page.getByRole("textbox", { name: "Titik keberangkatan" });
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText("Titik awal belum diisi")).toBeVisible();
  await field.fill("Kuta, Bali");
  await expect(field).not.toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText("Input telah diisi")).toBeVisible();
  const chip = page.getByRole("button", { name: "Budaya" });
  await chip.click();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Semua" })).toHaveAttribute("aria-pressed", "false");
  const link = page.getByRole("link", { name: "Buka demo wizard" });
  const duration = await link.evaluate(el => parseFloat(getComputedStyle(el).transitionDuration));
  expect(duration).toBeLessThanOrEqual(0.001);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
