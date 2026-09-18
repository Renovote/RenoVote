import type { SampleAssetKey } from "./demo-assets";

type PlannedPhoto = {
  assetKey: SampleAssetKey;
  caption: string;
};

/**
 * Canonical visual story for the bundled renovation demo.
 *
 * Start with the original room, then show one result per task in order.
 * Task galleries can contain additional photos; these are the featured frames.
 */
export const DEMO_PROJECT_START_PHOTO: PlannedPhoto = {
  assetKey: "taskDemolitionBefore",
  caption: "Original kitchen with old cabinets, countertops, and appliances",
};

export const DEMO_TASK_PHOTO_PLAN: ReadonlyArray<{
  taskName: string;
  roomName: string;
  viewpoint: string;
  photo: PlannedPhoto;
}> = [
  {
    taskName: "Remove Cabinets, Countertops, and Appliances", roomName: "Kitchen", viewpoint: "wide view toward kitchen window",
    photo: { assetKey: "taskDemolitionAfter", caption: "Kitchen opened to framing after demolition" },
  },
  {
    taskName: "Place Cabinets and Repair Walls", roomName: "Kitchen", viewpoint: "wide view toward range wall",
    photo: { assetKey: "taskCountertopsBefore", caption: "Walls repaired, white shaker cabinets and oak island installed, ready for countertops" },
  },
  {
    taskName: "Install Countertops and Backsplash", roomName: "Kitchen", viewpoint: "wide view toward range wall",
    photo: { assetKey: "taskCountertopsAfter", caption: "Pale stone countertops, ivory tile backsplash, and sink installed; range bay remains empty" },
  },
  {
    taskName: "Install Appliances", roomName: "Kitchen", viewpoint: "wide view toward finished kitchen",
    photo: { assetKey: "taskFinishAfter", caption: "Completed kitchen with appliances, open shelving, and final styling" },
  },
];

/** Concept imagery is deliberately separate from construction documentation. */
export const DEMO_IDEA_PHOTO_PLAN: ReadonlyArray<{
  ideaTitle: string;
  assetKey: SampleAssetKey;
  role: "idea";
}> = [
  { ideaTitle: "Kitchen Demolition Plan", assetKey: "ideaDemolitionPlan", role: "idea" },
  { ideaTitle: "Handmade Backsplash Tile", assetKey: "ideaBacksplashTile", role: "idea" },
  { ideaTitle: "Appliance Selection", assetKey: "ideaApplianceSelection", role: "idea" },
  { ideaTitle: "Cabinet Layout and Wall Repair", assetKey: "ideaCabinetLayoutWallRepair", role: "idea" },
];
