/**
 * How the public demo presents itself: a real-looking home and project rather
 * than the "Sample City" stand-ins the local development seed uses. The demo
 * is shown to prospective customers and read by crawlers, so nothing in it
 * should read as filler.
 */
export const DEMO_ADDRESS = {
  name: "Maple Street House",
  street: "418 Maple Street",
  city: "Portland",
  state: "OR",
  zipCode: "97214",
  country: "United States",
} as const;

export const DEMO_PROJECT = {
  name: "Maple Street Kitchen Remodel",
  description: "A full kitchen remodel in a 1950s house: DIY demolition, new oak cabinets, quartz countertops and handmade tile. Demolition and cabinets are done, and the countertops and backsplash are going in now.",
} as const;

export const DEMO_SNAPSHOT = {
  label: "Kitchen progress update",
  description: "Demolition and cabinets are finished. Countertops, backsplash and appliances are next.",
} as const;
