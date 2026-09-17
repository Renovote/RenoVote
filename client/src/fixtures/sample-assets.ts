/** Public object keys used by the fixture-mode UI and sample presentation. */
export const SAMPLE_ASSET_OBJECT_KEYS = {
  marketingHero: "images/project-feature-image.png",
  floorplanBlueprint: "images/floorplan.png",
  ideaKitchen: "images/projec-finished.png",
  ideaBathroom: "images/demo-finish.png",
  ideaLivingRoom: "images/project-finished-2.png",
  floorplanLoft: "images/floorplan.png",
  taskLayoutSketch: "images/demo-mid.png",
  taskElectrical: "images/demo-finish.png",
  ideaBacksplash: "images/product-ivory-tile.png",
  ideaBanquette: "images/project-finished-2.png",
  vendorClearSiteLogo: "images/ClearSite_Demolition_logo.jpeg",
  vendorNorthlineLogo: "images/Northline_Kitchens_logo.jpeg",
} as const;

export type SampleAssetKey = keyof typeof SAMPLE_ASSET_OBJECT_KEYS;
