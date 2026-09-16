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
    taskName: "Protect Site and Remove Old Finishes", roomName: "Kitchen", viewpoint: "wide view toward kitchen window", ready: true,
    before: { assetKey: "taskDemoBefore", caption: "Kitchen before careful finish removal" },
    after: { assetKey: "taskDemoAfter", caption: "Reusable finishes staged after careful removal" },
  },
  {
    taskName: "Clear and Prepare the Kitchen", roomName: "Kitchen", viewpoint: "diagonal wide view toward kitchen utility wall", ready: true,
    before: { assetKey: "taskPrepBefore", caption: "Reusable finishes staged before final clearing" },
    after: { assetKey: "taskPrepAfter", caption: "Cleared kitchen ready for rough-in" },
  },
  {
    taskName: "Adjust Framing and Openings", roomName: "Living Room", viewpoint: "wide view toward cased opening", ready: true,
    before: { assetKey: "taskFramingBefore", caption: "Living-room opening before framing changes" },
    after: { assetKey: "taskFramingAfter", caption: "Widened opening after framing changes" },
  },
  {
    taskName: "Run Electrical and Plumbing", roomName: "Kitchen", viewpoint: "wide view toward utility wall", ready: true,
    before: { assetKey: "taskRoughInBefore", caption: "Open kitchen walls before rough-in" },
    after: { assetKey: "taskRoughInAfter", caption: "Electrical and plumbing rough-in complete" },
  },
  {
    taskName: "Install Cabinetry and Tile", roomName: "Kitchen", viewpoint: "wide view toward range wall", ready: true,
    before: { assetKey: "taskCabinetryBefore", caption: "Kitchen before cabinetry and tile installation" },
    after: { assetKey: "taskCabinetryAfter", caption: "Cabinetry and tile installation complete" },
  },
  {
    taskName: "Paint, Fixtures, and Final Styling", roomName: "Primary Suite", viewpoint: "wide view toward bed wall", ready: true,
    before: { assetKey: "taskStylingBefore", caption: "Primary suite before paint, fixtures, and styling" },
    after: { assetKey: "taskStylingAfter", caption: "Primary suite after final styling" },
  },
];

/** Concept imagery is deliberately separate from construction documentation. */
export const DEMO_IDEA_PHOTO_PLAN: ReadonlyArray<{
  ideaTitle: string;
  assetKey: SampleAssetKey;
  role: "idea";
}> = [
  { ideaTitle: "Selective Demolition & Salvage Plan", assetKey: "ideaSalvagePlan", role: "idea" },
  { ideaTitle: "Handmade Backsplash Tile", assetKey: "ideaBacksplashSelection", role: "idea" },
  { ideaTitle: "Lighting & Fixture Rough-In Plan", assetKey: "ideaRoughInPlan", role: "idea" },
];
