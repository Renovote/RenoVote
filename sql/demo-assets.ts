export const SAMPLE_ASSETS = {
  marketingHero: {
    objectKey: "marketing/hero.png",
    relativePath: "generated_images/marketing-hero.png",
    contentType: "image/png",
  },
  floorplanBlueprint: {
    objectKey: "designs/floorplan-blueprint.png",
    relativePath: "generated_images/floorplan-blueprint.png",
    contentType: "image/png",
  },
  ideaKitchen: {
    objectKey: "ideas/kitchen.png",
    relativePath: "generated_images/idea-kitchen.png",
    contentType: "image/png",
  },
  ideaBathroom: {
    objectKey: "ideas/bathroom.png",
    relativePath: "generated_images/idea-bathroom.png",
    contentType: "image/png",
  },
  ideaLivingRoom: {
    objectKey: "ideas/living-room.png",
    relativePath: "generated_images/idea-living-room.png",
    contentType: "image/png",
  },
  ideaSalvagePlan: { objectKey: "ideas/salvage-plan.png", relativePath: "generated_images/idea-salvage-plan.png", contentType: "image/png" },
  ideaBacksplashSelection: { objectKey: "ideas/backsplash-selection.png", relativePath: "generated_images/idea-backsplash-selection.png", contentType: "image/png" },
  ideaRoughInPlan: { objectKey: "ideas/rough-in-plan.png", relativePath: "generated_images/idea-roughin-plan.png", contentType: "image/png" },
  taskDemoBefore: { objectKey: "tasks/demo-before.png", relativePath: "generated_images/task-demo-before.png", contentType: "image/png" },
  taskDemoAfter: { objectKey: "tasks/demo-after.png", relativePath: "generated_images/task-demo-after.png", contentType: "image/png" },
  taskPrepBefore: { objectKey: "tasks/prep-before.png", relativePath: "generated_images/task-prep-before.png", contentType: "image/png" },
  taskPrepAfter: { objectKey: "tasks/prep-after.png", relativePath: "generated_images/task-prep-after.png", contentType: "image/png" },
  taskFramingBefore: { objectKey: "tasks/framing-before.png", relativePath: "generated_images/task-framing-before.png", contentType: "image/png" },
  taskFramingAfter: { objectKey: "tasks/framing-after.png", relativePath: "generated_images/task-framing-after.png", contentType: "image/png" },
  taskRoughInBefore: { objectKey: "tasks/rough-in-before.png", relativePath: "generated_images/task-roughin-before.png", contentType: "image/png" },
  taskRoughInAfter: { objectKey: "tasks/rough-in-after.png", relativePath: "generated_images/task-roughin-after.png", contentType: "image/png" },
  taskCabinetryBefore: { objectKey: "tasks/cabinetry-before.png", relativePath: "generated_images/task-cabinetry-before.png", contentType: "image/png" },
  taskCabinetryAfter: { objectKey: "tasks/cabinetry-after.png", relativePath: "generated_images/task-cabinetry-after.png", contentType: "image/png" },
  taskStylingBefore: { objectKey: "tasks/styling-before.png", relativePath: "generated_images/task-styling-before.png", contentType: "image/png" },
  taskStylingAfter: { objectKey: "tasks/styling-after.png", relativePath: "generated_images/task-styling-after.png", contentType: "image/png" },
} as const;

export type SampleAssetKey = keyof typeof SAMPLE_ASSETS;

export function buildSampleAssetUrl(
  key: SampleAssetKey,
  baseUrl: string,
  prefix?: string,
): string {
  const { objectKey } = SAMPLE_ASSETS[key];
  const trimmedBase = baseUrl.replace(/\/$/, "");
  const normalizedPrefix =
    prefix?.replace(/^\/+/, "").replace(/\/+$/, "") ?? "";
  const prefixSegment = normalizedPrefix ? `/${normalizedPrefix}` : "";
  return `${trimmedBase}${prefixSegment}/${objectKey}`;
}
