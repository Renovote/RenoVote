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
    before: { assetKey: "taskDemolitionBefore", caption: "Original kitchen with old cabinets, countertops, and appliances" },
    after: { assetKey: "taskDemolitionAfter", caption: "Kitchen opened to framing after demolition" },
  },
  {
    taskName: "Place Cabinets and Repair Walls", roomName: "Kitchen", viewpoint: "diagonal wide view toward kitchen utility wall", ready: true,
    before: { assetKey: "taskRoughBefore", caption: "Demolition in progress with the former island and wall framing exposed" },
    after: { assetKey: "taskRoughAfter", caption: "Walls repaired and utilities roughed in, ready for cabinet installation" },
  },
  {
    taskName: "Install Countertops and Backsplash", roomName: "Kitchen", viewpoint: "wide view toward range wall", ready: true,
    before: { assetKey: "taskCountertopsBefore", caption: "White shaker cabinets and oak island installed, with open cabinet tops and bare backsplash walls; range bay empty" },
    after: { assetKey: "taskCountertopsAfter", caption: "Pale stone countertops, ivory tile backsplash, and sink installed; range bay remains empty" },
  },
  {
    taskName: "Install Appliances", roomName: "Kitchen", viewpoint: "wide view toward finished kitchen", ready: true,
    before: { assetKey: "taskFinishBefore", caption: "New cabinetry, stone counters, and range installed before final styling" },
    after: { assetKey: "taskFinishAfter", caption: "Completed kitchen with appliances, open shelving, and final styling" },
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
];
