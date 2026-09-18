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
  await page.route("**/*.{png,jpeg}", async (route) => {
    const relative = new URL(route.request().url()).pathname.replace(
      /^\/(assets\/)?/,
      "",
    );
    const asset = path.resolve("data", relative);
    if (
      asset.startsWith(path.resolve("data") + path.sep) &&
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
      await expect(page.getByTestId("select-project")).toContainText("Historic Loft Kitchen");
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

test("private showcase, editing, navigation and direct idea votes work on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/public-preview?testMode=1");
  await expect(page.getByRole("button", { name: "Edit showcase" })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Section properties" })).toHaveCount(0);
  await page.screenshot({ path: "test-results/mobile-showcase.png", fullPage: true });
  await page.getByTestId("select-project").click();
  await page.getByRole("option", { name: "Loft Lighting Refresh" }).click();
  await expect(page.getByText("Private showcase", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit showcase" })).toBeEnabled();
  await page.getByRole("button", { name: "Edit showcase" }).click();
  await expect(page.getByLabel("Title", { exact: true })).toHaveValue("Loft Lighting Refresh");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByTestId("select-project").click();
  await page.getByRole("option", { name: "Historic Loft Kitchen" }).click();
  const timelineTask = page.locator('[data-testid^="button-timeline-task-"]').first();
  await expect(timelineTask).toBeVisible();
  await timelineTask.click();
  await expect(page.locator('[data-testid^="dialog-timeline-task-"]')).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("navigation", { name: "Mobile navigation" }).getByRole("link", { name: "Ideas", exact: true }).click();
  await expect(page.getByTestId("button-vote-up").first()).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByTestId("button-vote-up").first().click();
  await page.locator('[data-testid^="button-edit-idea-"]').first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("navigation brand stays on one line across desktop routes", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  for (const route of ["ideas", "phases", "tasks", "budget", "public-preview"]) {
    await page.goto(`/${route}?testMode=1`);
    const brand = page.locator(".workspace-brand");
    await expect(brand).toBeVisible();
    const bounds = await brand.evaluate(el => {
      const icon = el.querySelector("svg")!.getBoundingClientRect();
      const text = el.querySelector("strong")!.getBoundingClientRect();
      return { iconY: icon.y, textY: text.y, height: el.getBoundingClientRect().height };
    });
    expect(Math.abs(bounds.iconY - bounds.textY)).toBeLessThan(10);
    expect(bounds.height).toBeLessThan(40);
  }
});
