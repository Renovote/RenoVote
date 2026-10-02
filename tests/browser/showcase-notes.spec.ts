import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const originalFetch = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, location.origin);
      if (url.pathname.startsWith("/api/")) {
        const modulePath = "/src/lib/testFixtures.ts";
        const { handleTestRequest } = await import(/* @vite-ignore */ modulePath);
        const response = handleTestRequest({ method: init?.method ?? "GET", url, payload: typeof init?.body === "string" ? JSON.parse(init.body) : undefined });
        if (response) {
          if (/^\/api\/showcase\/[^/]+\/tasks$/.test(url.pathname)) {
            const tasks = await response.json();
            return Response.json(tasks.map((task: Record<string, unknown>, index: number) => ({ ...task, featuredPhotoUrl: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="${index % 2 ? '#bdcbb4' : '#d9ccbb'}"/><text x="60" y="300" font-size="32">Progress photo ${index + 1}</text></svg>`)}` })));
          }
          if (/^\/api\/showcase\/[^/]+$/.test(url.pathname)) {
            const data = await response.json();
            data.showcaseCopy = { notes: [{ id: "published-note", anchor: "canvas:showcase", text: "A published memory", style: "sage", font: "serif", size: "medium", x: 50, y: 20 }, { id: "photo-note", anchor: "photo:project-start", text: "Before we began", style: "paper", attachment: "magnet", font: "handwritten", size: "small", x: 30, y: 50 }] };
            return Response.json(data);
          }
          return response;
        }
        if (url.pathname.endsWith("/floorplan-background")) return Response.json({ effectiveFloorplanUrl: null });
        if (url.pathname.endsWith("/featured-items") || url.pathname.endsWith("/cost-items")) return Response.json([]);
        if (url.pathname === "/api/public/branding") return Response.json({ renovoteBranding: true });
      }
      return originalFetch(input, init);
    };
  });
});

for (const width of [390, 1440]) {
  test(`right-click creates an inline scrapbook note and editor stays below navigation at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/public-preview?testMode=1&edit=1");
    await page.waitForLoadState("networkidle");
    const hero = page.locator('[data-showcase-section="hero"]').first();
    await hero.scrollIntoViewIfNeeded();
    await hero.click({ button: "right", position: { x: 100, y: 100 } });
    const note = page.locator("[data-showcase-note]").first();
    await expect(note).toBeVisible();
    await expect(note.locator("..")).toHaveClass(/showcase-notes-surface/);
    await expect(note).toHaveAttribute("data-note-style", "butter");
    await expect(note).toHaveAttribute("data-note-attachment", "pin");
    await expect(note).toHaveAttribute("data-note-public", "false");
    await expect(note).toContainText("Private");
    await page.getByLabel("Note text", { exact: true }).fill("We saved the original tiles.");
    await page.getByRole("switch", { name: "Show on public showcase" }).click();
    await expect(note).toHaveAttribute("data-note-public", "true");
    await expect(note.locator(".showcase-note-private")).toHaveCount(0);
    await page.getByRole("radio", { name: "rose", exact: true }).click();
    await expect(note).toContainText("We saved the original tiles.");
    await expect(note).toHaveAttribute("data-note-style", "rose");
    await expect(page.getByRole("radio", { name: "rose", exact: true })).toHaveAttribute("data-state", "on");
    await page.getByRole("radio", { name: "Magnet", exact: true }).click();
    await expect(note).toHaveAttribute("data-note-attachment", "magnet");
    await page.getByRole("radio", { name: "Tape", exact: true }).click();
    await expect(note).toHaveAttribute("data-note-attachment", "tape");
    await page.screenshot({ path: `test-results/showcase-inline-note-${width}.png` });
    await page.keyboard.press("Escape");
    await expect(page.getByRole("complementary", { name: "Section properties" })).toHaveCount(0);
    const bar = page.getByRole("complementary", { name: "Showcase editor" });
    const navBounds = (await page.locator(".workspace-header").boundingBox())!;
    const barBounds = (await bar.boundingBox())!;
    expect(barBounds.y).toBeGreaterThanOrEqual(navBounds.y + navBounds.height);
    if (width < 768) {
      const bottomNav = (await page.getByRole("navigation", { name: "Mobile navigation" }).boundingBox())!;
      expect(barBounds.y + barBounds.height).toBeLessThanOrEqual(bottomNav.y);
    }
    const originalX = await note.evaluate(element => parseFloat(element.style.left));
    await note.getByRole("button", { name: "Move note" }).focus();
    await page.keyboard.press("ArrowRight");
    expect(await note.evaluate(element => parseFloat(element.style.left))).toBeCloseTo(originalX + 2, 2);
    const header = page.locator(".workspace-header");
    await page.evaluate(() => window.scrollTo(0, 180));
    expect(await header.evaluate(element => {
      const rect = element.getBoundingClientRect();
      return element.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
    })).toBe(true);
    await page.getByRole("button", { name: "Save showcase", exact: true }).click();
    await expect(bar).toHaveCount(0);
    await page.getByRole("button", { name: "Edit showcase", exact: true }).click();
    await expect(note).toHaveAttribute("data-note-attachment", "tape");
    await note.getByRole("button", { name: /Edit note:/ }).click();
    await page.getByRole("button", { name: "Attach elsewhere" }).click();
    await page.locator('[data-showcase-section="costs"]').click({ position: { x: 80, y: 80 } });
    await expect(page.locator('.showcase-notes-surface > [data-showcase-note]')).toHaveCount(1);
    await expect(page.locator('[data-showcase-note]')).toHaveCount(1);
    await note.getByRole("button", { name: /Edit note:/ }).click();
    await page.getByRole("button", { name: "Delete note", exact: true }).click();
    await expect(note).toHaveCount(0);
  });
}

test("public readers move published notes locally and reload restores author placement", async ({ page }) => {
  await page.goto("/showcase/proj-heritage-kitchen?testMode=1");
  expect((await page.request.get("/audio/paper-crumple.wav")).ok()).toBe(true);
  const note = page.locator('[data-showcase-note="published-note"]');
  await expect(note).toContainText("A published memory");
  await expect(note).toHaveAttribute("data-note-attachment", "pin");
  const requests: string[] = [];
  page.on("request", request => { if (request.method() !== "GET") requests.push(request.url()); });
  const grip = note.getByRole("button", { name: "Move note" });
  await grip.focus();
  await page.keyboard.press("ArrowRight");
  expect(await note.evaluate(element => element.style.left)).toBe("52%");
  const rect = (await grip.boundingBox())!;
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
  await page.mouse.down();
  await page.mouse.move(rect.x + rect.width / 2 + 35, rect.y + rect.height / 2 + 20, { steps: 5 });
  await page.mouse.up();
  expect(await note.evaluate(element => parseFloat(element.style.left))).toBeGreaterThan(52);
  expect(requests).toEqual([]);
  const moved = (await grip.boundingBox())!;
  await page.mouse.move(moved.x + moved.width / 2, moved.y + moved.height / 2);
  await page.mouse.down();
  await page.mouse.move(moved.x + moved.width / 2 + 200, moved.y + moved.height / 2, { steps: 8 });
  await expect(note).toHaveAttribute("data-note-discarding", "true");
  await expect.poll(() => note.evaluate(element => Number(getComputedStyle(element).opacity))).toBeLessThan(.95);
  await page.mouse.up();
  await expect(note).toHaveAttribute("data-note-discarding", "true");
  await expect.poll(() => note.evaluate(element => Number(getComputedStyle(element).opacity))).toBeLessThan(.95);
  await page.screenshot({ path: "test-results/showcase-note-crumple-progress.png" });
  const throwGrip = (await grip.boundingBox())!;
  await page.mouse.move(throwGrip.x + throwGrip.width / 2, throwGrip.y + throwGrip.height / 2);
  await page.mouse.down();
  await page.mouse.move(throwGrip.x + throwGrip.width / 2 + 170, throwGrip.y + throwGrip.height / 2, { steps: 8 });
  await expect.poll(() => note.evaluate(element => Number(getComputedStyle(element).opacity))).toBeLessThan(.8);
  await page.mouse.up();
  await expect(note).toHaveAttribute("data-note-crumpling", "true");
  await expect.poll(() => note.evaluate(element => parseFloat(getComputedStyle(element).translate))).toBeGreaterThan(25);
  await page.screenshot({ path: "test-results/showcase-note-toss.png" });
  await expect(note).toHaveCount(0);
  expect(requests).toEqual([]);
  await page.reload();
  await expect(note).toBeVisible();
  expect(await note.evaluate(element => element.style.left)).toBe("50%");
});


test("photo notes stay inside moving photos and hide with collapsed photos", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/showcase/proj-heritage-kitchen?testMode=1");
  const photo = page.locator('[data-note-anchor="photo:project-start"]');
  const note = photo.locator('[data-showcase-note="photo-note"]');
  await expect(note).toBeVisible();
  await expect(note).toHaveAttribute("data-note-attachment", "magnet");
  await expect(photo).toHaveCSS("position", "absolute");
  await expect(photo.locator("..")).toHaveCSS("height", "480px");
  await photo.scrollIntoViewIfNeeded();
  await photo.hover();
  const parentAnchor = await note.evaluate(element => element.parentElement?.getAttribute("data-note-anchor"));
  expect(parentAnchor).toBe("photo:project-start");
  const another = page.locator('[data-note-anchor^="photo:"]').filter({ hasNot: page.locator('[data-showcase-note="photo-note"]') }).first();
  await another.click();
  await expect(photo).toHaveAttribute("aria-pressed", "false");
  await expect(note).toBeHidden();
  await photo.click();
  await expect(note).toBeVisible();
  await page.screenshot({ path: "test-results/showcase-photo-note.png" });
});
