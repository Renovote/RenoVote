import { expect, test } from "@playwright/test";

test("publish refreshes a previously visited public showcase without reloading", async ({ page }) => {
  await page.addInitScript(() => {
    const originalFetch = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, location.origin);
      if (url.pathname.startsWith("/api/")) {
        const modulePath = "/src/lib/testFixtures.ts";
        const { handleTestRequest } = await import(/* @vite-ignore */ modulePath);
        const response = handleTestRequest({ method: init?.method ?? "GET", url, payload: typeof init?.body === "string" ? JSON.parse(init.body) : undefined });
        if (response) return response;
        if (url.pathname.endsWith("/floorplan-background")) return Response.json({ effectiveFloorplanUrl: null });
        if (url.pathname.endsWith("/featured-items") || url.pathname.endsWith("/cost-items")) return Response.json([]);
      }
      return originalFetch(input, init);
    };
  });

  await page.goto("/showcase/proj-heritage-kitchen?testMode=1");
  await expect(page.locator('[data-showcase-section="hero"] h1')).toContainText("Historic Loft Kitchen");
  await page.getByRole("button", { name: "Go to dashboard" }).click();
  await page.getByRole("button", { name: "Edit showcase", exact: true }).click();
  const heading = page.locator('[data-showcase-section="hero"] h1');
  await heading.getByRole("button", { name: "Change showcase title" }).click();
  await heading.getByRole("textbox", { name: "Showcase title" }).fill("A fresh kitchen story");
  await heading.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Save showcase", exact: true }).click();

  await page.getByTestId("button-publish-header").click();
  await page.getByTestId("button-publish").click();
  await expect(page.getByText("Published successfully")).toBeVisible();
  await page.getByRole("link", { name: "RenoVote home" }).first().click();
  await page.getByRole("link", { name: "Explore project" }).first().click();
  await expect(page.locator('[data-showcase-section="hero"] h1')).toContainText("A fresh kitchen story");
});
