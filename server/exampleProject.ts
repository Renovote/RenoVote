import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { costItems, featuredItems, floorplanRooms, ideas, phases, projects, tasks, users } from "@database/schema";
import { storage } from "./storage";
import { publishProjectVersion } from "./services/project-publish";
import { decisionStorage } from "./decision-storage";
import { createDecision, setSlotIdeas } from "./services/decision-service";
import { openDecision } from "./services/decision-rounds";
import { SAMPLE_ASSETS, type SampleAssetKey } from "../sql/demo-assets";

/**
 * The practice address every new account starts with.
 *
 * This is teaching material, not demo content: each phase, task, idea and
 * decision says what it is and where to look next, and the whole thing lives on
 * its own address so deleting that address removes all of it. The demo accounts
 * keep their own, richer sample renovation (see seedSampleProjectContent).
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
    isDefault: true,
    isPublic: true,
  });

  const project = await storage.createProject({
    addressId: address.id,
    name: EXAMPLE_PROJECT_NAME,
    description:
      "A practice project that shows how RenoVote fits together. Look around and try things. When you are ready, delete this whole address and add your own.",
    ownerId: userId,
  });
  // Public so the showcase is there to look at, and flagged so it never uses up a plan's project or showcase allowance.
  await db.update(projects).set({ contingencyPercent: "10", isPublic: true, isExample: true }).where(eq(projects.id, project.id));

  // Phases and what they cost.
  const phaseIds: Record<string, string> = {};
  const phaseSamples = [
    { name: "Plan", description: "Phases are the big stages of a project. This one is where you choose what to do and what to buy.", status: "in_progress", progress: 40, estimatedCost: "300", start: -5, end: 14 },
    { name: "Build", description: "Each phase has its own tasks, budget and dates. The Projects page shows them side by side.", status: "pending", progress: 0, estimatedCost: "9000", start: 15, end: 40 },
    { name: "Finish", description: "Mark a phase complete when its tasks are done and the progress bar fills itself in.", status: "pending", progress: 0, estimatedCost: "1800", start: 41, end: 55 },
  ];
  for (const [index, sample] of phaseSamples.entries()) {
    const id = randomUUID();
    phaseIds[sample.name] = id;
    await db.insert(phases).values({
      id,
      projectId: project.id,
      name: sample.name,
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
    { phase: "Plan", category: "Design", description: "Measuring and drawing up the plan", estimatedCost: "300" },
    { phase: "Build", category: "Cabinetry", description: "Shaker cabinets and hardware", estimatedCost: "7500" },
    { phase: "Build", category: "Labor", description: "Removal and installation", estimatedCost: "1500" },
    { phase: "Finish", category: "Backsplash", description: "Tile, grout and sealer", estimatedCost: "1800" },
  ];
  for (const sample of costSamples) {
    await db.insert(costItems).values({
      id: randomUUID(),
      phaseId: phaseIds[sample.phase],
      category: sample.category,
      description: sample.description,
      estimatedCost: sample.estimatedCost,
      actualCost: "0",
    });
  }

  // Tasks.
  const taskIds: Record<string, string> = {};
  const taskSamples = [
    { name: "Start here: what is a task?", phase: "Plan", status: "in_progress", progress: 50, start: -5, end: 3,
      description: "A task is a piece of work with a date range and a status. Open a task to add photos, costs and the ideas it was chosen from. Change this one's status when you have read it." },
    { name: "Order cabinets", phase: "Plan", status: "pending", progress: 0, start: 3, end: 10,
      description: "The Shaker cabinets idea won a decision and was added here. Open Ideas to see where an idea ends up once it is decided." },
    { name: "Remove old cabinets", phase: "Build", status: "pending", progress: 0, start: 15, end: 20,
      description: "Mark a task as a do-it-yourself job and record what you save by not hiring it out." },
    { name: "Install cabinets", phase: "Build", status: "pending", progress: 0, start: 21, end: 35,
      description: "Tasks can be linked to the rooms on your floorplan, so you can see what is happening where." },
    { name: "Install backsplash", phase: "Finish", status: "pending", progress: 0, start: 41, end: 48,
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
      isDiy: sample.name === "Remove old cabinets",
      diySavings: sample.name === "Remove old cabinets" ? "600" : "0",
      isPublic: true,
    });
  }

  // The floorplan belongs to the address, so the room goes with it when the address is deleted.
  await db.insert(floorplanRooms).values({
    id: randomUUID(),
    addressId: address.id,
    projectId: null,
    name: "Kitchen",
    x: "26.00",
    y: "18.00",
    color: "#fb923c",
    polygon: [{ x: 12, y: 10 }, { x: 32, y: 10 }, { x: 32, y: 24 }, { x: 12, y: 24 }],
    phaseId: phaseIds.Build,
  });

  // Ideas are your moodboard: options you have not committed to. Categories group them.
  const finishes = await storage.createCategory({ projectId: project.id, name: "Finishes", sortOrder: 0, createdById: userId });
  const cabinets = await storage.createCategory({ projectId: project.id, name: "Cabinets", sortOrder: 1, createdById: userId });

  const makeIdea = async (input: { title: string; description: string; image?: SampleAssetKey; estimatedCost: string; categoryId: string; item: { name: string; retailer: string; price: string; status: string; leadTimeDays?: number; taskName?: string } }) => {
    const id = randomUUID();
    await db.insert(ideas).values({
      id,
      projectId: project.id,
      title: input.title,
      description: input.description,
      estimatedCost: input.estimatedCost,
      imageUrls: input.image ? [asset(input.image)] : [],
      isPublic: true,
      createdById: userId,
    });
    await storage.setIdeaCategories(id, [input.categoryId]);
    await db.insert(featuredItems).values({
      id: randomUUID(),
      ideaId: id,
      taskId: input.item.taskName ? taskIds[input.item.taskName] : null,
      name: input.item.name,
      description: "An example product. Add real ones with a link, a price and a lead time.",
      retailerName: input.item.retailer,
      observedPrice: input.item.price,
      purchaseStatus: input.item.status,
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
      item: { name: "White handmade 3x6 tile", retailer: "Example Tile Co.", price: "14.50", status: "considering" },
    }),
    await makeIdea({
      title: "Cream zellige tile",
      description: "Products on an idea show the price you saw. They never count toward your budget until you buy them.",
      image: "productIvoryTile",
      estimatedCost: "2300",
      categoryId: finishes.id,
      item: { name: "Cream zellige 4x4 tile", retailer: "Example Tile Co.", price: "21.00", status: "considering" },
    }),
    await makeIdea({
      title: "Classic subway tile",
      description: "The safe, cheap option. Sometimes the plain choice wins, and the vote makes that clear.",
      estimatedCost: "900",
      categoryId: finishes.id,
      item: { name: "White subway 3x6 tile", retailer: "Example Tile Co.", price: "4.25", status: "considering" },
    }),
  ];

  const shaker = await makeIdea({
    title: "Shaker cabinets",
    description: "This idea already won a decision, so it is attached to the \"Order cabinets\" task. A chosen product shows up on the Purchases page with an order-by date.",
    image: "productOakCabinet",
    estimatedCost: "7500",
    categoryId: cabinets.id,
    item: { name: "Oak shaker cabinet set", retailer: "Example Cabinets", price: "7200.00", status: "chosen", leadTimeDays: 42, taskName: "Order cabinets" },
  });
  await storage.setIdeaScore(shaker, userId, 9);

  // A finished decision, so the history of how something was chosen is there to read.
  await decisionStorage.createDecidedDecision({
    projectId: project.id,
    title: "Cabinet style",
    ideaId: shaker,
    taskId: taskIds["Order cabinets"],
    createdById: userId,
    snapshot: await decisionStorage.buildIdeaSnapshot(shaker, "Choice"),
    outcomeMode: "manual",
  });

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
