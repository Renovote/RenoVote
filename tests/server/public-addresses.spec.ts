import { describe, it, expect } from "vitest";
import { groupPublicAddresses, type PublicAddressRow } from "../../server/services/public-addresses";

describe("public address projection", () => {
  it("groups only published public projects and allowlists public snapshot visuals", () => {
    const row: PublicAddressRow = { id: "one", addressId: "place", addressName: "Heritage Loft", city: "Portland", state: "OR", addressIsPublic: true, name: "Kitchen", description: "Public copy", isPublic: true, isLatestPublished: true,
      phases: [{ id: "phase", isPublic: true }], tasks: [{ id: "task", isPublic: true }],
      ideas: [{ isPublic: false, imageUrls: ["secret.jpg"] }, { isPublic: true, imageUrls: ["public.jpg"], budget: 100 }],
      projectSnapshot: { id: "one", name: "Kitchen", description: "Public copy", isPublic: true, featuredImageUrl: "featured.jpg" },
      visibilitySettings: {}, phaseOverrides: [], taskOverrides: [], ideaOverrides: [] };
    const result = groupPublicAddresses([row, { ...row, id: "two", projectSnapshot: { ...(row.projectSnapshot as object), id: "two" } }, { ...row, id: "private", isPublic: false }, { ...row, addressId: "hidden", isLatestPublished: false }]);
    expect(result).toEqual([{ id: "place", name: "Heritage Loft", street: null, city: "Portland", state: "OR", zipCode: null, country: null, projects: [
      { id: "one", name: "Kitchen", description: "Public copy", imageUrl: "featured.jpg", highlights: [{ key: "phases", label: "Phase", value: "1" }, { key: "tasks", label: "Task", value: "1" }, { key: "ideas", label: "Idea", value: "1" }] },
      { id: "two", name: "Kitchen", description: "Public copy", imageUrl: "featured.jpg", highlights: [{ key: "phases", label: "Phase", value: "1" }, { key: "tasks", label: "Task", value: "1" }, { key: "ideas", label: "Idea", value: "1" }] },
    ] }]);
    expect(groupPublicAddresses([{ ...row, ideas: null }])[0].projects[0].imageUrl).toBe("featured.jpg");
    expect(groupPublicAddresses([{ ...row, projectSnapshot: null }, { ...row, addressId: null }])[0].projects[0].imageUrl).toBeNull();
  });

  it("shares a property while redacting selected location fields", () => {
    const row: PublicAddressRow = { id: "one", addressId: "place", addressName: "My Home", street: "1 Secret St", city: "Portland", state: "OR", zipCode: "97201", country: "US", addressIsPublic: true,
      showNamePublic: false, showStreetPublic: false, showCityPublic: true, showStatePublic: false, showZipCodePublic: false, showCountryPublic: false,
      name: "Kitchen", description: null, isPublic: true, isLatestPublished: true, phases: [], tasks: [], ideas: [], visibilitySettings: {}, phaseOverrides: [], taskOverrides: [], ideaOverrides: [] };
    expect(groupPublicAddresses([row])[0]).toMatchObject({ name: null, street: null, city: "Portland", state: null, zipCode: null, country: null });
  });

  it("accepts SQLite snapshot booleans when selecting a public image", () => {
    const row: PublicAddressRow = { id: "one", addressId: "place", addressName: "Heritage Loft", city: "Portland", state: "OR", addressIsPublic: true, name: "Kitchen", description: null, isPublic: true, isLatestPublished: true,
      phases: [], tasks: [], ideas: JSON.stringify([{ isPublic: 1, imageUrls: ["/assets/kitchen.jpg"] }]),
      projectSnapshot: JSON.stringify({ id: "one", name: "Kitchen", isPublic: 1, featuredImageUrl: "/assets/featured-kitchen.jpg" }),
      visibilitySettings: {}, phaseOverrides: [], taskOverrides: [], ideaOverrides: [] };
    expect(groupPublicAddresses([row])[0].projects[0].imageUrl).toBe("/assets/featured-kitchen.jpg");
  });
});
