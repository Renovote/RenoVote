import type { SampleAssetKey } from "./demo-assets";

type PlannedPhoto = {
  assetKey: SampleAssetKey;
  caption: string;
};

/**
 * Canonical visual story for the bundled renovation demo.
 *
 * A source image has exactly one role: task progress, idea, product, vendor,
 * or marketing. A before/after pair must hold its room, camera direction,
 * focal length, and daylight steady. The `ready` flag prevents an unfinished
 * task from quietly borrowing a photo from another story.
 */
export const DEMO_TASK_PHOTO_PLAN: ReadonlyArray<{
  taskName: string;
  roomName: string;
  viewpoint: string;
  ready: boolean;
  before?: PlannedPhoto;
  after?: PlannedPhoto;
}> = [
  {
    taskName: "Remove Cabinets, Countertops, and Appliances", roomName: "Kitchen", viewpoint: "wide view toward kitchen window", ready: true,
    before: { assetKey: "taskFinishBefore", caption: "Original kitchen with old cabinets, countertops, and appliances" },
    after: { assetKey: "taskFinishAfter", caption: "Old cabinets, countertops, and appliances removed; kitchen cleared" },
  },
  {
    taskName: "Place Cabinets and Repair Walls", roomName: "Kitchen", viewpoint: "diagonal wide view toward kitchen utility wall", ready: true,
    before: { assetKey: "taskPrepBefore", caption: "Cleared kitchen with walls needing repair after removal" },
    after: { assetKey: "taskPrepAfter", caption: "Repaired walls and new oak cabinets installed; no countertops or appliances" },
  },
  {
    taskName: "Install Countertops and Backsplash", roomName: "Kitchen", viewpoint: "wide view toward range wall", ready: true,
    before: { assetKey: "taskCabinetryBefore", caption: "Oak cabinets in place before countertop and backsplash installation" },
    after: { assetKey: "taskCabinetryAfter", caption: "Planned outcome: quartz countertops and ivory backsplash installed; appliances absent" },
  },
  {
    taskName: "Install Appliances", roomName: "Kitchen", viewpoint: "wide view toward finished kitchen", ready: true,
    before: { assetKey: "taskStylingBefore", caption: "Finished cabinets, countertops, and backsplash with empty appliance bays" },
    after: { assetKey: "taskStylingAfter", caption: "Planned outcome: range, refrigerator, and dishwasher installed in the completed kitchen" },
  },
];

/** Concept imagery is deliberately separate from construction documentation. */
export const DEMO_IDEA_PHOTO_PLAN: ReadonlyArray<{
  ideaTitle: string;
  assetKey: SampleAssetKey;
  role: "idea";
}> = [
  { ideaTitle: "Kitchen Demolition Plan", assetKey: "ideaSalvagePlan", role: "idea" },
  { ideaTitle: "Handmade Backsplash Tile", assetKey: "ideaBacksplashSelection", role: "idea" },
];
