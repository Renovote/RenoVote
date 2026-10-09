/** Public object keys used by the fixture-mode UI and sample presentation. */
export const SAMPLE_ASSET_OBJECT_KEYS = {
  marketingHero: "images/project-feature-image.webp",
  floorplanBlueprint: "images/floorplan.webp",
  ideaKitchen: "images/projec-finished.webp",
  ideaBathroom: "images/demo-finish.webp",
  ideaLivingRoom: "images/project-finished-2.webp",
  floorplanLoft: "images/floorplan.webp",
  taskLayoutSketch: "images/demo-mid.webp",
  taskElectrical: "images/demo-finish.webp",
  ideaBacksplash: "images/product-ivory-tile.webp",
  ideaBanquette: "images/project-finished-2.webp",
  vendorClearSiteLogo: "images/ClearSite_Demolition_logo.webp",
  vendorNorthlineLogo: "images/Northline_Kitchens_logo.webp",
} as const;

export type SampleAssetKey = keyof typeof SAMPLE_ASSET_OBJECT_KEYS;
