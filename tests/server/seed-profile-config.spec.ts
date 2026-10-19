import { afterEach, expect, test, vi } from "vitest";

afterEach(() => {
  delete process.env.SEED_PROFILE;
  vi.resetModules();
});

test("the seed profile is demo only when asked, in any case", async () => {
  process.env.SEED_PROFILE = "Demo";
  const demo = await import("../../server/config/runtime");
  expect(demo.runtimeConfig.seedProfile).toBe("demo");
  expect(demo.isDemoProfile).toBe(true);

  vi.resetModules();
  delete process.env.SEED_PROFILE;
  const normal = await import("../../server/config/runtime");
  expect(normal.runtimeConfig.seedProfile).toBe("default");
  expect(normal.isDemoProfile).toBe(false);

  vi.resetModules();
  process.env.SEED_PROFILE = "default";
  expect((await import("../../server/config/runtime")).isDemoProfile).toBe(false);
});

test("an unknown seed profile is refused at startup instead of being ignored", async () => {
  process.env.SEED_PROFILE = "staging";
  await expect(import("../../server/config/runtime")).rejects.toThrow("SEED_PROFILE must be default or demo");
});
