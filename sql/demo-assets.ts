export const SAMPLE_ASSETS = {
  marketingHero: {
    objectKey: "marketing/hero.png",
    contentType: "image/png",
  },
  floorplanBlueprint: {
    objectKey: "designs/floorplan-blueprint.png",
    contentType: "image/png",
  },
  ideaKitchen: {
    objectKey: "ideas/kitchen.png",
    contentType: "image/png",
  },
  ideaBathroom: {
    objectKey: "ideas/bathroom.png",
    contentType: "image/png",
  },
  ideaLivingRoom: {
    objectKey: "ideas/living-room.png",
    contentType: "image/png",
  },
  ideaSalvagePlan: { objectKey: "ideas/salvage-plan.png", contentType: "image/png" },
  ideaBacksplashSelection: { objectKey: "ideas/backsplash-selection.png", contentType: "image/png" },
  taskFinishBefore: { objectKey: "tasks/finish-before.png", contentType: "image/png" },
  taskFinishAfter: { objectKey: "tasks/finish-after.png", contentType: "image/png" },
  taskPrepBefore: { objectKey: "tasks/prep-before.png", contentType: "image/png" },
  taskPrepAfter: { objectKey: "tasks/prep-after.png", contentType: "image/png" },
  taskCabinetryBefore: { objectKey: "tasks/cabinetry-before.png", contentType: "image/png" },
  taskCabinetryAfter: { objectKey: "tasks/cabinetry-after.png", contentType: "image/png" },
  taskStylingBefore: { objectKey: "tasks/styling-before.png", contentType: "image/png" },
  taskStylingAfter: { objectKey: "tasks/styling-after.png", contentType: "image/png" },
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
