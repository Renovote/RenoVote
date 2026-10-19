import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { addressMemberships, addresses, costItems, featuredItems, floorplanAssets, floorplanRooms, ideas, phases, taskRooms, projectMembers, projects, projectVisibilitySettings, publishedVersions, tasks, vendors } from "@database/schema";
import { storage } from "../server/storage";
import { buildAddressScope, buildProjectScope } from "../server/rbac";
import { publishProjectVersion } from "../server/services/project-publish";
import { createDecision, setSlotIdeas } from "../server/services/decision-service";
import { openDecision, setWinner } from "../server/services/decision-rounds";
import { promoteDecision } from "../server/services/decision-promotion";
import { showcaseNotesSchema } from "../contracts/showcase";
import { SAMPLE_ASSETS, type SampleAssetKey } from "./demo-assets";

const asset = (key: SampleAssetKey) => `/assets/${SAMPLE_ASSETS[key].objectKey}`;

/**
 * The demo's second renovation: a bathroom in a different house, so the demo
 * shows more than one address and a project that is not a kitchen. Like the
 * kitchen it is a story in progress: planned and ordered, mid rough-in, tile
 * still to come, with one decision made and one still open for visitors.
 * Its photos are generated pictures of one imagined bathroom, in the order the work happens.
 */
export const COTTAGE_ADDRESS = {
  name: "Cedar Lane Cottage",
  street: "27 Cedar Lane",
  city: "Asheville",
  state: "NC",
  zipCode: "28801",
  country: "United States",
} as const;
export const COTTAGE_PROJECT = {
  name: "Cedar Lane Primary Bathroom",
  description: "Turning a cramped 1960s bath into a bright walk-in shower and a floating vanity. The plan is set and ordered, the old tub is out, and the plumbing is being moved before tile goes in.",
} as const;

interface Options {
  db: any;
  ownerUserId: string;
  collaboratorUserId: string;
  /** The shared showcase is public and published; a visitor's private copy is neither. */
  shared: boolean;
}

export async function seedDemoCottage({ db, ownerUserId, collaboratorUserId, shared }: Options): Promise<{ addressId: string; projectId: string }> {
  const [existing] = await db.select().from(addresses).where(and(eq(addresses.userId, ownerUserId), eq(addresses.name, COTTAGE_ADDRESS.name)));
  if (existing) {
    const [project] = await db.select().from(projects).where(eq(projects.addressId, existing.id));
    if (shared && project && !(await isPublished(db, project.id))) await publishProjectVersion(project.id, ownerUserId, "Bathroom progress update");
    return { addressId: existing.id, projectId: project?.id };
  }

  const now = new Date();
  const daysFromNow = (days: number) => {
    const date = new Date(now);
    date.setDate(date.getDate() + days);
    return sql`${date.toISOString().replace("T", " ").replace("Z", "")}`;
  };

  const addressId = randomUUID();
  const projectId = randomUUID();
  await db.insert(addresses).values({ id: addressId, userId: ownerUserId, ...COTTAGE_ADDRESS, isDefault: false, isPublic: shared, floorplanUrl: asset("cottageFloorplan") });
  await db.insert(projects).values({
    id: projectId, addressId, ownerId: ownerUserId, ...COTTAGE_PROJECT,
    contingencyPercent: "12", isDefault: true, isPublic: shared, useAddressFloorplan: true,
    featuredImageUrl: asset("cottageHero"), startingImageUrl: asset("cottageBefore"),
  });
  await db.insert(floorplanAssets).values({ id: randomUUID(), addressId, projectId, uploadedBy: ownerUserId, label: "Cottage floorplan", url: asset("cottageFloorplan") });
  await db.insert(addressMemberships).values([
    { id: randomUUID(), addressId, userId: ownerUserId, role: "owner", scope: buildAddressScope(addressId) },
    { id: randomUUID(), addressId, userId: collaboratorUserId, role: "collaborator", scope: buildAddressScope(addressId) },
  ]);
  await db.insert(projectMembers).values([
    { id: randomUUID(), projectId, userId: ownerUserId, role: "owner", scope: buildProjectScope(projectId) },
    { id: randomUUID(), projectId, userId: collaboratorUserId, role: "collaborator", scope: buildProjectScope(projectId) },
  ]);

  const phaseSamples = [
    { name: "Plan and order", description: "Settle the layout, choose materials and place the long-lead orders.", status: "completed", progress: 100, estimatedCost: "600", start: -40, end: -20 },
    { name: "Demo and rough-in", description: "Take out the old tub and vanity, then move the drain and update the plumbing before anything is closed up.", status: "in_progress", progress: 55, estimatedCost: "5200", start: -19, end: 10 },
    { name: "Tile and waterproofing", description: "Waterproof the shower, then tile the walls, niche and floor.", status: "pending", progress: 0, estimatedCost: "6800", start: 11, end: 35 },
    { name: "Fixtures and finish", description: "Set the vanity, toilet and fittings, then paint and trim.", status: "pending", progress: 0, estimatedCost: "4300", start: 36, end: 48 },
  ];
  const phaseIds: Record<string, string> = {};
  for (const [index, sample] of phaseSamples.entries()) {
    const id = randomUUID();
    phaseIds[sample.name] = id;
    await db.insert(phases).values({
      id, projectId, name: sample.name, description: sample.description, status: sample.status, progress: sample.progress,
      estimatedCost: sample.estimatedCost, order: index + 1, startDate: daysFromNow(sample.start), endDate: daysFromNow(sample.end), isPublic: true,
    });
  }

  const costSamples = [
    { phase: "Plan and order", category: "Design", description: "Layout drawing and fixture schedule", estimatedCost: "600", actualCost: "550" },
    { phase: "Demo and rough-in", category: "Plumbing", description: "Move the shower drain, new supply lines and valve", estimatedCost: "3400", actualCost: "1900" },
    { phase: "Demo and rough-in", category: "Disposal", description: "Dumpster for the cast-iron tub and old vanity", estimatedCost: "450", actualCost: "420" },
    { phase: "Tile and waterproofing", category: "Tile and setting materials", description: "Wall tile, hex floor tile, membrane, thinset and grout", estimatedCost: "3900", actualCost: "0" },
    { phase: "Tile and waterproofing", category: "Labor", description: "Tile setter, three days", estimatedCost: "2900", actualCost: "0" },
    { phase: "Fixtures and finish", category: "Vanity and fittings", description: "Floating vanity, faucet, shower set and toilet", estimatedCost: "3600", actualCost: "0" },
  ];
  for (const sample of costSamples) {
    await db.insert(costItems).values({ id: randomUUID(), phaseId: phaseIds[sample.phase], category: sample.category, description: sample.description, estimatedCost: sample.estimatedCost, actualCost: sample.actualCost });
  }

  const COVERS: Record<string, SampleAssetKey> = {
    "Measure and finalize the layout": "cottageTaskLayout",
    "Order tile, vanity and fixtures": "cottageTaskOrder",
    "Remove the old tub and vanity": "cottageTaskDemoAfter",
    "Move the drain and update the plumbing": "cottageTaskPlumbing",
  };
  const taskSamples = [
    { name: "Measure and finalize the layout", phase: "Plan and order", status: "completed", progress: 100, start: -40, end: -33, diy: true, savings: "400",
      description: "Measured the room twice and drew the new layout: a 36-inch walk-in shower where the tub was, and a floating vanity on the window wall." },
    { name: "Order tile, vanity and fixtures", phase: "Plan and order", status: "completed", progress: 100, start: -32, end: -20, diy: false, savings: "0",
      description: "The vanity has the longest lead time, so everything was ordered first and checked off as it arrived." },
    { name: "Remove the old tub and vanity", phase: "Demo and rough-in", status: "completed", progress: 100, start: -19, end: -12, diy: true, savings: "900",
      description: "The cast-iron tub came out in pieces. Walls were opened to the studs so the plumber could see everything." },
    { name: "Move the drain and update the plumbing", phase: "Demo and rough-in", status: "in_progress", progress: 60, start: -11, end: 10, diy: false, savings: "0",
      description: "The shower drain moves two feet. New supply lines and a pressure-balanced valve go in while the walls are open." },
    { name: "Frame the niche and hang backer board", phase: "Demo and rough-in", status: "pending", progress: 0, start: 6, end: 10, diy: true, savings: "500",
      description: "A recessed shelf at shoulder height, then cement backer board over the shower walls." },
    { name: "Waterproof the shower", phase: "Tile and waterproofing", status: "pending", progress: 0, start: 11, end: 16, diy: false, savings: "0",
      description: "Liquid membrane over every seam and corner, then a flood test before any tile goes on." },
    { name: "Tile the floor and shower", phase: "Tile and waterproofing", status: "pending", progress: 0, start: 17, end: 35, diy: false, savings: "0",
      description: "Wall tile first, then the floor, with the niche and a bench corner trimmed to match." },
    { name: "Install the vanity, toilet and fittings", phase: "Fixtures and finish", status: "pending", progress: 0, start: 36, end: 44, diy: true, savings: "700",
      description: "Set and level the vanity, connect the plumbing, then hang the mirror and light." },
    { name: "Paint and trim", phase: "Fixtures and finish", status: "pending", progress: 0, start: 44, end: 48, diy: true, savings: "350",
      description: "Mildew-resistant paint, new baseboard and a fresh door." },
  ];
  const taskIds: Record<string, string> = {};
  for (const sample of taskSamples) {
    const id = randomUUID();
    taskIds[sample.name] = id;
    await db.insert(tasks).values({
      id, projectId, phaseId: phaseIds[sample.phase], name: sample.name, description: sample.description, status: sample.status, progress: sample.progress,
      startDate: daysFromNow(sample.start), endDate: daysFromNow(sample.end), isDiy: sample.diy, diySavings: sample.savings, isPublic: true,
      featuredPhotoUrl: COVERS[sample.name] ? asset(COVERS[sample.name]) : null,
    });
  }

  // The photos of the work so far, in the order it happened.
  const gallery: Array<{ task: string; photo: SampleAssetKey; caption: string; type?: "before" | "after" }> = [
    { task: "Measure and finalize the layout", photo: "cottageTaskLayout", caption: "Tape across the alcove and the plan sketched beside it." },
    { task: "Order tile, vanity and fixtures", photo: "cottageTaskOrder", caption: "The first deliveries, stacked in the hall." },
    { task: "Remove the old tub and vanity", photo: "cottageBefore", caption: "Before: the original 1960s bathroom.", type: "before" },
    { task: "Remove the old tub and vanity", photo: "cottageTaskDemoTub", caption: "The cast-iron tub came out in pieces." },
    { task: "Remove the old tub and vanity", photo: "cottageTaskDemoAfter", caption: "After: down to the studs.", type: "after" },
    { task: "Move the drain and update the plumbing", photo: "cottageTaskDemoAfter", caption: "Before: the old drain location, capped.", type: "before" },
    { task: "Move the drain and update the plumbing", photo: "cottageTaskPlumbing", caption: "New drain and supply lines, two feet from the old position." },
  ];
  const photoCount: Record<string, number> = {};
  for (const entry of gallery) {
    const order = photoCount[entry.task] ?? 0;
    photoCount[entry.task] = order + 1;
    await storage.createTaskPhoto({ taskId: taskIds[entry.task], photoUrl: asset(entry.photo), caption: entry.caption, photoType: entry.type ?? null, order });
  }

  // The bathroom on the floorplan, upper left of the house (positions are percentages of the image).
  const bathRoomId = randomUUID();
  await db.insert(floorplanRooms).values({
    id: bathRoomId, addressId, projectId: null, name: "Bathroom", x: "38.00", y: "26.00", color: "#14b8a6",
    polygon: [{ x: 29.5, y: 12 }, { x: 46, y: 12 }, { x: 46, y: 41 }, { x: 29.5, y: 41 }], phaseId: phaseIds["Demo and rough-in"],
  });
  for (const taskId of Object.values(taskIds)) await db.insert(taskRooms).values({ id: randomUUID(), taskId, roomId: bathRoomId });

  await db.insert(vendors).values({
    id: randomUUID(), userId: ownerUserId, projectId, businessName: "Blue Ridge Plumbing", contactName: "Dana Whitaker",
    email: "service@blueridgeplumbing.example.com", phone: "555-0142", website: "https://blueridgeplumbing.example.com", logoUrl: asset("cottageVendorBlueRidge"),
    description: "Licensed residential plumbers: drain relocation, supply lines and shower valves.", showPricePublic: true,
  });

  const tileCategory = await storage.createCategory({ projectId, name: "Tile", sortOrder: 0, createdById: ownerUserId });
  const vanityCategory = await storage.createCategory({ projectId, name: "Vanity", sortOrder: 1, createdById: ownerUserId });
  const fixtureCategory = await storage.createCategory({ projectId, name: "Fixtures", sortOrder: 2, createdById: ownerUserId });

  const makeIdea = async (input: { title: string; description: string; estimatedCost: string; categoryId: string; image: SampleAssetKey; product: SampleAssetKey; item: { name: string; description: string; retailer: string; price: string; status: string; leadTimeDays?: number } }) => {
    const id = randomUUID();
    await db.insert(ideas).values({
      id, projectId, title: input.title, description: input.description, estimatedCost: input.estimatedCost,
      imageUrls: [asset(input.image)], isPublic: true, createdById: ownerUserId,
    });
    await storage.setIdeaCategories(id, [input.categoryId]);
    await db.insert(featuredItems).values({
      id: randomUUID(), ideaId: id, name: input.item.name, description: input.item.description, imageUrl: asset(input.product), retailerName: input.item.retailer,
      observedPrice: input.item.price, purchaseStatus: input.item.status, leadTimeDays: input.item.leadTimeDays ?? null, currency: "USD", isPublic: true,
    });
    return id;
  };

  const zellige = await makeIdea({ title: "Green zellige shower tile", description: "Glossy, hand-finished green tile that shifts shade with the light. Pricier, and every sheet is a little different.", estimatedCost: "2600", categoryId: tileCategory.id, image: "cottageIdeaZellige", product: "cottageProductZellige",
    item: { name: "Sage zellige 4x4 tile", description: "Handmade glazed tile, sold by the square foot.", retailer: "Fieldstone Tile Co.", price: "24.00", status: "chosen", leadTimeDays: 21 } });
  const subway = await makeIdea({ title: "White subway shower tile", description: "The plain, inexpensive option: white 3x6 tile in a running bond. Hard to get wrong.", estimatedCost: "1100", categoryId: tileCategory.id, image: "cottageIdeaSubway", product: "cottageProductSubway",
    item: { name: "Gloss white 3x6 tile", description: "Classic ceramic subway tile.", retailer: "Fieldstone Tile Co.", price: "3.80", status: "considering" } });
  await makeIdea({ title: "Warm white hex floor tile", description: "Small hexagons give a wet floor grip and hide grout lines. Matte finish, warm white.", estimatedCost: "900", categoryId: tileCategory.id, image: "cottageIdeaHexFloor", product: "cottageProductHex",
    item: { name: "Matte porcelain hex tile", description: "Through-body porcelain mosaic sheets.", retailer: "Fieldstone Tile Co.", price: "9.50", status: "chosen", leadTimeDays: 14 } });
  const floating = await makeIdea({ title: "Floating oak vanity", description: "A 36-inch wall-hung vanity in white oak. Keeps the floor visible, which makes a small room feel bigger.", estimatedCost: "1700", categoryId: vanityCategory.id, image: "cottageIdeaFloatingVanity", product: "cottageProductFloatingVanity",
    item: { name: "36-inch wall-hung oak vanity", description: "Two drawers, integrated ceramic sink.", retailer: "Alder & Oak Millwork", price: "1650.00", status: "considering", leadTimeDays: 35 } });
  const walnut = await makeIdea({ title: "Freestanding walnut vanity", description: "A traditional furniture-style vanity on legs, with a closed lower shelf for towels.", estimatedCost: "1400", categoryId: vanityCategory.id, image: "cottageIdeaWalnutVanity", product: "cottageProductWalnutVanity",
    item: { name: "36-inch walnut vanity", description: "Two doors and a shelf, stone top.", retailer: "Alder & Oak Millwork", price: "1380.00", status: "considering", leadTimeDays: 28 } });
  const brass = await makeIdea({ title: "Brushed brass fittings", description: "Faucet, shower set and towel bars in one brushed brass finish, so nothing clashes.", estimatedCost: "1250", categoryId: fixtureCategory.id, image: "cottageIdeaBrassFittings", product: "cottageProductBrassSet",
    item: { name: "Brushed brass bath set", description: "Faucet, pressure-balanced shower trim and two towel bars.", retailer: "Hartwell Building Supply", price: "1190.00", status: "considering", leadTimeDays: 10 } });

  await storage.setIdeaScore(zellige, ownerUserId, 9);
  await storage.setIdeaScore(zellige, collaboratorUserId, 8);
  await storage.setIdeaScore(subway, ownerUserId, 6);
  await storage.setIdeaScore(subway, collaboratorUserId, 7);
  await storage.setIdeaScore(floating, ownerUserId, 8);
  await storage.setIdeaScore(walnut, ownerUserId, 6);
  await storage.setIdeaScore(brass, ownerUserId, 8);

  // A finished decision: both tiles considered, one chosen, then attached to its task.
  const tileDecision = await createDecision(projectId, ownerUserId, { title: "Shower tile", description: "Green zellige or plain white subway for the shower walls." });
  const tileSlot = (await setSlotIdeas(tileDecision.id, tileDecision.slots[0].id, ownerUserId, { ideaIds: [zellige, subway] })).decision.slots[0];
  const tileWinner = tileSlot.candidates.find((candidate: any) => candidate.ideaId === zellige)!;
  await setWinner(tileDecision.id, ownerUserId, { slotIdeaIds: [tileWinner.id], reason: "Both of us rated it highest, and the extra cost fits inside the contingency." });
  await promoteDecision(tileDecision.id, ownerUserId, { taskId: taskIds["Tile the floor and shower"] });

  // Still open, so a visitor can rate the two vanities and see how a vote works.
  const vanityDecision = await createDecision(projectId, ownerUserId, { title: "Which vanity?", description: "Floating oak or freestanding walnut? Rate both from 1 to 10.", slots: [{ name: "Vanity" }] });
  await setSlotIdeas(vanityDecision.id, vanityDecision.slots[0].id, ownerUserId, { ideaIds: [floating, walnut] });
  await openDecision(vanityDecision.id, ownerUserId);

  const note = (id: string, anchor: string, text: string, style: string, attachment: string, font: string, size: string, x: number, y: number) =>
    ({ id, anchor, text, isPublic: true, style, attachment, font, size, x, y });
  const notes = showcaseNotesSchema.parse([
    note("cottage-note-hero", "section:hero", "Small room, big plan. The shower is going where the tub was.", "sage", "tape", "handwritten", "medium", 70, 16),
    note("cottage-note-zellige", `card:${zellige}`, "Won the vote. Order the extra box in case of breakage.", "butter", "pin", "handwritten", "small", 76, 12),
    note("cottage-note-vanity", `card:${floating}`, "Still deciding. Try rating the two vanities.", "rose", "magnet", "sans", "small", 74, 10),
  ]);
  await db.update(projects).set({ showcaseCopy: { notes } }).where(eq(projects.id, projectId));

  await db.insert(projectVisibilitySettings).values({
    id: randomUUID(), projectId, defaultNewItemsPublic: false,
    showPricesPublic: true, showProgressPublic: true, showDatesPublic: true, showPhasesPublic: true, showTasksPublic: true,
    showIdeasPublic: true, showVendorsPublic: true, showCostItemsPublic: true, showFloorplanPublic: true, showFooterPublic: true,
    heroDisplayMode: "gallery",
  });

  if (shared) await publishProjectVersion(projectId, ownerUserId, "Bathroom progress update");
  return { addressId, projectId };
}

async function isPublished(db: any, projectId: string): Promise<boolean> {
  const [row] = await db.select({ id: publishedVersions.id }).from(publishedVersions)
    .where(and(eq(publishedVersions.projectId, projectId), eq(publishedVersions.isLatestPublished, true))).limit(1);
  return Boolean(row);
}
