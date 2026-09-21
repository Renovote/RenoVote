import { describe, expect, it } from "vitest";
import { projectPublicCosts, projectPublicFloorplanRooms, projectPublicItems, projectPublicProject, projectPublicSettings } from "../../server/services/public-projection";

describe("public item projection", () => {
  it("uses item overrides over global field visibility and omits hidden fields", () => {
    const result = projectPublicItems(
      "task",
      [{ id: "shown", isPublic: 1, progress: 75, startDate: "private", ownerId: "secret" }, { id: "hidden", isPublic: 0, progress: 10 }],
      { showProgressPublic: false, showDatesPublic: true },
      [{ taskId: "shown", showProgress: true, showDates: false }],
    );
    expect(result).toEqual([{ id: "shown", isPublic: 1, progress: 75 }]);
  });

  it("lets a global category switch suppress every child item", () => {
    expect(projectPublicItems("idea", [{ id: "idea", isPublic: true }], { showIdeasPublic: false }, [])).toEqual([]);
  });

  it("excludes private and price-hidden task costs from public totals", () => {
    const tasks = [{ id: "shared", isPublic: true }, { id: "private", isPublic: false }, { id: "redacted", isPublic: true }];
    const costs = [
      { id: "a", taskId: "shared", amount: "10", receiptUrls: ["secret.jpg"], vendorId: "secret" },
      { id: "b", taskId: "private", amount: "900" },
      { id: "c", taskId: "redacted", amount: "500" },
    ];
    const projected = projectPublicCosts("task", tasks, costs, { showPricesPublic: true }, [{ taskId: "redacted", showPrice: false }]);
    // vendorId passes through here so the route can resolve public vendor attribution
    // (or fall back to a generic "Vendor" bucket); it never reaches the client raw.
    expect(projected).toEqual([{ id: "a", taskId: "shared", description: null, amount: "10", paidDate: null, vendorId: "secret" }]);
    expect(projected.reduce((total, cost) => total + Number(cost.amount), 0)).toBe(10);
  });

  it("allowlists project and floorplan fields", () => {
    expect(projectPublicProject({ id: "project", name: "Kitchen", description: null, isPublic: true, ownerId: "secret", addressId: "secret" }))
      .toEqual({ id: "project", name: "Kitchen", description: null, showcaseCopy: {}, featuredImageUrl: null, startingImageUrl: null });
    expect(projectPublicFloorplanRooms([{ id: "room", name: "Kitchen", phaseId: "public", addressId: "secret", projectId: "secret", x: 1, y: 2 }], {}, new Set(["public"])))
      .toEqual([{ id: "room", name: "Kitchen", x: 1, y: 2, polygon: null, color: null, phaseId: "public" }]);
  });

  it("publishes the configured hero presentation with a static fallback", () => {
    expect(projectPublicSettings({ heroDisplayMode: "gallery" }).heroDisplayMode).toBe("gallery");
    expect(projectPublicSettings({ heroDisplayMode: "unsupported" }).heroDisplayMode).toBe("static");
  });
});
