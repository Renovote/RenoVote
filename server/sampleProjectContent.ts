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
  ideaScores,
  promotions,
  vendors,
  ideaVendors,
} from "@database/schema";
import { and, eq, inArray, sql } from "drizzle-orm";
import { decisionStorage } from "./decision-storage";
import { SAMPLE_ASSETS, type SampleAssetKey } from "../sql/demo-assets";
import { DEMO_IDEA_PHOTO_PLAN, DEMO_TASK_PHOTO_PLAN } from "../sql/demo-photo-plan";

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
      name: "Demo",
      description: "Protect the kitchen and remove existing cabinets, countertops, and appliances.",
      status: "completed",
      progress: 100,
      estimatedCost: "850",
      order: 1,
      startDaysFromNow: -100,
      endDaysFromNow: -60,
      isPublic: true,
    },
    {
      name: "Rough",
      description: "Repair the walls and position and secure the new cabinets using the existing utility locations.",
      status: "completed",
      progress: 100,
      estimatedCost: "700",
      order: 2,
      startDaysFromNow: -59,
      endDaysFromNow: -7,
      isPublic: true,
    },
    {
      name: "Finish",
      description: "Install countertops, backsplash, and appliances to complete the kitchen.",
      status: "in_progress",
      progress: 20,
      estimatedCost: "500",
      order: 3,
      startDaysFromNow: -6,
      endDaysFromNow: 35,
      isPublic: true,
    },
  ];

  for (const sample of samplePhases) {
    const existingPhaseId = phaseMap.get(sample.name);
    if (existingPhaseId) {
      await db.update(phases).set({
        description: sample.description,
        status: sample.status,
        progress: sample.progress,
        estimatedCost: sample.estimatedCost,
        order: sample.order,
        startDate: daysFromNow(sample.startDaysFromNow),
        endDate: daysFromNow(sample.endDaysFromNow),
      }).where(eq(phases.id, existingPhaseId));
      continue;
    }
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
      phaseName: "Rough",
      category: "Cabinetry",
      description: "Oak cabinets and installation materials",
      estimatedCost: "17500",
      actualCost: "18000",
    },
    {
      phaseName: "Finish",
      category: "Countertops and Backsplash",
      description: "Quartz counters, ivory tile, and installation materials",
      estimatedCost: "6000",
      actualCost: "0",
    },
    {
      phaseName: "Finish",
      category: "Appliances",
      description: "Range, refrigerator, and dishwasher",
      estimatedCost: "4000",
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
      name: "Remove Cabinets, Countertops, and Appliances",
      isDiy: true, diySavings: "1750",
      description: "DIY removal of the old cabinets, countertops, and appliances, with floor protection and debris disposal.",
      status: "completed", progress: 100, phaseName: "Demo",
      startDaysFromNow: -98, endDaysFromNow: -60, isPublic: true,
      featuredPhotoUrl: resolveSampleAsset("taskDemolitionAfter"),
    },
    {
      name: "Place Cabinets and Repair Walls",
      description: "Patch and finish walls damaged during removal, then position, level, and secure the new cabinets. Keep existing electrical and plumbing locations.",
      status: "completed", progress: 100, phaseName: "Rough",
      startDaysFromNow: -59, endDaysFromNow: -7, isPublic: true,
      featuredPhotoUrl: resolveSampleAsset("taskCountertopsBefore"),
    },
    {
      name: "Install Countertops and Backsplash",
      description: "Fit the new quartz countertops and install the selected ivory backsplash tile over the repaired walls.",
      status: "in_progress", progress: 40, phaseName: "Finish",
      startDaysFromNow: -6, endDaysFromNow: 21, isPublic: true,
      featuredPhotoUrl: resolveSampleAsset("taskCountertopsAfter"),
    },
    {
      name: "Install Appliances",
      description: "Install the range, refrigerator, and dishwasher in the existing locations and check their connections and operation.",
      status: "pending", progress: 0, phaseName: "Finish",
      startDaysFromNow: 22, endDaysFromNow: 35, isPublic: true,
      featuredPhotoUrl: resolveSampleAsset("taskFinishAfter"),
    },
  ];

  for (const sample of taskSamples) {
    const existingTaskId = taskMap.get(sample.name);
    if (existingTaskId) {
      await db.update(tasks).set({
        phaseId: phaseMap.get(sample.phaseName),
        description: sample.description,
        status: sample.status,
        progress: sample.progress,
        startDate: daysFromNow(sample.startDaysFromNow),
        endDate: daysFromNow(sample.endDaysFromNow),
        featuredPhotoUrl: sample.featuredPhotoUrl,
        isDiy: sample.isDiy ?? false,
        diySavings: sample.diySavings ?? "0",
      }).where(eq(tasks.id, existingTaskId));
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
      phaseName: "Demo",
      polygon: [
        { x: 12, y: 10 },
        { x: 32, y: 10 },
        { x: 32, y: 24 },
        { x: 12, y: 24 },
      ],
    },
  ];

  for (const sample of roomSamples) {
    if (roomMap.has(sample.name)) continue;
    const roomId = randomUUID();
    await db.insert(floorplanRooms).values({
      id: roomId,
      addressId,
      projectId: null,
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
      { taskName: "Remove Cabinets, Countertops, and Appliances", roomName: "Kitchen" },
      { taskName: "Place Cabinets and Repair Walls", roomName: "Kitchen" },
      { taskName: "Install Countertops and Backsplash", roomName: "Kitchen" },
      { taskName: "Install Appliances", roomName: "Kitchen" },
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

  const taskPhotoSamples = DEMO_TASK_PHOTO_PLAN.map((entry) => ({
    taskName: entry.taskName,
    photoUrl: resolveSampleAsset(entry.photo.assetKey),
    caption: entry.photo.caption,
    photoType: null,
    order: 0,
  }));

  const targetPhotoTaskIds = DEMO_TASK_PHOTO_PLAN
    .map((entry) => taskMap.get(entry.taskName))
    .filter((value): value is string => Boolean(value));

  if (targetPhotoTaskIds.length) {
    // Replace bundled demo frames without removing extra user-uploaded photos.
    await db.delete(taskPhotos).where(and(
      inArray(taskPhotos.taskId, targetPhotoTaskIds),
      inArray(taskPhotos.photoUrl, Object.values(SAMPLE_ASSETS).map((asset) => `/assets/${asset.objectKey}`)),
    ));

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
      businessName: "ClearSite Demolition",
      legacyNames: ["Demo Vendor"],
      contactName: "Jane Doe",
      email: "hello@clearsite.example.com",
      phone: "555-1234",
      website: "https://clearsite.example.com",
      description: "Residential interior demolition and site-preparation specialists for kitchen remodels.",
      userId: ownerUserId,
      logoUrl: resolveSampleAsset("vendorClearSite"),
    },
    {
      businessName: "Northline Kitchens",
      legacyNames: ["Field & Hearth Kitchen Remodeling", "BrightSpark Electric"],
      contactName: "Luis Alvarez",
      email: "kitchens@example.com",
      phone: "555-9876",
      website: "https://northlinekitchens.example.com",
      description: "Kitchen remodeling specialists in cabinet placement, wall repair, countertops, backsplash installation, and appliance fitting.",
      userId: collaboratorId,
      logoUrl: resolveSampleAsset("vendorNorthline"),
    },
  ];

  for (const sample of vendorSamples) {
    if (vendorMap.has(sample.businessName)) {
      const vendorId = vendorMap.get(sample.businessName)!;
      await db.update(vendors).set({
        contactName: sample.contactName,
        email: sample.email,
        phone: sample.phone,
        website: sample.website,
        description: sample.description,
        logoUrl: sample.logoUrl,
        showPricePublic: true,
        updatedAt: new Date(),
      }).where(eq(vendors.id, vendorId));
      continue;
    }
    const legacyName = sample.legacyNames.find((name) => vendorMap.has(name));
    const legacyVendorId = legacyName ? vendorMap.get(legacyName) : undefined;
    if (legacyVendorId) {
      await db.update(vendors).set({
        businessName: sample.businessName,
        contactName: sample.contactName,
        email: sample.email,
        phone: sample.phone,
        website: sample.website,
        description: sample.description,
        logoUrl: sample.logoUrl,
        showPricePublic: true,
        updatedAt: new Date(),
      }).where(eq(vendors.id, legacyVendorId));
      vendorMap.delete(legacyName!);
      vendorMap.set(sample.businessName, legacyVendorId);
      continue;
    }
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
      showPricePublic: true,
    });
    vendorMap.set(sample.businessName, vendorId);
  }

  const taskCostSamples = [
    {
      taskName: "Remove Cabinets, Countertops, and Appliances",
      amount: "750",
      description: "Floor protection, disposal, and demolition supplies",
      vendorName: "ClearSite Demolition",
      paidDaysFromNow: -65,
    },
    {
      taskName: "Install Countertops and Backsplash",
      amount: "1800",
      description: "Countertop and backsplash samples",
      vendorName: "Northline Kitchens",
      paidDaysFromNow: -14,
    },
    {
      taskName: "Place Cabinets and Repair Walls",
      amount: "950",
      description: "Wall patching, primer, and cabinet leveling supplies",
      vendorName: "Northline Kitchens",
      paidDaysFromNow: -28,
    },
    {
      taskName: "Install Appliances",
      amount: "150",
      description: "Building permit fee",
      vendorName: null as string | null,
      paidDaysFromNow: -3,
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
        vendorId: (sample.vendorName ? vendorMap.get(sample.vendorName) : null) ?? null,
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
    return entry ? [resolveSampleAsset(entry.assetKey)] : [];
  };

  const ideaSamples = [
    {
      title: "Kitchen Demolition Plan",
      legacyTitle: "Warm Oak Cabinet Finish",
      description: "Protect the adjacent rooms and remove old cabinets, countertops, and appliances in a controlled DIY demolition.",
      status: "approved", verified: true, estimatedCost: "2500", actualCost: "750",
      imageUrls: resolveIdeaPhoto("Kitchen Demolition Plan"),
      taskName: "Remove Cabinets, Countertops, and Appliances",
      plannedDaysFromNow: -92, reportedDaysFromNow: -110, isPublic: true,
    },
    {
      title: "Handmade Backsplash Tile",
      legacyTitle: null,
      description: "Softly varied cream tile with warm grout for texture without overwhelming the kitchen.",
      status: "in_progress", verified: true, estimatedCost: "3200", actualCost: "600",
      imageUrls: resolveIdeaPhoto("Handmade Backsplash Tile"),
      taskName: "Install Countertops and Backsplash",
      plannedDaysFromNow: 14, reportedDaysFromNow: -24, isPublic: true,
    },
    {
      title: "Cabinet Layout and Wall Repair",
      description: "Reuse the existing kitchen layout with level oak cabinets and smoothly repaired walls, keeping utilities in place.",
      status: "approved", verified: true, estimatedCost: "19000", actualCost: "18950", imageUrls: resolveIdeaPhoto("Cabinet Layout and Wall Repair"),
      taskName: "Place Cabinets and Repair Walls", plannedDaysFromNow: -7, reportedDaysFromNow: -58, isPublic: true,
    },
    {
      title: "Appliance Selection",
      description: "Choose a coordinated appliance package that fits the existing range, refrigerator, and dishwasher positions.",
      status: "pending", verified: false, estimatedCost: "4000", actualCost: "0", imageUrls: resolveIdeaPhoto("Appliance Selection"),
      taskName: "Install Appliances", plannedDaysFromNow: 22, reportedDaysFromNow: -5, isPublic: true,
    },
  ];

  for (const sample of ideaSamples) {
    const reportedAt = daysFromNow(sample.reportedDaysFromNow);
    const existingIdeaId = ideaMap.get(sample.title) ?? (sample.legacyTitle ? ideaMap.get(sample.legacyTitle) : undefined);
    if (existingIdeaId) {
      // Keep an existing demo database useful after the seed evolves.
      await db.update(ideas).set({
        title: sample.title,
        description: sample.description,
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
      title: sample.title,
      description: sample.description,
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

  // Ideas are independent; an approved idea reaches its task through a decided decision.
  for (const sample of ideaSamples) {
    if (!["approved", "in_progress", "completed"].includes(sample.status)) continue;
    const ideaId = ideaMap.get(sample.title);
    const taskId = taskMap.get(sample.taskName);
    if (!ideaId || !taskId) continue;
    const [already] = await db.select({ id: promotions.id }).from(promotions).where(eq(promotions.ideaId, ideaId)).limit(1);
    if (already) continue;
    await decisionStorage.createDecidedDecision({
      projectId,
      title: sample.title,
      ideaId,
      taskId,
      createdById: ownerUserId,
      snapshot: await decisionStorage.buildIdeaSnapshot(ideaId, "Choice"),
      outcomeMode: "manual",
    });
  }

  const ideaIds = Array.from(ideaMap.values());

  const featuredItemSamples = [
    {
      ideaTitle: "Kitchen Demolition Plan",
      taskName: "Remove Cabinets, Countertops, and Appliances",
      name: "Cordless Oscillating Multi-Tool Kit",
      legacyName: "White Oak Finish Sample Kit",
      description: "A compact demolition tool featured for controlled trim cuts and fixture removal.",
      sourceUrl: "#",
      retailerName: "DEWALT",
      observedPrice: "149.00",
      purchasedPrice: "119.00",
      imageUrl: resolveSampleAsset("productMultiTool"),
    },
    {
      ideaTitle: "Handmade Backsplash Tile",
      taskName: "Install Countertops and Backsplash",
      name: "Handmade Cream Zellige Tile",
      legacyName: null,
      description: "A sample box of softly varied cream tile selected for the kitchen backsplash vote.",
      sourceUrl: "#",
      retailerName: "TileBar",
      observedPrice: "45.73",
      purchasedPrice: null,
      imageUrl: resolveSampleAsset("productIvoryTile"),
    },
    { ideaTitle: "Cabinet Layout and Wall Repair", taskName: "Place Cabinets and Repair Walls", name: "Field Oak Cabinet", description: "Fictional flat-panel oak cabinet with an aged-brass pull, fitted to the existing kitchen layout.", sourceUrl: "#", retailerName: "Demo Millwork", observedPrice: "1200.00", purchasedPrice: "1100.00", imageUrl: resolveSampleAsset("productOakCabinet") },
    { ideaTitle: "Handmade Backsplash Tile", taskName: "Install Countertops and Backsplash", name: "Chalk Quartz Countertop", description: "Fictional warm off-white countertop with fine beige flecks and a matte finish.", sourceUrl: "#", retailerName: "Demo Surfaces", observedPrice: "2200.00", purchasedPrice: null, imageUrl: resolveSampleAsset("productCountertop") },
    { ideaTitle: "Handmade Backsplash Tile", taskName: "Install Countertops and Backsplash", name: "Harbor Reused Sink", description: "The original porcelain sink, retained for reuse with the new countertops. No additional purchase cost.", sourceUrl: "#", retailerName: "Reused from this home", observedPrice: "0.00", purchasedPrice: "0.00", imageUrl: resolveSampleAsset("productReusedSink") },
    { ideaTitle: "Cabinet Layout and Wall Repair", taskName: "Place Cabinets and Repair Walls", name: "SmoothWall Repair Kit", description: "Fictional patching compound, mesh, and primer kit for wall repair after cabinet removal.", sourceUrl: "#", retailerName: "Demo Supply", observedPrice: "180.00", purchasedPrice: "150.00", imageUrl: resolveSampleAsset("productSmoothwall") },
    { ideaTitle: "Appliance Selection", taskName: "Install Appliances", name: "Hearth Stainless Appliance Package", description: "Fictional range, refrigerator, and dishwasher package sized for the existing kitchen layout.", sourceUrl: "#", retailerName: "Demo Appliances", observedPrice: "4000.00", purchasedPrice: null, imageUrl: resolveSampleAsset("productAppliancePackage") },
  ];

  // Where each demo product is in the buying process: paid ones have arrived, products of an
  // approved idea are chosen, and a few carry a lead time so the Purchases screen has something to flag.
  const wonIdeaTitles = new Set(ideaSamples.filter((idea) => ["approved", "in_progress", "completed"].includes(idea.status)).map((idea) => idea.title));
  const LEAD_TIME_DAYS: Record<string, number> = { "Chalk Quartz Countertop": 28, "Hearth Stainless Appliance Package": 35, "Field Oak Cabinet": 42 };
  const purchaseFields = (sample: { ideaTitle: string; name: string; purchasedPrice: string | null }) => ({
    purchaseStatus: sample.purchasedPrice != null ? "delivered" : wonIdeaTitles.has(sample.ideaTitle) ? "chosen" : "considering",
    leadTimeDays: LEAD_TIME_DAYS[sample.name] ?? null,
  });

  if (ideaIds.length) {
    const existingFeaturedItems = await db.select().from(featuredItems).where(inArray(featuredItems.ideaId, ideaIds));
    for (const sample of featuredItemSamples) {
      const ideaId = ideaMap.get(sample.ideaTitle);
      if (!ideaId) continue;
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
          ...purchaseFields(sample),
          imageUrl: sample.imageUrl,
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
        imageUrl: sample.imageUrl,
        retailerName: sample.retailerName,
        observedPrice: sample.observedPrice,
        purchasedPrice: sample.purchasedPrice,
        ...purchaseFields(sample),
        currency: "USD",
        isPublic: true,
        scrapedAt: new Date(),
      });
    }
  }

  // Scores
  if (ideaIds.length) {
    const existingScoresArr = await db
      .select()
      .from(ideaScores)
      .where(inArray(ideaScores.ideaId, ideaIds));
    const scoreKeys = new Set<string>(existingScoresArr.map((entry: any) => `${entry.ideaId}:${entry.userId}`));

    const scoreSamples = [
      { ideaTitle: "Kitchen Demolition Plan", userId: ownerUserId, score: 8 },
      { ideaTitle: "Kitchen Demolition Plan", userId: collaboratorId, score: 9 },
      { ideaTitle: "Handmade Backsplash Tile", userId: collaboratorId, score: 8 },
    ];

    for (const sample of scoreSamples) {
      const ideaId = ideaMap.get(sample.ideaTitle);
      if (!ideaId) continue;
      const key = `${ideaId}:${sample.userId}`;
      if (scoreKeys.has(key)) continue;
      await db.insert(ideaScores).values({
        id: randomUUID(),
        ideaId,
        userId: sample.userId,
        score: sample.score,
      });
      scoreKeys.add(key);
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
      { ideaTitle: "Kitchen Demolition Plan", vendorName: "ClearSite Demolition" },
      { ideaTitle: "Cabinet Layout and Wall Repair", vendorName: "Northline Kitchens" },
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
