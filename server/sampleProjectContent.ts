import { randomUUID } from "node:crypto";
import {
  phases,
  costItems,
  tasks,
  floorplanRooms,
  taskRooms,
  taskPhotos,
  taskCosts,
  ideas,
  featuredItems,
  votes,
  vendors,
  ideaVendors,
} from "@database/schema";
import { eq, inArray, sql } from "drizzle-orm";
import { SAMPLE_ASSETS, type SampleAssetKey } from "../sql/demo-assets";
import { DEMO_IDEA_PHOTO_PLAN, DEMO_TASK_PHOTO_PLAN } from "../sql/demo-photo-plan";
import { fetchLinkMetadata } from "./adapters/link-metadata";

function resolveSampleAsset(key: SampleAssetKey): string {
  const asset = SAMPLE_ASSETS[key];
  return `/assets/${asset.objectKey}`;
}

interface SeedSampleProjectOptions {
  db: any;
  projectId: string;
  addressId: string;
  ownerUserId: string;
  collaboratorUserId?: string | null;
}

export async function seedSampleProjectContent({
  db,
  projectId,
  addressId,
  ownerUserId,
  collaboratorUserId,
}: SeedSampleProjectOptions): Promise<void> {
  const collaboratorId = collaboratorUserId ?? ownerUserId;

  // Phases
  const existingPhasesArr = await db
    .select()
    .from(phases)
    .where(eq(phases.projectId, projectId));
  const phaseMap = new Map<string, string>();
  for (const phase of existingPhasesArr) {
    phaseMap.set(phase.name, phase.id);
  }

  const now = new Date();
  const daysFromNow = (days: number) => {
    const date = new Date(now);
    date.setDate(date.getDate() + days);
    // The shared pg-core timestamp mapper expects a timezone-free SQL timestamp.
    // ISO strings containing `T`/`Z` become Invalid Date when read through the
    // local libSQL adapter, which then strips them from published JSON snapshots.
    const value = date.toISOString().replace("T", " ").replace("Z", "");
    return sql`${value}`;
  };

  const samplePhases = [
    {
      name: "Demo & Prep",
      description: "Protect the home, remove the old kitchen, and prepare clean working surfaces.",
      status: "completed",
      progress: 100,
      estimatedCost: "18000",
      order: 1,
      startDaysFromNow: -100,
      endDaysFromNow: -60,
      isPublic: true,
    },
    {
      name: "Rough-In",
      description: "Complete framing adjustments and bring electrical and plumbing into their new positions.",
      status: "in_progress",
      progress: 55,
      estimatedCost: "42000",
      order: 2,
      startDaysFromNow: -59,
      endDaysFromNow: 14,
      isPublic: true,
    },
    {
      name: "Finish",
      description: "Install cabinetry, tile, paint, fixtures, and the final details that make the space feel complete.",
      status: "pending",
      progress: 0,
      estimatedCost: "38000",
      order: 3,
      startDaysFromNow: 15,
      endDaysFromNow: 75,
      isPublic: true,
    },
  ];

  for (const sample of samplePhases) {
    if (phaseMap.has(sample.name)) continue;
    const phaseId = randomUUID();
    await db.insert(phases).values({
      id: phaseId,
      projectId,
      name: sample.name,
      description: sample.description,
      status: sample.status,
      progress: sample.progress,
      estimatedCost: sample.estimatedCost,
      order: sample.order,
      startDate: daysFromNow(sample.startDaysFromNow),
      endDate: daysFromNow(sample.endDaysFromNow),
      isPublic: sample.isPublic,
    });
    phaseMap.set(sample.name, phaseId);
  }

  const phaseIds = Array.from(phaseMap.values());

  // Cost items
  const existingCostItemsArr = phaseIds.length
    ? await db
        .select()
        .from(costItems)
        .where(inArray(costItems.phaseId, phaseIds))
    : [];

  const costItemSamples = [
    {
      phaseName: "Demo & Prep",
      category: "Demolition",
      description: "Protection, disposal, and selective demolition · DIY",
      estimatedCost: "18000",
      actualCost: "750",
    },
    {
      phaseName: "Rough-In",
      category: "Electrical",
      description: "Upgrade wiring and add dedicated appliance circuits",
      estimatedCost: "8500",
      actualCost: "0",
    },
    {
      phaseName: "Finish",
      category: "Cabinetry",
      description: "Custom built-ins and millwork",
      estimatedCost: "18000",
      actualCost: "0",
    },
  ];

  for (const sample of costItemSamples) {
    const phaseId = phaseMap.get(sample.phaseName);
    if (!phaseId) continue;
    const exists = existingCostItemsArr.find(
      (item: any) => item.phaseId === phaseId && item.category === sample.category,
    );
    if (exists) {
      await db.update(costItems).set({ description: sample.description, estimatedCost: sample.estimatedCost, actualCost: sample.actualCost }).where(eq(costItems.id, exists.id));
      continue;
    }
    await db.insert(costItems).values({
      id: randomUUID(),
      phaseId,
      category: sample.category,
      description: sample.description,
      estimatedCost: sample.estimatedCost,
      actualCost: sample.actualCost,
    });
  }

  // Tasks
  const existingTaskArr = await db
    .select()
    .from(tasks)
    .where(eq(tasks.projectId, projectId));
  const taskMap = new Map<string, string>();
  for (const task of existingTaskArr) {
    taskMap.set(task.name, task.id);
  }

  const taskSamples = [
    {
      name: "Protect Site and Remove Old Finishes",
      isDiy: true, diySavings: "17250",
      description: "Protect adjacent rooms, remove finishes intact, and stage reusable materials for salvage.",
      status: "completed", progress: 100, phaseName: "Demo & Prep",
      startDaysFromNow: -98, endDaysFromNow: -82, isPublic: true,
      featuredPhotoUrl: resolveSampleAsset("taskDemoAfter"),
    },
    {
      name: "Clear and Prepare the Kitchen",
      description: "Clear staged materials and debris, repair the subfloor, and leave the room ready for rough-in trades.",
      status: "completed", progress: 100, phaseName: "Demo & Prep",
      startDaysFromNow: -81, endDaysFromNow: -60, isPublic: true,
      featuredPhotoUrl: resolveSampleAsset("taskPrepAfter"),
    },
    {
      name: "Adjust Framing and Openings",
      isDiy: true, diySavings: "800",
      description: "Complete the new doorway framing and reinforce openings for the revised layout.",
      status: "completed", progress: 100, phaseName: "Rough-In",
      startDaysFromNow: -58, endDaysFromNow: -36, isPublic: true,
      featuredPhotoUrl: resolveSampleAsset("taskFramingAfter"),
    },
    {
      name: "Run Electrical and Plumbing",
      description: "Relocate circuits and supply lines for the new appliance and fixture plan.",
      status: "in_progress", progress: 55, phaseName: "Rough-In",
      startDaysFromNow: -35, endDaysFromNow: 14, isPublic: true,
      featuredPhotoUrl: resolveSampleAsset("taskRoughInAfter"),
    },
    {
      name: "Install Cabinetry and Tile",
      description: "Install millwork, countertops, and the selected handmade backsplash tile.",
      status: "pending", progress: 0, phaseName: "Finish",
      startDaysFromNow: 15, endDaysFromNow: 48, isPublic: true,
      featuredPhotoUrl: resolveSampleAsset("taskCabinetryAfter"),
    },
    {
      name: "Paint, Fixtures, and Final Styling",
      isDiy: true, diySavings: "1500",
      description: "Complete paint, lighting, plumbing trim, hardware, and final styling.",
      status: "pending", progress: 0, phaseName: "Finish",
      startDaysFromNow: 49, endDaysFromNow: 75, isPublic: true,
      featuredPhotoUrl: resolveSampleAsset("taskStylingAfter"),
    },
  ];

  for (const sample of taskSamples) {
    const existingTaskId = taskMap.get(sample.name);
    if (existingTaskId) {
      await db.update(tasks).set({ featuredPhotoUrl: sample.featuredPhotoUrl, isDiy: sample.isDiy ?? false, diySavings: sample.diySavings ?? "0" }).where(eq(tasks.id, existingTaskId));
      continue;
    }
    const phaseId = phaseMap.get(sample.phaseName);
    if (!phaseId) continue;
    const taskId = randomUUID();
    await db.insert(tasks).values({
      id: taskId,
      projectId,
      phaseId,
      name: sample.name,
      description: sample.description,
      status: sample.status,
      progress: sample.progress,
      featuredPhotoUrl: sample.featuredPhotoUrl,
      isDiy: sample.isDiy ?? false,
      diySavings: sample.diySavings ?? "0",
      startDate: daysFromNow(sample.startDaysFromNow),
      endDate: daysFromNow(sample.endDaysFromNow),
      isPublic: sample.isPublic,
    });
    taskMap.set(sample.name, taskId);
  }

  const taskIds = Array.from(taskMap.values());

  // Floorplan rooms
  const existingRoomArr = await db
    .select()
    .from(floorplanRooms)
    .where(eq(floorplanRooms.addressId, addressId));
  const roomMap = new Map<string, string>();
  for (const room of existingRoomArr) {
    roomMap.set(room.name, room.id);
  }

  const roomSamples = [
    {
      name: "Kitchen",
      x: "26.00",
      y: "18.00",
      color: "#fb923c",
      phaseName: "Demo & Prep",
      polygon: [
        { x: 12, y: 10 },
        { x: 32, y: 10 },
        { x: 32, y: 24 },
        { x: 12, y: 24 },
      ],
    },
    {
      name: "Living Room",
      x: "42.00",
      y: "24.00",
      color: "#60a5fa",
      phaseName: "Rough-In",
      polygon: [
        { x: 34, y: 12 },
        { x: 54, y: 12 },
        { x: 54, y: 28 },
        { x: 34, y: 28 },
      ],
    },
  ];

  for (const sample of roomSamples) {
    if (roomMap.has(sample.name)) continue;
    const roomId = randomUUID();
    await db.insert(floorplanRooms).values({
      id: roomId,
      addressId,
      projectId,
      name: sample.name,
      x: sample.x,
      y: sample.y,
      color: sample.color,
      polygon: sample.polygon,
      phaseId: phaseMap.get(sample.phaseName) ?? null,
    });
    roomMap.set(sample.name, roomId);
  }

  const roomIds = Array.from(roomMap.values());

  if (taskIds.length && roomIds.length) {
    const existingTaskRoomsArr = await db
      .select()
      .from(taskRooms)
      .where(inArray(taskRooms.taskId, taskIds));
    const taskRoomKeys = new Set<string>(existingTaskRoomsArr.map((entry: any) => `${entry.taskId}:${entry.roomId}`));

    const taskRoomSamples = [
      { taskName: "Protect Site and Remove Old Finishes", roomName: "Kitchen" },
      { taskName: "Clear and Prepare the Kitchen", roomName: "Kitchen" },
      { taskName: "Adjust Framing and Openings", roomName: "Living Room" },
      { taskName: "Run Electrical and Plumbing", roomName: "Kitchen" },
      { taskName: "Install Cabinetry and Tile", roomName: "Kitchen" },
      { taskName: "Paint, Fixtures, and Final Styling", roomName: "Kitchen" },
    ];

    for (const sample of taskRoomSamples) {
      const taskId = taskMap.get(sample.taskName);
      const roomId = roomMap.get(sample.roomName);
      if (!taskId || !roomId) continue;
      const key = `${taskId}:${roomId}`;
      if (taskRoomKeys.has(key)) continue;
      await db.insert(taskRooms).values({
        id: randomUUID(),
        taskId,
        roomId,
      });
      taskRoomKeys.add(key);
    }
  }

  const taskPhotoSamples = DEMO_TASK_PHOTO_PLAN.flatMap((entry) => {
    if (!entry.ready || !entry.before || !entry.after) return [];
    return [
      { taskName: entry.taskName, photoUrl: resolveSampleAsset(entry.before.assetKey), caption: entry.before.caption, photoType: "before", order: 0 },
      { taskName: entry.taskName, photoUrl: resolveSampleAsset(entry.after.assetKey), caption: entry.after.caption, photoType: "after", order: 1 },
    ];
  });

  const targetPhotoTaskIds = DEMO_TASK_PHOTO_PLAN
    .map((entry) => taskMap.get(entry.taskName))
    .filter((value): value is string => Boolean(value));

  if (targetPhotoTaskIds.length) {
    await db.delete(taskPhotos).where(inArray(taskPhotos.taskId, targetPhotoTaskIds));

    for (const sample of taskPhotoSamples) {
      const taskId = taskMap.get(sample.taskName);
      if (!taskId) continue;
      await db.insert(taskPhotos).values({
        id: randomUUID(),
        taskId,
        photoUrl: sample.photoUrl,
        caption: sample.caption,
        photoType: sample.photoType,
        order: sample.order,
      });
    }
  }

  // Vendors
  const existingVendorArr = await db
    .select()
    .from(vendors)
    .where(eq(vendors.projectId, projectId));
  const vendorMap = new Map<string, string>();
  for (const vendor of existingVendorArr) {
    vendorMap.set(vendor.businessName, vendor.id);
  }

  const vendorSamples = [
    {
      businessName: "Demo Vendor",
      contactName: "Jane Doe",
      email: "vendor@example.com",
      phone: "555-1234",
      website: "https://vendor.example.com",
      description: "Demo vendor for seeded project",
      userId: ownerUserId,
      logoUrl: null,
    },
    {
      businessName: "BrightSpark Electric",
      contactName: "Luis Alvarez",
      email: "electrical@example.com",
      phone: "555-9876",
      website: "https://brightspark.example.com",
      description: "Licensed electricians specializing in remodels",
      userId: collaboratorId,
      logoUrl: null,
    },
  ];

  for (const sample of vendorSamples) {
    if (vendorMap.has(sample.businessName)) continue;
    const vendorId = randomUUID();
    await db.insert(vendors).values({
      id: vendorId,
      userId: sample.userId,
      projectId,
      businessName: sample.businessName,
      contactName: sample.contactName,
      email: sample.email,
      phone: sample.phone,
      website: sample.website,
      logoUrl: sample.logoUrl ?? "",
      description: sample.description,
    });
    vendorMap.set(sample.businessName, vendorId);
  }

  const taskCostSamples = [
    {
      taskName: "Run Electrical and Plumbing",
      amount: "4200",
      description: "Electrical materials and licensed labor",
      receiptUrls: [],
      vendorName: "BrightSpark Electric",
      paidDaysFromNow: -2,
    },
    {
      taskName: "Install Cabinetry and Tile",
      amount: "1800",
      description: "Tile, countertop, and hardware samples",
      receiptUrls: [] as string[],
      vendorName: "Demo Vendor",
      paidDaysFromNow: -14,
    },
    {
      taskName: "Clear and Prepare the Kitchen",
      amount: "950",
      description: "Dust protection, disposal, and prep materials",
      receiptUrls: [] as string[],
      vendorName: "Demo Vendor",
      paidDaysFromNow: -28,
    },
    {
      taskName: "Adjust Framing and Openings",
      amount: "1250",
      description: "Framing lumber and structural hardware",
      receiptUrls: [] as string[],
      vendorName: "Demo Vendor",
      paidDaysFromNow: -10,
    },
  ];

  if (taskIds.length) {
    const existingTaskCostsArr = await db
      .select()
      .from(taskCosts)
      .where(inArray(taskCosts.taskId, taskIds));
    const taskCostKeys = new Set<string>(existingTaskCostsArr.map((row: any) => `${row.taskId}:${row.description ?? ""}`));

    for (const sample of taskCostSamples) {
      const taskId = taskMap.get(sample.taskName);
      if (!taskId) continue;
      const key = `${taskId}:${sample.description}`;
      if (taskCostKeys.has(key)) continue;
      await db.insert(taskCosts).values({
        id: randomUUID(),
        taskId,
        amount: sample.amount,
        description: sample.description,
        receiptUrls: sample.receiptUrls,
        vendorId: vendorMap.get(sample.vendorName) ?? null,
        paidDate: daysFromNow(sample.paidDaysFromNow),
      });
      taskCostKeys.add(key);
    }
  }

  // Ideas
  const existingIdeasArr = await db
    .select()
    .from(ideas)
    .where(eq(ideas.projectId, projectId));
  const ideaMap = new Map<string, string>();
  for (const idea of existingIdeasArr) {
    ideaMap.set(idea.title, idea.id);
  }
  const resolveIdeaPhoto = (ideaTitle: string) => {
    const entry = DEMO_IDEA_PHOTO_PLAN.find((candidate) => candidate.ideaTitle === ideaTitle);
    if (!entry) throw new Error(`Missing demo idea photo plan for ${ideaTitle}`);
    return resolveSampleAsset(entry.assetKey);
  };

  const ideaSamples = [
    {
      title: "Selective Demolition & Salvage Plan",
      legacyTitle: "Warm Oak Cabinet Finish",
      description: "Protect the rooms that remain, salvage reusable material, and keep selective demolition clean and controlled.",
      status: "approved", verified: true, estimatedCost: "14500", actualCost: "0",
      imageUrls: [resolveIdeaPhoto("Selective Demolition & Salvage Plan")],
      taskName: "Protect Site and Remove Old Finishes",
      plannedDaysFromNow: -92, reportedDaysFromNow: -110, isPublic: true,
    },
    {
      title: "Handmade Backsplash Tile",
      legacyTitle: null,
      description: "Softly varied cream tile with warm grout for texture without overwhelming the kitchen.",
      status: "in_progress", verified: true, estimatedCost: "3200", actualCost: "600",
      imageUrls: [resolveIdeaPhoto("Handmade Backsplash Tile")],
      taskName: "Install Cabinetry and Tile",
      plannedDaysFromNow: 30, reportedDaysFromNow: -24, isPublic: true,
    },
    {
      title: "Lighting & Fixture Rough-In Plan",
      legacyTitle: "Aged Brass Fixture Package",
      description: "Coordinate fixture locations, dimming, and plumbing trim before the walls are closed.",
      status: "pending", verified: false, estimatedCost: "6800", actualCost: "0",
      imageUrls: [resolveIdeaPhoto("Lighting & Fixture Rough-In Plan")],
      taskName: "Run Electrical and Plumbing",
      plannedDaysFromNow: 7, reportedDaysFromNow: -30, isPublic: true,
    },
    {
      title: "Clean Worksite Layout",
      description: "Keep the cleared kitchen efficient with protected floors, labeled salvage, and a simple trade staging plan.",
      status: "approved", verified: true, estimatedCost: "950", actualCost: "950", imageUrls: [],
      taskName: "Clear and Prepare the Kitchen", plannedDaysFromNow: -65, reportedDaysFromNow: -78, isPublic: true,
    },
    {
      title: "Softened Opening Option",
      description: "Compare a wider cased opening with a clean oak trim detail before the framing work is closed.",
      status: "rejected", verified: true, estimatedCost: "1200", actualCost: "0", imageUrls: [],
      taskName: "Adjust Framing and Openings", plannedDaysFromNow: -50, reportedDaysFromNow: -61, isPublic: true,
    },
    {
      title: "Quiet Appliance Circuit Route",
      description: "Route the appliance circuits cleanly through the service wall while preserving future access.",
      status: "rejected", verified: false, estimatedCost: "700", actualCost: "0", imageUrls: [],
      taskName: "Run Electrical and Plumbing", plannedDaysFromNow: 5, reportedDaysFromNow: -20, isPublic: true,
    },
    {
      title: "Warm Oak Hardware Set",
      description: "Use slim aged-brass pulls and warm oak accents to finish the cabinetry without visual clutter.",
      status: "pending", verified: false, estimatedCost: "1800", actualCost: "0", imageUrls: [],
      taskName: "Paint, Fixtures, and Final Styling", plannedDaysFromNow: 55, reportedDaysFromNow: -5, isPublic: true,
    },
  ];

  for (const sample of ideaSamples) {
    const reportedAt = sample.reportedDate
      ? sql`${sample.reportedDate.replace("T", " ").replace("Z", "")}`
      : daysFromNow(sample.reportedDaysFromNow);
    const existingIdeaId = ideaMap.get(sample.title) ?? (sample.legacyTitle ? ideaMap.get(sample.legacyTitle) : undefined);
    if (existingIdeaId) {
      // Keep an existing demo database useful after the seed evolves.
      await db.update(ideas).set({
        taskId: taskMap.get(sample.taskName) ?? null,
        title: sample.title,
        description: sample.description,
        status: sample.status,
        verified: sample.verified ? 1 : 0,
        estimatedCost: sample.estimatedCost,
        actualCost: sample.actualCost,
        plannedDate: daysFromNow(sample.plannedDaysFromNow),
        reportedAt,
        imageUrls: sample.imageUrls,
        isPublic: sample.isPublic ? 1 : 0,
      }).where(eq(ideas.id, existingIdeaId));
      ideaMap.set(sample.title, existingIdeaId);
      continue;
    }
    const ideaId = randomUUID();
    await db.insert(ideas).values({
      id: ideaId,
      projectId,
      taskId: taskMap.get(sample.taskName) ?? null,
      title: sample.title,
      description: sample.description,
      status: sample.status,
      verified: sample.verified ? 1 : 0,
      estimatedCost: sample.estimatedCost,
      actualCost: sample.actualCost,
      plannedDate: daysFromNow(sample.plannedDaysFromNow),
      reportedAt,
      imageUrls: sample.imageUrls,
      isPublic: sample.isPublic ? 1 : 0,
      createdById: ownerUserId,
    });
    ideaMap.set(sample.title, ideaId);
  }

  const ideaIds = Array.from(ideaMap.values());

  const featuredItemSamples = [
    {
      ideaTitle: "Selective Demolition & Salvage Plan",
      taskName: "Protect Site and Remove Old Finishes",
      name: "Cordless Oscillating Multi-Tool Kit",
      legacyName: "White Oak Finish Sample Kit",
      description: "A compact demolition tool featured for controlled trim cuts and fixture removal.",
      sourceUrl: "https://www.homedepot.com/p/309250506",
      retailerName: "DEWALT",
      observedPrice: "149.00",
      purchasedPrice: "119.00",
      imageUrl: null,
    },
    {
      ideaTitle: "Handmade Backsplash Tile",
      taskName: "Install Cabinetry and Tile",
      name: "Handmade Cream Zellige Tile",
      legacyName: null,
      description: "A sample box of softly varied cream tile selected for the kitchen backsplash vote.",
      // Fake referral identifier for exercising disclosures; preserves the product destination.
      sourceUrl: "https://www.tilebar.com/product/montauk-sky-2x8-ceramic-wall-tile.html?affiliate_id=renovote-demo",
      retailerName: "TileBar",
      observedPrice: "45.73",
      purchasedPrice: null,
      imageUrl: null,
    },
    {
      ideaTitle: "Lighting & Fixture Rough-In Plan",
      taskName: "Run Electrical and Plumbing",
      name: "Aged Brass Fixture Sample",
      legacyName: "Cordless Oscillating Multi-Tool Kit",
      description: "A coordinated finish sample used to align lighting and plumbing rough-in locations.",
      sourceUrl: "https://www.build.com/mitzi-hudson-valley-lighting-h899501/s1793577",
      retailerName: "Build.com",
      observedPrice: "42.00",
      purchasedPrice: "35.00",
      imageUrl: null,
    },
    { ideaTitle: "Clean Worksite Layout", taskName: "Clear and Prepare the Kitchen", name: "DustShield Floor Runner", description: "Reusable protective runner for the cleared kitchen.", sourceUrl: "https://example.com/demo/dustshield-floor-runner", retailerName: "Demo Supply", observedPrice: "180.00", purchasedPrice: "0.00", imageUrl: null },
    { ideaTitle: "Softened Opening Option", taskName: "Adjust Framing and Openings", name: "Field Oak Trim Sample", description: "Fictional oak casing sample for the widened opening.", sourceUrl: "https://example.com/demo/field-oak-trim", retailerName: "Demo Millwork", observedPrice: "240.00", purchasedPrice: null, imageUrl: null },
    { ideaTitle: "Quiet Appliance Circuit Route", taskName: "Run Electrical and Plumbing", name: "FlexRoute Cable Guide", description: "Fictional low-profile cable guide for service-wall planning.", sourceUrl: "https://example.com/demo/flexroute-guide", retailerName: "Demo Electrical", observedPrice: "38.00", purchasedPrice: null, imageUrl: null },
    { ideaTitle: "Warm Oak Hardware Set", taskName: "Paint, Fixtures, and Final Styling", name: "Arc Brass Pull Set", description: "Fictional slim aged-brass cabinet pull set.", sourceUrl: "https://example.com/demo/arc-brass-pulls", retailerName: "Demo Hardware", observedPrice: "260.00", purchasedPrice: null, imageUrl: null },
    {
      ideaTitle: "Lighting & Fixture Rough-In Plan",
      taskName: "Run Electrical and Plumbing",
      name: "Smart Dimmer Starter Kit",
      legacyName: "Aged Brass Cabinet Hardware Set",
      description: "A dimmer kit used to validate switching, load compatibility, and the planned lighting scenes.",
      sourceUrl: "https://www.homedepot.com/p/321137062",
      retailerName: "Lutron",
      observedPrice: "119.95",
      purchasedPrice: "89.95",
      imageUrl: null,
    },
  ];

  if (ideaIds.length) {
    const existingFeaturedItems = await db.select().from(featuredItems).where(inArray(featuredItems.ideaId, ideaIds));
    for (const sample of featuredItemSamples) {
      const ideaId = ideaMap.get(sample.ideaTitle);
      if (!ideaId) continue;
      let previewImageUrl: string | null = null;
      try {
        previewImageUrl = (await fetchLinkMetadata(sample.sourceUrl)).imageUrl;
      } catch {
        // Keep demo seeding offline-safe when a retailer blocks automated previews.
      }
      const existingItem = existingFeaturedItems.find((item: any) => item.ideaId === ideaId && (item.name === sample.name || item.name === sample.legacyName));
      if (existingItem) {
        await db.update(featuredItems).set({
          taskId: taskMap.get(sample.taskName) ?? null,
          name: sample.name,
          description: sample.description,
          sourceUrl: sample.sourceUrl,
          renovoteAffiliate: true,
          retailerName: sample.retailerName,
          observedPrice: sample.observedPrice,
          purchasedPrice: sample.purchasedPrice,
          imageUrl: previewImageUrl ?? sample.imageUrl,
          currency: "USD",
          isPublic: true,
          scrapedAt: new Date(),
        }).where(eq(featuredItems.id, existingItem.id));
        continue;
      }
      await db.insert(featuredItems).values({
        id: randomUUID(),
        ideaId,
        taskId: taskMap.get(sample.taskName) ?? null,
        sourceUrl: sample.sourceUrl,
        renovoteAffiliate: true,
        name: sample.name,
        description: sample.description,
        imageUrl: previewImageUrl ?? sample.imageUrl,
        retailerName: sample.retailerName,
        observedPrice: sample.observedPrice,
        purchasedPrice: sample.purchasedPrice,
        currency: "USD",
        isPublic: true,
        scrapedAt: new Date(),
      });
    }
  }

  // Votes
  if (ideaIds.length) {
    const existingVotesArr = await db
      .select()
      .from(votes)
      .where(inArray(votes.ideaId, ideaIds));
    const voteKeys = new Set<string>(existingVotesArr.map((vote: any) => `${vote.ideaId}:${vote.userId}`));

    const voteSamples = [
      { ideaTitle: "Selective Demolition & Salvage Plan", userId: ownerUserId, value: 1 },
      { ideaTitle: "Selective Demolition & Salvage Plan", userId: collaboratorId, value: 1 },
      { ideaTitle: "Handmade Backsplash Tile", userId: collaboratorId, value: 1 },
    ];

    for (const sample of voteSamples) {
      const ideaId = ideaMap.get(sample.ideaTitle);
      if (!ideaId) continue;
      const key = `${ideaId}:${sample.userId}`;
      if (voteKeys.has(key)) continue;
      await db.insert(votes).values({
        id: randomUUID(),
        ideaId,
        userId: sample.userId,
        value: sample.value,
      });
      voteKeys.add(key);
    }
  }

  // Idea vendors link
  if (ideaIds.length) {
    const existingIdeaVendorsArr = await db
      .select()
      .from(ideaVendors)
      .where(inArray(ideaVendors.ideaId, ideaIds));
    const ideaVendorKeys = new Set<string>(existingIdeaVendorsArr.map((row: any) => `${row.ideaId}:${row.vendorId}`));

    const ideaVendorSamples = [
      { ideaTitle: "Open Shelving Concept", vendorName: "Demo Vendor" },
      { ideaTitle: "Statement Lighting Plan", vendorName: "BrightSpark Electric" },
    ];

    for (const sample of ideaVendorSamples) {
      const ideaId = ideaMap.get(sample.ideaTitle);
      const vendorId = vendorMap.get(sample.vendorName);
      if (!ideaId || !vendorId) continue;
      const key = `${ideaId}:${vendorId}`;
      if (ideaVendorKeys.has(key)) continue;
      await db.insert(ideaVendors).values({
        id: randomUUID(),
        ideaId,
        vendorId,
      });
      ideaVendorKeys.add(key);
    }
  }
}
