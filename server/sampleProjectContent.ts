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
      description: "Protection, disposal, and selective demolition",
      estimatedCost: "18000",
      actualCost: "17250",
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
    const exists = existingCostItemsArr.some(
      (item: any) => item.phaseId === phaseId && item.category === sample.category,
    );
    if (exists) continue;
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
      description: "Protect adjacent rooms, disconnect fixtures, and complete selective demolition.",
      status: "completed", progress: 100, phaseName: "Demo & Prep",
      startDaysFromNow: -98, endDaysFromNow: -82, isPublic: true,
      featuredPhotoUrl: resolveSampleAsset("ideaKitchen"),
    },
    {
      name: "Clear and Prepare the Kitchen",
      description: "Remove debris, repair the subfloor, and leave the room ready for rough-in trades.",
      status: "completed", progress: 100, phaseName: "Demo & Prep",
      startDaysFromNow: -81, endDaysFromNow: -60, isPublic: true,
      featuredPhotoUrl: resolveSampleAsset("taskLayoutSketch"),
    },
    {
      name: "Adjust Framing and Openings",
      description: "Complete the new doorway framing and reinforce openings for the revised layout.",
      status: "completed", progress: 100, phaseName: "Rough-In",
      startDaysFromNow: -58, endDaysFromNow: -36, isPublic: true,
      featuredPhotoUrl: resolveSampleAsset("ideaLivingRoom"),
    },
    {
      name: "Run Electrical and Plumbing",
      description: "Relocate circuits and supply lines for the new appliance and fixture plan.",
      status: "in_progress", progress: 55, phaseName: "Rough-In",
      startDaysFromNow: -35, endDaysFromNow: 14, isPublic: true,
      featuredPhotoUrl: resolveSampleAsset("taskElectrical"),
    },
    {
      name: "Install Cabinetry and Tile",
      description: "Install millwork, countertops, and the selected handmade backsplash tile.",
      status: "pending", progress: 0, phaseName: "Finish",
      startDaysFromNow: 15, endDaysFromNow: 48, isPublic: true,
      featuredPhotoUrl: resolveSampleAsset("ideaBacksplash"),
    },
    {
      name: "Paint, Fixtures, and Final Styling",
      description: "Complete paint, lighting, plumbing trim, hardware, and final styling.",
      status: "pending", progress: 0, phaseName: "Finish",
      startDaysFromNow: 49, endDaysFromNow: 75, isPublic: true,
      featuredPhotoUrl: resolveSampleAsset("ideaBathroom"),
    },
  ];

  for (const sample of taskSamples) {
    const existingTaskId = taskMap.get(sample.name);
    if (existingTaskId) {
      await db.update(tasks).set({ featuredPhotoUrl: sample.featuredPhotoUrl }).where(eq(tasks.id, existingTaskId));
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
    {
      name: "Primary Suite",
      x: "58.00",
      y: "16.00",
      color: "#34d399",
      phaseName: "Finish",
      polygon: [
        { x: 56, y: 6 },
        { x: 70, y: 6 },
        { x: 70, y: 22 },
        { x: 56, y: 22 },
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
      { taskName: "Paint, Fixtures, and Final Styling", roomName: "Primary Suite" },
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

  const taskPhotoSamples = [
    { taskName: "Protect Site and Remove Old Finishes", photoUrl: resolveSampleAsset("ideaKitchen"), caption: "Original kitchen before selective demolition", photoType: "before", order: 0 },
    { taskName: "Protect Site and Remove Old Finishes", photoUrl: resolveSampleAsset("taskLayoutSketch"), caption: "Kitchen opened up after selective demolition", photoType: "after", order: 1 },
    { taskName: "Clear and Prepare the Kitchen", photoUrl: resolveSampleAsset("taskLayoutSketch"), caption: "Room cleared and ready for structural preparation", photoType: "before", order: 0 },
    { taskName: "Clear and Prepare the Kitchen", photoUrl: resolveSampleAsset("ideaKitchen"), caption: "Prepared kitchen ready for rough-in", photoType: "after", order: 1 },
    { taskName: "Adjust Framing and Openings", photoUrl: resolveSampleAsset("ideaLivingRoom"), caption: "Existing opening before framing adjustments", photoType: "before", order: 0 },
    { taskName: "Adjust Framing and Openings", photoUrl: resolveSampleAsset("taskElectrical"), caption: "Reframed opening ready for finish work", photoType: "after", order: 1 },
    {
      taskName: "Run Electrical and Plumbing",
      photoUrl: resolveSampleAsset("taskLayoutSketch"),
      caption: "Open walls documented before new electrical and plumbing runs",
      photoType: "before",
      order: 0,
    },
    {
      taskName: "Install Cabinetry and Tile",
      photoUrl: resolveSampleAsset("taskElectrical"),
      caption: "Prepared kitchen documented before cabinetry and tile installation",
      photoType: "before",
      order: 0,
    },
    {
      taskName: "Paint, Fixtures, and Final Styling",
      photoUrl: resolveSampleAsset("taskLayoutSketch"),
      caption: "Color samples taped for final approval",
      photoType: null,
      order: 1,
    },
  ];

  const targetPhotoTaskIds = taskPhotoSamples
    .map((sample) => taskMap.get(sample.taskName))
    .filter((value): value is string => Boolean(value));

  if (targetPhotoTaskIds.length) {
    const existingTaskPhotosArr = await db
      .select()
      .from(taskPhotos)
      .where(inArray(taskPhotos.taskId, targetPhotoTaskIds));
    const existingPhotoMap = new Map<string, any>(existingTaskPhotosArr.map((photo: any) => [`${photo.taskId}:${photo.photoUrl}`, photo]));

    for (const sample of taskPhotoSamples) {
      const taskId = taskMap.get(sample.taskName);
      if (!taskId) continue;
      const key = `${taskId}:${sample.photoUrl}`;
      const existingPhoto = existingPhotoMap.get(key);
      if (existingPhoto) {
        await db.update(taskPhotos).set({ caption: sample.caption, photoType: sample.photoType, order: sample.order }).where(eq(taskPhotos.id, existingPhoto.id));
        continue;
      }
      await db.insert(taskPhotos).values({
        id: randomUUID(),
        taskId,
        photoUrl: sample.photoUrl,
        caption: sample.caption,
        photoType: sample.photoType,
        order: sample.order,
      });
      existingPhotoMap.set(key, { id: key });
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
      logoUrl: resolveSampleAsset("vendorArtisanLogo"),
    },
    {
      businessName: "BrightSpark Electric",
      contactName: "Luis Alvarez",
      email: "electrical@example.com",
      phone: "555-9876",
      website: "https://brightspark.example.com",
      description: "Licensed electricians specializing in remodels",
      userId: collaboratorId,
      logoUrl: resolveSampleAsset("vendorLightingLogo"),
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
      receiptUrls: [
        resolveSampleAsset("taskElectrical"),
      ],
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

  const ideaSamples = [
    {
      title: "Warm Oak Cabinet Finish",
      description: "A natural oak finish that keeps the new cabinetry warm, durable, and visually quiet.",
      status: "approved", verified: true, estimatedCost: "14500", actualCost: "0",
      imageUrls: [resolveSampleAsset("ideaKitchen")],
      taskName: "Install Cabinetry and Tile",
      plannedDaysFromNow: 18, reportedDaysFromNow: -42, isPublic: true,
    },
    {
      title: "Handmade Backsplash Tile",
      description: "Softly varied cream tile with warm grout for texture without overwhelming the kitchen.",
      status: "in_progress", verified: true, estimatedCost: "3200", actualCost: "600",
      imageUrls: [resolveSampleAsset("ideaBacksplash")],
      taskName: "Install Cabinetry and Tile",
      plannedDaysFromNow: 30, reportedDaysFromNow: -24, isPublic: true,
    },
    {
      title: "Aged Brass Fixture Package",
      description: "Coordinated lighting, cabinet hardware, and plumbing trim in a restrained aged-brass finish.",
      status: "pending", verified: false, estimatedCost: "6800", actualCost: "0",
      imageUrls: [resolveSampleAsset("ideaBathroom")],
      taskName: "Paint, Fixtures, and Final Styling",
      plannedDaysFromNow: 55, reportedDaysFromNow: -8, isPublic: true,
    },
  ];

  for (const sample of ideaSamples) {
    const reportedAt = sample.reportedDate
      ? sql`${sample.reportedDate.replace("T", " ").replace("Z", "")}`
      : daysFromNow(sample.reportedDaysFromNow);
    const existingIdeaId = ideaMap.get(sample.title);
    if (existingIdeaId) {
      // Keep an existing demo database useful after the seed evolves.
      await db.update(ideas).set({
        plannedDate: daysFromNow(sample.plannedDaysFromNow),
        reportedAt,
      }).where(eq(ideas.id, existingIdeaId));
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
      ideaTitle: "Warm Oak Cabinet Finish",
      taskName: "Install Cabinetry and Tile",
      name: "White Oak Finish Sample Kit",
      description: "A set of natural white-oak finish samples used to compare tone and sheen before cabinet production.",
      sourceUrl: "https://www.woodcraft.com/",
      retailerName: "Woodcraft",
      observedPrice: "34.99",
      imageUrl: resolveSampleAsset("ideaKitchen"),
    },
    {
      ideaTitle: "Handmade Backsplash Tile",
      taskName: "Install Cabinetry and Tile",
      name: "Handmade Cream Zellige Tile",
      description: "A sample box of softly varied cream tile selected for the kitchen backsplash vote.",
      sourceUrl: "https://www.tilebar.com/",
      retailerName: "TileBar",
      observedPrice: "12.95",
      imageUrl: resolveSampleAsset("ideaBacksplash"),
    },
    {
      ideaTitle: "Aged Brass Fixture Package",
      taskName: "Paint, Fixtures, and Final Styling",
      name: "Cordless Oscillating Multi-Tool Kit",
      description: "A compact demo tool featured for trim cuts, fixture prep, and final punch-list work.",
      sourceUrl: "https://www.dewalt.com/products/power-tools/oscillating-multi-tools",
      retailerName: "DEWALT",
      observedPrice: "149.00",
      imageUrl: resolveSampleAsset("ideaBathroom"),
    },
    {
      ideaTitle: "Aged Brass Fixture Package",
      taskName: "Paint, Fixtures, and Final Styling",
      name: "Aged Brass Cabinet Hardware Set",
      description: "A coordinated pull and knob sample set used to confirm scale and finish against the oak cabinetry.",
      sourceUrl: "https://www.build.com/cabinet-hardware/c108500",
      retailerName: "Build.com",
      observedPrice: "86.00",
      imageUrl: resolveSampleAsset("ideaBathroom"),
    },
  ];

  if (ideaIds.length) {
    const existingFeaturedItems = await db.select().from(featuredItems).where(inArray(featuredItems.ideaId, ideaIds));
    const featuredKeys = new Set(existingFeaturedItems.map((item: any) => `${item.ideaId}:${item.name}`));
    for (const sample of featuredItemSamples) {
      const ideaId = ideaMap.get(sample.ideaTitle);
      if (!ideaId) continue;
      const key = `${ideaId}:${sample.name}`;
      if (featuredKeys.has(key)) continue;
      await db.insert(featuredItems).values({
        id: randomUUID(),
        ideaId,
        taskId: taskMap.get(sample.taskName) ?? null,
        sourceUrl: sample.sourceUrl,
        name: sample.name,
        description: sample.description,
        imageUrl: sample.imageUrl,
        retailerName: sample.retailerName,
        observedPrice: sample.observedPrice,
        currency: "USD",
        isPublic: true,
        scrapedAt: new Date(),
      });
      featuredKeys.add(key);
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
      { ideaTitle: "Warm Oak Cabinet Finish", userId: ownerUserId, value: 1 },
      { ideaTitle: "Warm Oak Cabinet Finish", userId: collaboratorId, value: 1 },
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
