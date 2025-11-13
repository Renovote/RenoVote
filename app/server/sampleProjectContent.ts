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
  votes,
  vendors,
  ideaVendors,
} from "@shared/drizzle-schema";
import { eq, inArray } from "drizzle-orm";
import {
  SAMPLE_ASSETS,
  buildSampleAssetUrl,
  type SampleAssetKey,
} from "@shared/sample-assets";

function resolveSampleAsset(key: SampleAssetKey): string {
  const rawBase = (process.env.VITE_PUBLIC_ASSET_BASE_URL ?? process.env.R2_PUBLIC_URL ?? "").replace(/\/$/, "");
  const rawPrefix = (
    process.env.VITE_PUBLIC_ASSET_PREFIX ?? process.env.PRIVATE_OBJECT_DIR ?? ""
  )
    .replace(/^\/+/, "")
    .replace(/\/+$/, "");

  if (rawBase) {
    return buildSampleAssetUrl(key, rawBase, rawPrefix || undefined);
  }

  const asset = SAMPLE_ASSETS[key];
  const segments = [rawPrefix, asset.objectKey].filter(Boolean);
  const joined = segments.join("/");
  if (joined) {
    return `/assets/${joined}`.replace(/\/{2,}/g, "/");
  }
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
    return date;
  };

  const samplePhases = [
    {
      name: "Planning & Design",
      description: "Define the vision, scope, and aesthetic direction of the renovation.",
      status: "in_progress",
      progress: 55,
      estimatedCost: "25000",
      order: 1,
      startDaysFromNow: -60,
      endDaysFromNow: -10,
      isPublic: true,
    },
    {
      name: "Structural & Rough-In",
      description: "Address framing, electrical, plumbing, and HVAC work before finishes.",
      status: "in_progress",
      progress: 35,
      estimatedCost: "48000",
      order: 2,
      startDaysFromNow: -14,
      endDaysFromNow: 25,
      isPublic: true,
    },
    {
      name: "Finishing & Styling",
      description: "Install finishes, fixtures, and styling elements for the space.",
      status: "pending",
      progress: 0,
      estimatedCost: "32000",
      order: 3,
      startDaysFromNow: 26,
      endDaysFromNow: 60,
      isPublic: false,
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
      phaseName: "Planning & Design",
      category: "Architectural Fees",
      description: "Concept drawings and layout iterations",
      estimatedCost: "12000",
      actualCost: "9500",
    },
    {
      phaseName: "Structural & Rough-In",
      category: "Electrical",
      description: "Upgrade wiring and add dedicated appliance circuits",
      estimatedCost: "8500",
      actualCost: "0",
    },
    {
      phaseName: "Finishing & Styling",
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
      name: "Measure and Draft Layout",
      description: "Capture existing conditions and draft the new floorplan in detail.",
      status: "completed",
      progress: 100,
      phaseName: "Planning & Design",
      startDaysFromNow: -58,
      endDaysFromNow: -50,
      isPublic: true,
    },
    {
      name: "Select Finish Materials",
      description: "Source cabinetry, tile, and countertop samples for client approval.",
      status: "in_progress",
      progress: 60,
      phaseName: "Planning & Design",
      startDaysFromNow: -30,
      endDaysFromNow: -5,
      isPublic: true,
    },
    {
      name: "Install Electrical Rough-In",
      description: "Add recessed lighting and relocate appliance circuits as planned.",
      status: "in_progress",
      progress: 40,
      phaseName: "Structural & Rough-In",
      startDaysFromNow: -7,
      endDaysFromNow: 7,
      isPublic: false,
    },
    {
      name: "Paint Accent Walls",
      description: "Prime surfaces and apply the approved paint palette in key rooms.",
      status: "pending",
      progress: 0,
      phaseName: "Finishing & Styling",
      startDaysFromNow: 24,
      endDaysFromNow: 35,
      isPublic: true,
    },
  ];

  for (const sample of taskSamples) {
    if (taskMap.has(sample.name)) continue;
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
      phaseName: "Planning & Design",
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
      phaseName: "Structural & Rough-In",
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
      phaseName: "Finishing & Styling",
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
      { taskName: "Measure and Draft Layout", roomName: "Kitchen" },
      { taskName: "Install Electrical Rough-In", roomName: "Living Room" },
      { taskName: "Paint Accent Walls", roomName: "Primary Suite" },
      { taskName: "Select Finish Materials", roomName: "Kitchen" },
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
    {
      taskName: "Install Electrical Rough-In",
      photoUrl: resolveSampleAsset("taskElectrical"),
      caption: "Fresh wiring installed ahead of inspections",
      order: 1,
    },
    {
      taskName: "Paint Accent Walls",
      photoUrl: resolveSampleAsset("taskLayoutSketch"),
      caption: "Color samples taped for final approval",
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
    const existingPhotoKeys = new Set<string>(existingTaskPhotosArr.map((photo: any) => `${photo.taskId}:${photo.photoUrl}`));

    for (const sample of taskPhotoSamples) {
      const taskId = taskMap.get(sample.taskName);
      if (!taskId) continue;
      const key = `${taskId}:${sample.photoUrl}`;
      if (existingPhotoKeys.has(key)) continue;
      await db.insert(taskPhotos).values({
        id: randomUUID(),
        taskId,
        photoUrl: sample.photoUrl,
        caption: sample.caption,
        order: sample.order,
      });
      existingPhotoKeys.add(key);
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
      taskName: "Install Electrical Rough-In",
      amount: "4200",
      description: "Electrical materials and licensed labor",
      receiptUrls: [
        resolveSampleAsset("taskElectrical"),
      ],
      vendorName: "BrightSpark Electric",
      paidDaysFromNow: -2,
    },
    {
      taskName: "Select Finish Materials",
      amount: "1800",
      description: "Tile, countertop, and hardware samples",
      receiptUrls: [] as string[],
      vendorName: "Demo Vendor",
      paidDaysFromNow: -14,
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
      title: "Open Shelving Concept",
      description: "Replace upper cabinets with oak shelving and concealed lighting.",
      status: "approved",
      verified: true,
      estimatedCost: "4500",
      actualCost: "4200",
      imageUrls: [
        resolveSampleAsset("ideaKitchen"),
      ],
      taskName: "Select Finish Materials",
      isPublic: true,
    },
    {
      title: "Statement Lighting Plan",
      description: "Introduce sculptural pendants and smart dimmers for mood control.",
      status: "in_progress",
      verified: false,
      estimatedCost: "6800",
      actualCost: "0",
      imageUrls: [
        resolveSampleAsset("ideaBacksplash"),
      ],
      taskName: "Install Electrical Rough-In",
      isPublic: true,
    },
  ];

  for (const sample of ideaSamples) {
    if (ideaMap.has(sample.title)) continue;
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
      imageUrls: sample.imageUrls,
      isPublic: sample.isPublic ? 1 : 0,
      createdById: ownerUserId,
    });
    ideaMap.set(sample.title, ideaId);
  }

  const ideaIds = Array.from(ideaMap.values());

  // Votes
  if (ideaIds.length) {
    const existingVotesArr = await db
      .select()
      .from(votes)
      .where(inArray(votes.ideaId, ideaIds));
    const voteKeys = new Set<string>(existingVotesArr.map((vote: any) => `${vote.ideaId}:${vote.userId}`));

    const voteSamples = [
      { ideaTitle: "Open Shelving Concept", userId: ownerUserId, value: 1 },
      { ideaTitle: "Open Shelving Concept", userId: collaboratorId, value: 1 },
      { ideaTitle: "Statement Lighting Plan", userId: collaboratorId, value: 1 },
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
