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
