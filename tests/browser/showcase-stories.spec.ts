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
          if (/^\/api\/showcase\/[^/]+$/.test(url.pathname)) {
            const data = await response.json();
            data.showcaseCopy = {
              stories: { "section:hero": "We wanted to keep the character of this home.\n\nEvery choice starts with how we actually live.", "card:task-finishes": "Natural materials were worth the wait." },
              theme: { palette: "clay", font: "classic" },
            };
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
  test(`stories edit in existing cards and appearance is scoped to the showcase at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/tasks?testMode=1");
    const task = page.getByTestId("card-task-task-finishes");
    await task.getByRole("button", { name: "Tell the story" }).click();
    await task.getByLabel("Story text").fill("We chose oak because it ages beautifully.\n\nIt also matches the original doors.");
    await task.getByRole("button", { name: "Save story" }).click();
    await expect(task).toContainText("It also matches the original doors.");
    const showcaseLink = width < 768
      ? page.getByRole("navigation", { name: "Mobile navigation" }).getByRole("link", { name: "Showcase", exact: true })
      : page.getByRole("link", { name: "Showcase", exact: true });
    await showcaseLink.click();
    await page.getByTestId("button-settings-header").click();
    const settings = page.getByRole("dialog", { name: "Public Showcase Settings" });
    await settings.getByRole("radio", { name: "Ocean", exact: true }).click();
    await settings.getByRole("radio", { name: "Modern", exact: true }).click();
    const sample = settings.getByLabel("Appearance preview");
    await expect(sample).toHaveAttribute("data-showcase-palette", "ocean");
    await expect(sample.getByText("Your showcase", { exact: true })).toHaveCSS("background-color", "rgb(43, 79, 105)");
    await settings.getByRole("button", { name: "Save appearance" }).click();
    await page.screenshot({ path: `test-results/showcase-appearance-${width}.png` });
    await settings.getByRole("button", { name: "Close", exact: true }).click();
    const showcase = page.locator(".public-journal");
    await expect(showcase).toHaveAttribute("data-showcase-palette", "ocean");
    await expect(showcase).toHaveAttribute("data-showcase-font", "modern");
    await expect(showcase.locator('[data-story-anchor="card:task-finishes"]')).toContainText("We chose oak");
    expect(await page.locator(".workspace-header").evaluate(element => getComputedStyle(element).getPropertyValue("--primary").trim())).not.toBe("205 42% 29%");
    await page.getByRole("button", { name: "Edit showcase", exact: true }).click();
    const heroHeading = page.locator('[data-showcase-section="hero"] h1');
    await heroHeading.getByRole("button", { name: "Change showcase title" }).click();
    await heroHeading.getByRole("textbox", { name: "Showcase title" }).fill("Our new chapter");
    await heroHeading.getByRole("button", { name: "Save", exact: true }).click();
    await expect(heroHeading).toContainText("Our new chapter");
    const heroStory = page.locator('[data-story-anchor="section:hero"]');
    await heroStory.getByRole("button", { name: /Tell the story|Edit story/ }).click();
    await heroStory.getByLabel("Story text").fill("We kept what we loved.\n\nAnd made room for a new chapter.");
    await heroStory.getByRole("button", { name: "Save story" }).click();
    if (width === 1440) {
      await page.getByTestId("button-settings-header").click();
      await settings.getByRole("radio", { name: "Plum", exact: true }).click();
      await settings.getByRole("button", { name: "Save appearance" }).click();
      await expect(showcase).toHaveAttribute("data-showcase-palette", "plum");
      await settings.getByRole("button", { name: "Close", exact: true }).click();
    }
    await page.getByRole("button", { name: "Save showcase", exact: true }).click();
    await expect(showcase).toHaveAttribute("data-showcase-palette", width === 1440 ? "plum" : "ocean");
    await expect(showcase.locator('[data-story-anchor="section:hero"]')).toContainText("And made room for a new chapter.");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test("public stories keep paragraphs and theme presets readable in light and dark", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto("/showcase/proj-heritage-kitchen?testMode=1");
  const story = page.locator('[data-story-anchor="section:hero"]');
  await expect(story.locator(".showcase-story-copy p")).toHaveCount(2);
  await expect(page.locator('[data-story-anchor="card:task-finishes"]')).toContainText("Natural materials");
  await expect(page.locator(".public-journal")).toHaveAttribute("data-showcase-palette", "clay");
  const primary = await story.evaluate(element => getComputedStyle(element).getPropertyValue("--primary").trim());
  await page.evaluate(() => document.documentElement.classList.add("dark"));
  expect(await story.evaluate(element => getComputedStyle(element).getPropertyValue("--primary").trim())).not.toBe(primary);
  await expect(page.getByTestId("button-login")).toHaveCSS("color", "rgb(41, 26, 20)");
  await story.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/showcase-story-dark.png" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});


test("all appearance palettes retain readable text contrast in both themes", async ({ page }) => {
  await page.goto("/public-preview?testMode=1");
  await page.getByTestId("button-settings-header").click();
  const sample = page.getByLabel("Appearance preview");
  for (const dark of [false, true]) {
    await page.evaluate(value => document.documentElement.classList.toggle("dark", value), dark);
    for (const name of ["Forest", "Clay", "Ocean", "Plum"]) {
      await page.getByRole("radio", { name, exact: true }).click();
      const contrasts = await sample.evaluate(element => {
        const luminance = (color: string) => {
          const rgb = color.match(/[\d.]+/g)!.slice(0, 3).map(Number).map(value => {
            const channel = value / 255;
            return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
          });
          return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
        };
        const ratio = (a: string, b: string) => {
          const first = luminance(a), second = luminance(b);
          return (Math.max(first, second) + .05) / (Math.min(first, second) + .05);
        };
        const badge = getComputedStyle(element.querySelector("span")!);
        const body = getComputedStyle(element);
        return [ratio(badge.color, badge.backgroundColor), ratio(body.color, body.backgroundColor)];
      });
      expect(contrasts.every(value => value >= 4.5), `${name}, dark=${dark}: ${contrasts}`).toBe(true);
    }
  }
});


test("idea stories follow the idea into showcase task details", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/ideas?testMode=1");
  const idea = page.getByTestId("card-idea-idea-kitchen-oak");
  await idea.getByRole("button", { name: "Tell the story" }).click();
  await idea.getByLabel("Story text").fill("Brass makes the old oak feel warm again.");
  await idea.getByRole("button", { name: "Save story" }).click();
  await expect(idea).toContainText("Brass makes the old oak feel warm again.");
  await page.getByRole("link", { name: "Showcase", exact: true }).click();
  await page.getByTestId("button-timeline-task-task-finishes").click();
  const dialog = page.getByTestId("dialog-timeline-task-task-finishes");
  await expect(dialog.locator('[data-story-anchor="card:idea-kitchen-oak"]')).toContainText("Brass makes the old oak feel warm again.");
});
