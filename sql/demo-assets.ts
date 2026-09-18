export const SAMPLE_ASSETS = {
  productSmoothwall: { objectKey: "images/product-smoothwall-repair-kit.png", contentType: "image/png" },
  productAppliancePackage: { objectKey: "images/product-appliance-package.png", contentType: "image/png" },
  vendorClearSite: { objectKey: "images/ClearSite_Demolition_logo.jpeg", contentType: "image/jpeg" },
  vendorNorthline: { objectKey: "images/Northline_Kitchens_logo.jpeg", contentType: "image/jpeg" },
  productMultiTool: { objectKey: "images/product-salvage-multitool.png", contentType: "image/png" },
  productOakCabinet: { objectKey: "images/product-oak-cabinet.png", contentType: "image/png" },
  productCountertop: { objectKey: "images/product-limestone-counter.png", contentType: "image/png" },
  productIvoryTile: { objectKey: "images/product-ivory-tile.png", contentType: "image/png" },
  productReusedSink: { objectKey: "images/salvaged-harbor-sink.png", contentType: "image/png" },
  marketingHero: {
    objectKey: "images/project-feature-image.png",
    contentType: "image/png",
  },
  floorplanBlueprint: {
    objectKey: "images/floorplan.png",
    contentType: "image/png",
  },
  taskDemolitionBefore: { objectKey: "images/project-start.png", contentType: "image/png" },
  taskDemolitionAfter: { objectKey: "images/demo-clean.png", contentType: "image/png" },
  taskRoughBefore: { objectKey: "images/demo-mid.png", contentType: "image/png" },
  taskRoughAfter: { objectKey: "images/demo-finish.png", contentType: "image/png" },
  taskFinishBefore: { objectKey: "images/project-finished-2.png", contentType: "image/png" },
  taskFinishAfter: { objectKey: "images/projec-finished.png", contentType: "image/png" },
  taskCountertopsBefore: { objectKey: "images/countertops-backsplash-before.png", contentType: "image/png" },
  taskCountertopsAfter: { objectKey: "images/countertops-backsplash-after.png", contentType: "image/png" },
  ideaDemolitionPlan: { objectKey: "images/idea-kitchen-demolition-plan.png", contentType: "image/png" },
  ideaBacksplashTile: { objectKey: "images/idea-handmade-backsplash-tile.png", contentType: "image/png" },
  ideaApplianceSelection: { objectKey: "images/idea-appliance-selection.png", contentType: "image/png" },
  ideaCabinetLayoutWallRepair: { objectKey: "images/idea-cabinet-layout-wall-repair.png", contentType: "image/png" },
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
