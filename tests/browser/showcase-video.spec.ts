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
        if (response) return response;
        if (url.pathname.endsWith("/floorplan-background")) return Response.json({ effectiveFloorplanUrl: null });
        if (url.pathname.endsWith("/featured-items") || url.pathname.endsWith("/cost-items")) return Response.json([]);
        if (url.pathname === "/api/public/branding") return Response.json({ renovoteBranding: true });
      }
      return originalFetch(input, init);
    };
  });
});

for (const width of [390, 1440]) {
  test(`existing media controls accept files and links at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/projects?testMode=1");
    const project = page.getByTestId("card-project-proj-heritage-kitchen");
    await expect(project.getByLabel("Upload media", { exact: true })).toHaveAttribute("accept", "image/*,video/mp4,video/webm");
    await project.getByRole("button", { name: "Add link", exact: true }).click();
    await expect(page.getByLabel("Image or video link")).toBeVisible();
    await page.getByLabel("Image or video link").fill("https://youtu.be/dQw4w9WgXcQ");
    await page.getByRole("button", { name: "Use link", exact: true }).click();
    await expect(project.getByLabel("Play video", { exact: true })).toBeVisible();
    await page.goto("/tasks?testMode=1");
    const task = page.getByTestId("card-task-task-finishes");
    await expect(task.locator('input[type="file"]').first()).toHaveAttribute("accept", "image/*,video/mp4,video/webm");
    await task.getByRole("button", { name: "Add link", exact: true }).click();
    await expect(page.getByLabel("Image or video link")).toBeVisible();
    await page.screenshot({ path: `test-results/media-links-${width}.png` });
    await page.keyboard.press("Escape");
  });

  test(`video settings stay inline and survive saving at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/public-preview?testMode=1&edit=1");
    await page.getByRole("button", { name: "Use video", exact: true }).first().click();
    await page.getByLabel("YouTube or Vimeo link").fill("https://youtu.be/dQw4w9WgXcQ");
    await page.getByRole("button", { name: "Use link", exact: true }).click();
    await page.getByRole("button", { name: "Edit video", exact: true }).first().click();
    await page.getByRole("switch", { name: "Autoplay (muted)" }).click();
    await expect(page.getByRole("switch", { name: "Mute", exact: true })).toBeDisabled();
    await page.getByRole("switch", { name: "Loop", exact: true }).click();
    await page.screenshot({ path: `test-results/showcase-video-${width}.png` });
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Save showcase", exact: true }).click();
    await page.getByRole("button", { name: "Edit showcase", exact: true }).click();
    await page.getByRole("button", { name: "Edit video", exact: true }).first().click();
    await expect(page.getByRole("switch", { name: "Autoplay (muted)" })).toBeChecked();
    await expect(page.getByRole("switch", { name: "Loop", exact: true })).toBeChecked();
    await page.getByRole("button", { name: "Restore picture", exact: true }).click();
    await expect(page.locator('[data-showcase-section="hero"]')).toBeVisible();
  });
}
