import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { costItems, featuredItems, floorplanAssets, floorplanRooms, ideas, phases, projects, tasks, users } from "@database/schema";
import { storage } from "./storage";
import { publishProjectVersion } from "./services/project-publish";
import { createDecision, setSlotIdeas } from "./services/decision-service";
import { openDecision, setWinner } from "./services/decision-rounds";
import { promoteDecision } from "./services/decision-promotion";
import { SAMPLE_ASSETS, type SampleAssetKey } from "../sql/demo-assets";
import { isDemoProfile } from "./config/runtime";

/**
 * The practice address every new account starts with.
 *
 * This is teaching material, not demo content: each phase, task, idea and
 * decision says what it is and where to look next, and the whole thing lives on
 * its own address so deleting that address removes all of it. The demo accounts
 * keep their own, richer sample renovation (see seedSampleProjectContent).
 *
 * Every date is counted from the day the account is created, so the first phase
 * is always under way. The story the pictures tell: the old kitchen has been
 * taken out (done, with before and after photos), the plan is being made (now),
 * and the build and finish are still ahead.
 */
export const EXAMPLE_ADDRESS_NAME = "Example Address";
export const EXAMPLE_PROJECT_NAME = "Example: Kitchen Refresh";

const asset = (key: SampleAssetKey) => `/assets/${SAMPLE_ASSETS[key].objectKey}`;

interface ExampleOptions {
  db: any;
  userId: string;
}

export async function seedExampleAddress({ db, userId }: ExampleOptions): Promise<{ addressId: string; projectId: string }> {
  const now = new Date();
  const daysFromNow = (days: number) => {
    const date = new Date(now);
    date.setDate(date.getDate() + days);
    // Same timezone-free SQL timestamp the demo seed writes (see sampleProjectContent.ts).
    return sql`${date.toISOString().replace("T", " ").replace("Z", "")}`;
  };

  const address = await storage.createAddress({
    userId,
    name: EXAMPLE_ADDRESS_NAME,
    street: "1 Example Street",
    city: "Anytown",
    state: "ST",
    zipCode: "00000",
    country: "United States",
    floorplanUrl: asset("exampleFloorplan"),
    isDefault: true,
    isPublic: true,
  });
  await db.insert(floorplanAssets).values({ id: randomUUID(), addressId: address.id, uploadedBy: userId, label: "Example floorplan", url: asset("exampleFloorplan") });

  const project = await storage.createProject({
    addressId: address.id,
    name: EXAMPLE_PROJECT_NAME,
    description:
      "A practice project that shows how RenoVote fits together. Look around and try things. When you are ready, delete this whole address and add your own.",
    ownerId: userId,
  });
  // Public so the showcase is there to look at, and flagged so it never uses up a plan's project or showcase allowance.
  await db.update(projects).set({
    contingencyPercent: "10",
    isPublic: true,
    isExample: true,
    useAddressFloorplan: true,
    featuredImageUrl: asset("exampleKitchenHero"),
    startingImageUrl: asset("exampleKitchenBefore"),
  }).where(eq(projects.id, project.id));

  // Phases and what they cost.
  const phaseIds: Record<string, string> = {};
  // The budget screen adds a phase's own estimate to its cost items' estimates. The example keeps its numbers on the
  // cost items below, so the phase estimates are left at zero; setting both counted every amount twice.
  const phaseSamples: Array<{ name: string; label?: string; description: string; status: string; progress: number; estimatedCost: string; start: number; end: number }> = [
    { name: "Demo", label: "Demo and prep", description: "The old cabinets and counters are out and the walls are patched and primed. Phases are the big stages of a project, and a finished one shows 100%.", status: "completed", progress: 100, estimatedCost: "0", start: -22, end: -9 },
    { name: "Plan", description: "You are here. This phase is where you choose what to do and what to buy, and today falls inside its dates.", status: "in_progress", progress: 40, estimatedCost: "0", start: -8, end: 10 },
    { name: "Build", description: "Each phase has its own tasks, budget and dates. The Projects page shows them side by side.", status: "pending", progress: 0, estimatedCost: "0", start: 11, end: 35 },
    { name: "Finish", description: "Mark a phase complete when its tasks are done and the progress bar fills itself in.", status: "pending", progress: 0, estimatedCost: "0", start: 36, end: 50 },
  ];
  for (const [index, sample] of phaseSamples.entries()) {
    const id = randomUUID();
    phaseIds[sample.name] = id;
    await db.insert(phases).values({
      id,
      projectId: project.id,
      name: sample.label ?? sample.name,
      description: sample.description,
      status: sample.status,
      progress: sample.progress,
      estimatedCost: sample.estimatedCost,
      order: index + 1,
      startDate: daysFromNow(sample.start),
      endDate: daysFromNow(sample.end),
      isPublic: true,
    });
  }

  const costSamples = [
    { phase: "Demo", category: "Disposal", description: "Dumpster rental for the old cabinets", estimatedCost: "200", actualCost: "180" },
    { phase: "Plan", category: "Design", description: "Measuring and drawing up the plan", estimatedCost: "300", actualCost: "0" },
    { phase: "Build", category: "Cabinetry", description: "White shaker cabinets and brass pulls", estimatedCost: "7500", actualCost: "0" },
    { phase: "Build", category: "Labor", description: "Installation", estimatedCost: "1500", actualCost: "0" },
    { phase: "Finish", category: "Backsplash", description: "Tile, grout and sealer", estimatedCost: "1800", actualCost: "0" },
  ];
  for (const sample of costSamples) {
    await db.insert(costItems).values({
      id: randomUUID(),
      phaseId: phaseIds[sample.phase],
      category: sample.category,
      description: sample.description,
      estimatedCost: sample.estimatedCost,
      actualCost: sample.actualCost,
    });
  }

  // The picture each task shows on its card.
  const COVERS: Record<string, SampleAssetKey> = {
    "Remove old cabinets": "exampleTaskDemoAfter",
    "Patch and prime walls": "exampleWallsPrimed",
    "Measure and mark layout": "exampleLayoutMarked",
  };

  // Tasks.
  const taskIds: Record<string, string> = {};
  const taskSamples = [
    { name: "Remove old cabinets", phase: "Demo", status: "completed", progress: 100, start: -20, end: -12, diy: true,
      description: "Done, and done yourself: the task is marked do-it-yourself with what that saved. Open it to see the before and after photos." },
    { name: "Patch and prime walls", phase: "Demo", status: "completed", progress: 100, start: -11, end: -9, diy: true,
      description: "Filled the old screw holes, sanded and primed. Every task keeps its own photo gallery, so the whole process is documented as you go." },
    { name: "Start here: what is a task?", phase: "Plan", status: "in_progress", progress: 50, start: -8, end: 2, diy: false,
      description: "A task is a piece of work with a date range and a status. Open a task to add photos, costs and the ideas it was chosen from. Change this one's status when you have read it." },
    { name: "Measure and mark layout", phase: "Plan", status: "in_progress", progress: 70, start: -5, end: 1, diy: true,
      description: "Photos do not have to be before and after. Add progress shots like these as you go, and they appear in the task and in the showcase gallery." },
    { name: "Order cabinets", phase: "Plan", status: "pending", progress: 0, start: 3, end: 10, diy: false,
      description: "The shaker cabinets won the \"Cabinet style\" decision and were added here. Open Ideas to see where an idea ends up once it is decided." },
    { name: "Install cabinets", phase: "Build", status: "pending", progress: 0, start: 14, end: 30, diy: false,
      description: "Tasks can be linked to the rooms on your floorplan, so you can see what is happening where." },
    { name: "Install backsplash", phase: "Finish", status: "pending", progress: 0, start: 38, end: 46, diy: false,
      description: "Not decided yet. Open Decisions and finish \"Which backsplash tile?\", then choose this task when you add the winner." },
  ];
  for (const sample of taskSamples) {
    const id = randomUUID();
    taskIds[sample.name] = id;
    await db.insert(tasks).values({
      id,
      projectId: project.id,
      phaseId: phaseIds[sample.phase],
      name: sample.name,
      description: sample.description,
      status: sample.status,
      progress: sample.progress,
      startDate: daysFromNow(sample.start),
      endDate: daysFromNow(sample.end),
      featuredPhotoUrl: COVERS[sample.name] ? asset(COVERS[sample.name]) : null,
      isDiy: sample.diy,
      diySavings: sample.diy ? "600" : "0",
      isPublic: true,
    });
  }
  // The photo gallery: the work done so far, in order. Only before and after are tagged; progress shots are not.
  const gallery: Array<{ task: string; photo: SampleAssetKey; caption: string; type?: "before" | "after" }> = [
    { task: "Remove old cabinets", photo: "exampleKitchenBefore", caption: "Before: honey-oak cabinets and laminate counters.", type: "before" },
    { task: "Remove old cabinets", photo: "exampleDemoProgress", caption: "Halfway: uppers down, lowers still in." },
    { task: "Remove old cabinets", photo: "exampleDemoDumpster", caption: "Everything went into the dumpster in one trip." },
    { task: "Remove old cabinets", photo: "exampleTaskDemoAfter", caption: "After: everything out and the plumbing capped.", type: "after" },
    { task: "Patch and prime walls", photo: "exampleTaskDemoAfter", caption: "Before: old cabinet outlines and screw holes.", type: "before" },
    { task: "Patch and prime walls", photo: "exampleWallsPrimed", caption: "After: patched, sanded and primed. Ready for cabinets.", type: "after" },
    { task: "Measure and mark layout", photo: "exampleLayoutSketch", caption: "The sketch behind the tape." },
    { task: "Measure and mark layout", photo: "exampleLayoutMarked", caption: "Blue tape shows where the cabinets will go." },
    { task: "Order cabinets", photo: "exampleCabinetSamples", caption: "Door samples arrived. White shaker won." },
    { task: "Install backsplash", photo: "exampleTileSamples", caption: "Tile samples side by side before the vote." },
  ];
  const photoCount: Record<string, number> = {};
  for (const entry of gallery) {
    const order = photoCount[entry.task] ?? 0;
    photoCount[entry.task] = order + 1;
    await storage.createTaskPhoto({ taskId: taskIds[entry.task], photoUrl: asset(entry.photo), caption: entry.caption, photoType: entry.type ?? null, order });
  }

  // The floorplan belongs to the address, so the room goes with it when the address is deleted.
  // Positions are percentages of the image: this is the kitchen drawn at its upper left.
  await db.insert(floorplanRooms).values({
    id: randomUUID(),
    addressId: address.id,
    projectId: null,
    name: "Kitchen",
    x: "34.00",
    y: "26.00",
    color: "#fb923c",
    polygon: [{ x: 22.6, y: 9.5 }, { x: 47, y: 9.5 }, { x: 47, y: 34 }, { x: 39.5, y: 34 }, { x: 39.5, y: 43 }, { x: 22.6, y: 43 }],
    phaseId: phaseIds.Build,
  });

  // A vendor, so the Vendors page has something to learn from.
  await storage.createVendor({
    userId,
    projectId: project.id,
    businessName: "Example Contractors",
    contactName: "Alex Example",
    email: "hello@example.com",
    phone: "555-0100",
    website: "https://example.com",
    logoUrl: asset("exampleVendorLogo"),
    description: "A sample vendor. Add the people you hire, their contact details and what they quoted.",
    showPricePublic: false,
  });

  // Ideas are your moodboard: options you have not committed to. Categories group them.
  const finishes = await storage.createCategory({ projectId: project.id, name: "Finishes", sortOrder: 0, createdById: userId });
  const cabinets = await storage.createCategory({ projectId: project.id, name: "Cabinets", sortOrder: 1, createdById: userId });

  const makeIdea = async (input: { title: string; description: string; image: SampleAssetKey; estimatedCost: string; categoryId: string; item: { name: string; retailer: string; price: string; leadTimeDays?: number } }) => {
    const id = randomUUID();
    await db.insert(ideas).values({
      id,
      projectId: project.id,
      title: input.title,
      description: input.description,
      estimatedCost: input.estimatedCost,
      imageUrls: [asset(input.image)],
      isPublic: true,
      createdById: userId,
    });
    await storage.setIdeaCategories(id, [input.categoryId]);
    await db.insert(featuredItems).values({
      id: randomUUID(),
      ideaId: id,
      name: input.item.name,
      description: "An example product. Add real ones with a link, a price and a lead time.",
      imageUrl: asset(input.image),
      retailerName: input.item.retailer,
      observedPrice: input.item.price,
      purchaseStatus: "considering",
      leadTimeDays: input.item.leadTimeDays ?? null,
      currency: "USD",
      isPublic: true,
    });
    return id;
  };

  const tileIdeas = [
    await makeIdea({
      title: "Handmade white tile",
      description: "Ideas are options. Rate each one from 1 to 10 using the Rate button, and add photos, prices and products.",
      image: "ideaBacksplashTile",
      estimatedCost: "1800",
      categoryId: finishes.id,
      item: { name: "White handmade 3x6 tile", retailer: "Example Tile Co.", price: "14.50" },
    }),
    await makeIdea({
      title: "Cream zellige tile",
      description: "Products on an idea show the price you saw. They never count toward your budget until you buy them.",
      image: "productIvoryTile",
      estimatedCost: "2300",
      categoryId: finishes.id,
      item: { name: "Cream zellige 4x4 tile", retailer: "Example Tile Co.", price: "21.00" },
    }),
    await makeIdea({
      title: "Classic subway tile",
      description: "The safe, inexpensive choice: plain white 3x6 tile in a simple running bond. Sometimes the plain option wins, and the vote makes that clear.",
      image: "exampleSubwayTile",
      estimatedCost: "900",
      categoryId: finishes.id,
      item: { name: "White subway 3x6 tile", retailer: "Example Tile Co.", price: "4.25" },
    }),
  ];

  const shaker = await makeIdea({
    title: "Shaker cabinets",
    description: "White shaker doors with brass pulls, the look in this project's cover photo. This idea won a decision, so it is attached to the \"Order cabinets\" task, and its product shows on the Purchases page with an order-by date.",
    image: "exampleShakerCabinets",
    estimatedCost: "7500",
    categoryId: cabinets.id,
    item: { name: "White shaker cabinet set", retailer: "Example Cabinets", price: "7200.00", leadTimeDays: 42 },
  });
  const flatPanel = await makeIdea({
    title: "Flat-panel oak cabinets",
    description: "A flatter, more modern look in oak. It lost the \"Cabinet style\" decision, but it stays on the Ideas page and the decision's history shows how the choice was made.",
    image: "ideaCabinetLayoutWallRepair",
    estimatedCost: "5900",
    categoryId: cabinets.id,
    item: { name: "Flat-panel oak cabinet set", retailer: "Example Cabinets", price: "5900.00", leadTimeDays: 28 },
  });
  await storage.setIdeaScore(shaker, userId, 9);
  await storage.setIdeaScore(flatPanel, userId, 6);

  // A finished decision, made the way you would: both options entered, one picked, then added to its task.
  const cabinetDecision = await createDecision(project.id, userId, {
    title: "Cabinet style",
    description: "A finished decision. Open it to see the options, the pick and the reason, which stay as the record of how this was chosen.",
  });
  const cabinetSlot = (await setSlotIdeas(cabinetDecision.id, cabinetDecision.slots[0].id, userId, { ideaIds: [shaker, flatPanel] })).decision.slots[0];
  const winner = cabinetSlot.candidates.find((candidate) => candidate.ideaId === shaker)!;
  await setWinner(cabinetDecision.id, userId, { slotIdeaIds: [winner.id], reason: "It matches the rest of the kitchen and the budget has room for it." });
  await promoteDecision(cabinetDecision.id, userId, { taskId: taskIds["Order cabinets"] });

  // A live one to try: with one person the rating round closes as soon as you submit.
  const tile = await createDecision(project.id, userId, {
    title: "Which backsplash tile?",
    description:
      "A decision is how an idea becomes a task. Open it, rate each tile from 1 to 10, then submit. If one clearly wins, it is decided. If not, you will shortlist and then make the final call. When it is decided, add the winner to the \"Install backsplash\" task.",
    slots: [{ name: "Tile" }],
  });
  await setSlotIdeas(tile.id, tile.slots[0].id, userId, { ideaIds: tileIdeas });
  await openDecision(tile.id, userId);

  // Publish it so the showcase page works straight away.
  await publishProjectVersion(project.id, userId, "Example project");

  await db.update(users).set({ exampleSeededAt: new Date() }).where(eq(users.id, userId));
  return { addressId: address.id, projectId: project.id };
}

/** True when the example has not been added for this person yet. */
export async function needsExampleAddress(db: any, userId: string): Promise<boolean> {
  const [row] = await db.select({ seededAt: users.exampleSeededAt }).from(users).where(eq(users.id, userId)).limit(1);
  return !!row && row.seededAt == null;
}

/**
 * Whether a person with no address yet should be given the practice address.
 * Never in the demo workspace: it has its own richer sample renovation, and a
 * second, teaching-sized project beside it would only muddy what it shows.
 */
export async function shouldSeedExampleAddress(db: any, userId: string): Promise<boolean> {
  return !isDemoProfile && (await needsExampleAddress(db, userId));
}
