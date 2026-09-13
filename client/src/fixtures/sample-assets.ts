/** Public object keys used by the fixture-mode UI and sample presentation. */
export const SAMPLE_ASSET_OBJECT_KEYS = {
  marketingHero: "marketing/hero.png",
  floorplanBlueprint: "designs/floorplan-blueprint.png",
  ideaKitchen: "ideas/kitchen.png",
  ideaBathroom: "ideas/bathroom.png",
  ideaLivingRoom: "ideas/living-room.png",
  floorplanLoft: "floorplans/heritage-loft.png",
  taskLayoutSketch: "tasks/layout-sketch.png",
  taskElectrical: "tasks/electrical-progress.png",
  ideaBacksplash: "ideas/backsplash.png",
  ideaBanquette: "ideas/banquette.png",
  vendorArtisanLogo: "vendors/artisan-logo.png",
  vendorLightingLogo: "vendors/lighting-logo.png",
} as const;

export type SampleAssetKey = keyof typeof SAMPLE_ASSET_OBJECT_KEYS;
