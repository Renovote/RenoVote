import { test, expect } from "@playwright/test";
import { existsSync } from "node:fs";
import path from "node:path";

test.beforeEach(async ({ page }) => {
  // Isolated fixture data; these browser tests never mutate the development database.
  await page.addInitScript(() => {
    const originalFetch = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = new URL(
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url,
        window.location.origin,
      );
      if (url.pathname.startsWith("/api/")) {
        const modulePath = "/src/lib/testFixtures.ts";
        const { handleTestRequest } = await import(
          /* @vite-ignore */ modulePath
        );
        const response = handleTestRequest({
          method: init?.method ?? "GET",
          url,
          payload:
            typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
        });
        if (response) return response;
      }
      return originalFetch(input, init);
    };
  });
  await page.route("**/*.png", async (route) => {
    const relative = new URL(route.request().url()).pathname.replace(
      /^\/(assets\/)?/,
      "",
    );
    const asset = path.resolve("data/assets", relative);
    if (
      asset.startsWith(path.resolve("data/assets") + path.sep) &&
      existsSync(asset)
    )
      return route.fulfill({ path: asset });
    // A deterministic image fallback keeps geometry tests runnable before seeding.
    await route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="#b6c5bb"/></svg>',
    });
  });
});

for (const width of [320, 390, 768, 1280]) {
  test(`public address cards fit at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/?testMode=1");
    await expect(page.locator(".public-address-card")).toHaveCount(1);
    await expect(page.getByRole("link", { name: "Explore project" })).toHaveAttribute("href", /\/showcase\//);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });

  test(`routes fit at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    for (const route of [
      "/dashboard",
      "/ideas",
      "/overview",
      "/projects",
      "/phases",
      "/tasks",
      "/vendors",
      "/budget",
      "/profile",
      "/user-management",
      "/floorplan",
      "/public-preview",
    ]) {
      await page.goto(`${route}?testMode=1`);
      await expect(
        page.getByRole("button", { name: "Switch workspace" }),
      ).toContainText("Historic Loft Kitchen");
      await page.evaluate(() => document.fonts.ready);
      await expect(page.getByTestId("page-checklist")).toHaveCount(0);
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth), {
          message: `${route} overflows at ${width}px`,
        })
        .toBeLessThanOrEqual(width);
      await expect(
        page.getByRole("navigation", { name: "Mobile navigation" }),
      ).toBeVisible({ visible: width < 1024 });
    }
  });
}

test("mobile navigation, workspace picker, photo viewer, and comparison work", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard?testMode=1");
  await expect(
    page.getByRole("heading", { name: "Your renovation, in pictures." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Switch workspace" }).click();
  await expect(page.getByTestId("select-project")).toBeVisible();
  await page.getByTestId("select-project").click();
  await page.getByRole("option", { name: "Loft Lighting Refresh" }).click();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Switch workspace" }),
  ).toContainText("Loft Lighting Refresh");
  await page.getByRole("button", { name: "Switch workspace" }).click();
  await page.getByTestId("select-project").click();
  await page.getByRole("option", { name: "Historic Loft Kitchen" }).click();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.locator(".photo-tile").first().click();
  await expect(page.locator(".lightbox-image")).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Compare photos" }).click();
  await page.getByLabel("Before photo", { exact: true }).click();
  await page.getByRole("option").first().click();
  await page.getByLabel("After photo", { exact: true }).click();
  await page.getByRole("option").first().click();
  const slider = page.getByRole("slider", { name: "Before and after reveal" });
  await expect(slider).toHaveValue("50");
  await slider.focus();
  await page.keyboard.press("ArrowRight");
  await expect(slider).toHaveValue("51");
  const bounds = await slider.boundingBox();
  await page.touchscreen.tap(
    bounds!.x + bounds!.width * 0.75,
    bounds!.y + bounds!.height / 2,
  );
  await expect
    .poll(async () => Number(await slider.inputValue()))
    .toBeGreaterThan(60);
  await page.screenshot({ path: "test-results/mobile-comparison.png" });
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page
    .getByRole("navigation", { name: "Mobile navigation" })
    .getByRole("button", { name: "More" })
    .click();
  await page
    .getByRole("navigation", { name: "Project tools" })
    .getByRole("link", { name: "Budget", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Budget Analysis" }),
  ).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page
    .getByRole("navigation", { name: "Mobile navigation" })
    .getByRole("link", { name: "Journal", exact: true })
    .click();
  await page.screenshot({
    path: "test-results/mobile-journal.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({
    path: "test-results/desktop-journal.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByRole("navigation", { name: "Mobile navigation" })
    .getByRole("link", { name: "Ideas", exact: true })
    .tap();
  await expect(page.locator(".photo-tile").first()).toBeVisible();
  await page.screenshot({
    path: "test-results/mobile-ideas.png",
    fullPage: true,
  });
  await page.locator(".photo-tile").first().tap();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390);
});
