import { test, expect } from "@playwright/test";
import { existsSync } from "node:fs";
import path from "node:path";

test("project cards flex between compact pairs and the full public layout", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/projects?testMode=1");
  const grid = page.getByTestId("project-card-grid");
  const cards = grid.locator('[data-testid^="card-project-"]');
  await expect(cards).toHaveCount(2);
  const [list, first, second] = await Promise.all([grid.boundingBox(), cards.nth(0).boundingBox(), cards.nth(1).boundingBox()]);
  expect(first!.width / list!.width).toBeLessThan(0.55);
  expect(Math.abs(first!.y - second!.y)).toBeLessThan(2);
  await expect(cards.first().getByRole("button", { name: "Change project name" })).toBeVisible();
  const toggle = await cards.first().locator('[id^="project-public-"]').boundingBox();
  expect(toggle!.width).toBe(44);
  expect(toggle!.height).toBe(24);
  await expect(cards.first().getByLabel("Upload media")).toHaveCount(1);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(async () => (await cards.first().boundingBox())!.width / (await grid.boundingBox())!.width).toBeGreaterThan(0.95);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  // Exercise the same layout with a single remaining card, without changing fixture data.
  await page.setViewportSize({ width: 1440, height: 900 });
  await grid.locator(".project-card-slot").nth(1).evaluate(element => element.remove());
  await expect.poll(async () => (await cards.first().boundingBox())!.width / (await grid.boundingBox())!.width).toBeGreaterThan(0.95);
  await expect.poll(() => cards.first().evaluate(element => getComputedStyle(element).display)).toBe("grid");
  await page.goto("/?testMode=1");
  await expect(page.locator(".project-card").first()).toBeVisible();
  await expect(page.locator('[aria-label="Project settings"]')).toHaveCount(0);
});

test("idea cards flex into halves, grow the last card, and wrap on narrow screens", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/ideas?testMode=1");
  const grid = page.getByTestId("idea-card-grid");
  const cards = grid.locator('[data-testid^="card-idea-"]');
  await expect(cards).toHaveCount(3);
  await expect(cards.first()).toBeVisible();
  const list = (await grid.boundingBox())!;
  const first = (await cards.nth(0).boundingBox())!;
  const second = (await cards.nth(1).boundingBox())!;
  const last = (await cards.nth(2).boundingBox())!;
  expect(first.width / list.width).toBeLessThan(0.55);
  expect(Math.abs(first.y - second.y)).toBeLessThan(2);
  expect(last.width / list.width).toBeGreaterThan(0.95);
  await expect(page.getByRole("group", { name: "Idea card size" })).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(async () => {
    const [card, list] = await Promise.all([cards.first().boundingBox(), grid.boundingBox()]);
    return card!.width / list!.width;
  }).toBeGreaterThan(0.95);
});

test("task cards edit in place, keep sharing inline, and fit narrow screens", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/tasks?testMode=1");
  const card = page.getByTestId("card-task-task-finishes");
  await expect(card.getByTestId("button-view-ideas-task-finishes")).toBeVisible();
  const [bounds, deleteBounds] = await Promise.all([card.boundingBox(), card.getByTestId("button-delete-task-task-finishes").boundingBox()]);
  expect(deleteBounds!.y - bounds!.y).toBeLessThan(20);
  expect(bounds!.x + bounds!.width - deleteBounds!.x - deleteBounds!.width).toBeLessThan(20);
  await card.getByRole("button", { name: "Change task name" }).click();
  await expect(card.getByLabel("Task name", { exact: true })).toHaveValue("Select Finish Materials");
  await card.getByLabel("Task name", { exact: true }).press("Escape");
  await expect(card.getByLabel("Task name", { exact: true })).toHaveCount(0);
  await expect(card.getByRole("button", { name: "Change task phase" })).toBeVisible();
  await expect(card.getByText("Sharing", { exact: true })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.setViewportSize({ width: 320, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("public task ideas automatically flex while keeping editing hidden", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 900 });
  await page.goto("/showcase/proj-heritage-kitchen?testMode=1");
  await page.getByTestId("button-timeline-task-task-finishes").click();
  const dialog = page.getByTestId("dialog-timeline-task-task-finishes");
  const grid = dialog.getByTestId("idea-card-grid");
  await expect.poll(async () => {
    const [card, list] = await Promise.all([
      grid.locator('[data-testid^="card-idea-"]').first().boundingBox(), grid.boundingBox(),
    ]);
    return card!.width / list!.width;
  }).toBeLessThan(0.55);
  await expect(dialog.locator('[data-testid^="button-edit-idea-"]')).toHaveCount(0);
});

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
  await expect(page.getByRole("complementary", { name: "Showcase editor" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByTestId("select-project").click();
  await page.getByRole("option", { name: "Historic Loft Kitchen" }).click();
  const timelineTask = page.locator('[data-testid^="button-timeline-task-"]').first();
  await expect(timelineTask).toBeVisible();
  await timelineTask.click();
  await expect(page.locator('[data-testid^="dialog-timeline-task-"]')).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("navigation", { name: "Mobile navigation" }).getByRole("link", { name: "Ideas", exact: true }).click();
  await expect(page.getByTestId("button-score").first()).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // The backsplash idea starts unscored by the demo user; scoring it shows the new count.
  const rateButton = page.getByTestId("button-score").filter({ hasText: "Rate" }).first();
  const card = rateButton.locator("xpath=ancestor::div[contains(@class,'rounded-lg')][1]");
  const count = card.getByTestId("text-score-count");
  const before = Number(((await count.textContent()) ?? "").match(/\d+/)?.[0] ?? 0);
  await rateButton.click();
  await page.getByTestId("button-score-7").click();
  // The list re-sorts once an idea is scored, so find the card again by the score just given.
  const scored = page.getByTestId("button-score").filter({ hasText: "You: 7" });
  await expect(scored).toHaveCount(1);
  const scoredCount = scored.locator("xpath=ancestor::div[contains(@class,'rounded-lg')][1]").getByTestId("text-score-count");
  await expect(scoredCount).toHaveText(`${before + 1} ${before + 1 === 1 ? "score" : "scores"}`);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("mobile shell keeps a pinned header with safe-area padding while scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto("/tasks?testMode=1");
  const header = page.locator(".workspace-header");
  await expect(header).toBeVisible();
  await expect(header).toHaveCSS("position", "sticky");
  const before = await header.boundingBox();
  await page.mouse.wheel(0, 800);
  await expect.poll(async () => (await header.boundingBox())!.y).toBeCloseTo(before!.y, 0);
  const headerPadding = await header.evaluate(el => parseFloat(getComputedStyle(el).paddingLeft));
  expect(headerPadding).toBeGreaterThanOrEqual(16);
  const bottomNav = page.locator(".workspace-bottom");
  await expect(bottomNav).toBeVisible();
  const bottomPadding = await bottomNav.evaluate(el => parseFloat(getComputedStyle(el).paddingBottom));
  expect(bottomPadding).toBeGreaterThanOrEqual(6);
});

test("dialogs lock background scroll and keyboard focus stays visible", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto("/phases?testMode=1");
  await expect(page.locator("body")).toHaveCSS("overflow", "visible");
  await page.getByTestId("button-delete-phase").first().click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await expect(page.locator("body")).toHaveCSS("overflow", "hidden");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(page.locator("body")).toHaveCSS("overflow", "visible");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect.poll(() => page.evaluate(() => document.activeElement?.matches(":focus-visible") ?? false)).toBe(true);
});

test("navigation brand stays on one line across desktop routes", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  for (const route of ["ideas", "phases", "tasks", "budget", "public-preview"]) {
    await page.goto(`/${route}?testMode=1`);
    const brand = page.locator(".workspace-brand");
    await expect(brand).toBeVisible();
    const bounds = await brand.evaluate(el => {
      const icon = el.querySelector("img")!.getBoundingClientRect();
      const text = el.querySelector("strong")!.getBoundingClientRect();
      return { iconY: icon.y, textY: text.y, height: el.getBoundingClientRect().height };
    });
    expect(Math.abs(bounds.iconY - bounds.textY)).toBeLessThan(10);
    expect(bounds.height).toBeLessThan(40);
  }
});

test("editorial theme keeps navigation usable in light, dark, and collapsed layouts", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/ideas?testMode=1");
  await expect(page.getByTestId("idea-card-grid")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: "test-results/theme-ideas-light.png", fullPage: true });
  await page.getByTestId("button-theme-toggle").click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(page.getByTestId("idea-card-grid")).toBeVisible();
  await page.screenshot({ path: "test-results/theme-ideas-dark.png", fullPage: true });
  await page.getByRole("button", { name: "Collapse navigation" }).click();
  const navigation = page.getByRole("navigation", { name: "Main navigation" });
  await navigation.getByRole("link", { name: "Budget", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Budget", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Expand navigation" })).toBeVisible();
  await page.getByRole("button", { name: "Expand navigation" }).click();
  await page.getByTestId("button-theme-toggle").click();
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  await page.screenshot({ path: "test-results/theme-budget-light.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("navigation", { name: "Mobile navigation" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: "test-results/theme-budget-mobile.png", fullPage: true });
});
