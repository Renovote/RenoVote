export const SAMPLE_ASSETS = {
  productSmoothwall: { objectKey: "images/product-smoothwall-repair-kit.webp", contentType: "image/webp" },
  productAppliancePackage: { objectKey: "images/product-appliance-package.webp", contentType: "image/webp" },
  vendorClearSite: { objectKey: "images/ClearSite_Demolition_logo.webp", contentType: "image/webp" },
  vendorNorthline: { objectKey: "images/Northline_Kitchens_logo.webp", contentType: "image/webp" },
  productMultiTool: { objectKey: "images/product-salvage-multitool.webp", contentType: "image/webp" },
  productOakCabinet: { objectKey: "images/product-oak-cabinet.webp", contentType: "image/webp" },
  productCountertop: { objectKey: "images/product-limestone-counter.webp", contentType: "image/webp" },
  productIvoryTile: { objectKey: "images/product-ivory-tile.webp", contentType: "image/webp" },
  productReusedSink: { objectKey: "images/salvaged-harbor-sink.webp", contentType: "image/webp" },
  marketingHero: {
    objectKey: "images/project-feature-image.webp",
    contentType: "image/webp",
  },
  floorplanBlueprint: {
    objectKey: "images/floorplan.webp",
    contentType: "image/webp",
  },
  taskDemolitionBefore: { objectKey: "images/project-start.webp", contentType: "image/webp" },
  taskDemolitionAfter: { objectKey: "images/demo-clean.webp", contentType: "image/webp" },
  taskRoughBefore: { objectKey: "images/demo-mid.webp", contentType: "image/webp" },
  taskRoughAfter: { objectKey: "images/demo-finish.webp", contentType: "image/webp" },
  taskFinishBefore: { objectKey: "images/project-finished-2.webp", contentType: "image/webp" },
  taskFinishAfter: { objectKey: "images/projec-finished.webp", contentType: "image/webp" },
  taskCountertopsBefore: { objectKey: "images/countertops-backsplash-before.webp", contentType: "image/webp" },
  taskCountertopsAfter: { objectKey: "images/countertops-backsplash-after.webp", contentType: "image/webp" },
  ideaDemolitionPlan: { objectKey: "images/idea-kitchen-demolition-plan.webp", contentType: "image/webp" },
  ideaBacksplashTile: { objectKey: "images/idea-handmade-backsplash-tile.webp", contentType: "image/webp" },
  ideaApplianceSelection: { objectKey: "images/idea-appliance-selection.webp", contentType: "image/webp" },
  ideaCabinetLayoutWallRepair: { objectKey: "images/idea-cabinet-layout-wall-repair.webp", contentType: "image/webp" },
  // The practice project every new account starts with (server/exampleProject.ts).
  exampleKitchenHero: { objectKey: "images/example-kitchen-hero.webp", contentType: "image/webp" },
  exampleKitchenBefore: { objectKey: "images/example-kitchen-before.webp", contentType: "image/webp" },
  exampleTaskDemoAfter: { objectKey: "images/example-task-demo-after.webp", contentType: "image/webp" },
  exampleFloorplan: { objectKey: "images/example-floorplan.webp", contentType: "image/webp" },
  exampleSubwayTile: { objectKey: "images/example-idea-subway-tile.webp", contentType: "image/webp" },
  exampleShakerCabinets: { objectKey: "images/example-idea-shaker-cabinets.webp", contentType: "image/webp" },
  exampleVendorLogo: { objectKey: "images/example-vendor-logo.webp", contentType: "image/webp" },
  exampleDemoProgress: { objectKey: "images/example-demo-progress.webp", contentType: "image/webp" },
  exampleDemoDumpster: { objectKey: "images/example-demo-dumpster.webp", contentType: "image/webp" },
  exampleWallsPrimed: { objectKey: "images/example-walls-primed.webp", contentType: "image/webp" },
  exampleLayoutMarked: { objectKey: "images/example-layout-marked.webp", contentType: "image/webp" },
  exampleLayoutSketch: { objectKey: "images/example-layout-sketch.webp", contentType: "image/webp" },
  exampleCabinetSamples: { objectKey: "images/example-cabinet-door-samples.webp", contentType: "image/webp" },
  exampleTileSamples: { objectKey: "images/example-tile-samples.webp", contentType: "image/webp" },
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
