import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import {
  addresses,
  addressMemberships,
  projects,
  publishedVersions,
  projectMembers,
  projectInvitations,
  draftSnapshots,
  ideaVendors,
  votes,
  ideas,
  taskCosts,
  taskPhotos,
  taskRooms,
  tasks,
  floorplanRooms,
  floorplanAssets,
  costItems,
  phases,
  authSessions,
  users,
  vendors,
} from "@shared/drizzle-schema";
import { db } from "../server/db";
import { auth } from "../server/auth";
import { seedSampleAssets } from "./seed-assets";

export async function wipeSeedData() {
  const tables = [
    ideaVendors,
    projectInvitations,
    publishedVersions,
    draftSnapshots,
    votes,
    ideas,
    taskCosts,
    taskPhotos,
    taskRooms,
    tasks,
    floorplanRooms,
    costItems,
    phases,
    projectMembers,
    addressMemberships,
    addresses,
    users,
    authSessions,
  ];

  for (const table of tables) {
    await (db as any).delete(table);
  }
  console.log("Existing data wiped before seeding.");
}

export async function seedDatabase(options: { force?: boolean } = {}) {
  const { force = false } = options;
  const defaultUserId = process.env.DEFAULT_USER_ID ?? "demo-user";
  const defaultEmail = process.env.DEFAULT_USER_EMAIL ?? "demo@example.com";
  const collaboratorUserId = process.env.SEED_COLLABORATOR_ID ?? "demo-collaborator";
  const collaboratorEmail = process.env.SEED_COLLABORATOR_EMAIL ?? "collaborator@example.com";
  const defaultTenant = process.env.DEFAULT_TENANT_ID ?? "demo-tenant";
  const seededAdminEmail = process.env.SEED_ADMIN_EMAIL ?? "admin@example.com";
  const seededAdminPassword =
    process.env.SEED_ADMIN_PASSWORD ?? "password";
  const now = new Date();
  const daysFromNow = (days: number) => {
    const date = new Date(now);
    date.setDate(date.getDate() + days);
    return date;
  };

  if (force) {
    await wipeSeedData();
  }

  // Seed user
  const existingUserArr = await (db as any).select().from(users).where(eq(users.id, defaultUserId));
  const existingUser = existingUserArr[0];

  if (!existingUser) {
    await (db as any).insert(users).values({
      id: defaultUserId,
      email: defaultEmail,
      name: "Demo User",
      emailVerified: true,
      firstName: "Demo",
      lastName: "User",
      profileImageUrl: "",
    });
    console.log(`Seeded demo user ${defaultEmail} (${defaultUserId})`);
  } else {
    const shouldUpdateName =
      !existingUser.name || existingUser.name.trim().length === 0;
    const shouldUpdateEmailVerification =
      existingUser.emailVerified === null ||
      typeof existingUser.emailVerified === "undefined";
    if (shouldUpdateName || shouldUpdateEmailVerification) {
      await (db as any)
        .update(users)
        .set({
          ...(shouldUpdateName ? { name: "Demo User" } : {}),
          ...(shouldUpdateEmailVerification ? { emailVerified: true } : {}),
          updatedAt: new Date(),
        })
        .where(eq(users.id, defaultUserId));
    }
  }

  // Seed collaborator user
  const collaboratorUserArr = await (db as any).select().from(users).where(eq(users.id, collaboratorUserId));
  const collaboratorUser = collaboratorUserArr[0];

  if (!collaboratorUser) {
    await (db as any).insert(users).values({
      id: collaboratorUserId,
      email: collaboratorEmail,
      name: "Casey Collaborator",
      emailVerified: true,
      firstName: "Casey",
      lastName: "Collaborator",
      profileImageUrl: "",
    });
    console.log(`Seeded collaborator user ${collaboratorEmail} (${collaboratorUserId})`);
  }

  // Seed BetterAuth admin user with email/password credentials
  const existingAdminArr = await (db as any)
    .select()
    .from(users)
    .where(eq(users.email, seededAdminEmail));
  const existingAdmin = existingAdminArr[0];

  if (!existingAdmin) {
    try {
      await auth.api.signUpEmail({
        body: {
          name: "Admin User",
          email: seededAdminEmail,
          password: seededAdminPassword,
          rememberMe: false,
        },
        headers: new Headers(),
      });
      console.log(
        `Seeded admin credentials ${seededAdminEmail} / ${seededAdminPassword}`,
      );
    } catch (error) {
      console.error(
        "Failed to seed admin credentials via BetterAuth:",
        error,
      );
    }
  }

  // Seed address
  const existingAddressArr = await (db as any).select().from(addresses).where(eq(addresses.userId, defaultUserId));
  const existingAddress = existingAddressArr[0];

  let addressId = existingAddress?.id ?? randomUUID();

  const demoFloorplanUrl = "https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?auto=format&fit=crop&w=1200&q=80";

  if (!existingAddress) {
    await (db as any).insert(addresses).values({
      id: addressId,
      userId: defaultUserId,
      name: "Default Address",
      street: "123 Main St",
      city: "Sample City",
      state: "CA",
      zipCode: "94016",
      country: "United States",
      isDefault: true,
      isPublic: false,
      floorplanUrl: demoFloorplanUrl,
    });
    console.log("Seeded default address for demo user.");
  } else {
    addressId = existingAddress.id;
    if (!existingAddress.floorplanUrl) {
      await (db as any)
        .update(addresses)
        .set({ floorplanUrl: demoFloorplanUrl, updatedAt: new Date() })
        .where(eq(addresses.id, addressId));
    }
  }

  // Seed project
  const existingProjectArr = await (db as any).select().from(projects).where(eq(projects.addressId, addressId));
  const existingProject = existingProjectArr[0];

  let projectId = existingProject?.id ?? randomUUID();

  if (!existingProject) {
    await (db as any).insert(projects).values({
      id: projectId,
      addressId,
      name: "Sample Renovation Project",
      description: "Starter project seeded for local development",
      ownerId: defaultUserId,
      useAddressFloorplan: true,
      isDefault: true,
      isPublic: true,
    });
    console.log("Seeded sample project.");
  } else {
    projectId = existingProject.id;
    if (existingProject.useAddressFloorplan === null || typeof existingProject.useAddressFloorplan === "undefined") {
      await (db as any)
        .update(projects)
        .set({ useAddressFloorplan: true, updatedAt: new Date() })
        .where(eq(projects.id, projectId));
    }
    if (!existingProject.isDefault) {
      await (db as any)
        .update(projects)
        .set({ isDefault: true, updatedAt: new Date() })
        .where(eq(projects.id, projectId));
    }
  }

  // Seed floorplan asset for the address
  const existingAssetArr = await (db as any)
    .select()
    .from(floorplanAssets)
    .where(eq(floorplanAssets.addressId, addressId));

  if (!existingAssetArr.length) {
    await (db as any).insert(floorplanAssets).values({
      id: randomUUID(),
      addressId,
      projectId,
      uploadedBy: defaultUserId,
      label: "Sample Floorplan",
      url: demoFloorplanUrl,
    });
    console.log("Seeded sample floorplan asset.");
  }

  // Seed project member
  const existingMembershipArr = await (db as any)
    .select()
    .from(projectMembers)
    .where(eq(projectMembers.projectId, projectId));
  const hasOwnerMembership = existingMembershipArr.some((member: any) => member.userId === defaultUserId);
  const hasCollaboratorMembership = existingMembershipArr.some((member: any) => member.userId === collaboratorUserId);

  if (!hasOwnerMembership) {
    await (db as any).insert(projectMembers).values({
      id: randomUUID(),
      projectId,
      userId: defaultUserId,
      role: "owner",
    });
    console.log("Seeded owner membership for default user.");
  }

  if (!hasCollaboratorMembership) {
    await (db as any).insert(projectMembers).values({
      id: randomUUID(),
      projectId,
      userId: collaboratorUserId,
      role: "collaborator",
    });
    console.log("Seeded collaborator membership for sample user.");
  }

  // Seed address membership
  const existingAddressMembershipArr = await (db as any)
    .select()
    .from(addressMemberships)
    .where(eq(addressMemberships.addressId, addressId));
  const hasOwnerAddressMembership = existingAddressMembershipArr.some((member: any) => member.userId === defaultUserId);
  const hasCollaboratorAddressMembership = existingAddressMembershipArr.some((member: any) => member.userId === collaboratorUserId);

  if (!hasOwnerAddressMembership) {
    await (db as any).insert(addressMemberships).values({
      id: randomUUID(),
      addressId,
      userId: defaultUserId,
      role: "owner",
    });
    console.log("Seeded owner address membership for default user.");
  }

  if (!hasCollaboratorAddressMembership) {
    await (db as any).insert(addressMemberships).values({
      id: randomUUID(),
      addressId,
      userId: collaboratorUserId,
      role: "collaborator",
    });
    console.log("Seeded collaborator address membership for sample user.");
  }

  // Seed phases for the project
  const existingPhasesArr = await (db as any)
    .select()
    .from(phases)
    .where(eq(phases.projectId, projectId));
  const phaseMap = new Map<string, string>();
  for (const phase of existingPhasesArr) {
    phaseMap.set(phase.name, phase.id);
  }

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
    if (!phaseMap.has(sample.name)) {
      const phaseId = randomUUID();
      await (db as any).insert(phases).values({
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
  }

  const phaseIds = Array.from(phaseMap.values());

  // Seed cost items for phases
  const existingCostItemsArr = phaseIds.length
    ? await (db as any)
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
    const alreadyExists = existingCostItemsArr.some(
      (item: any) => item.phaseId === phaseId && item.category === sample.category,
    );
    if (!alreadyExists) {
      await (db as any).insert(costItems).values({
        id: randomUUID(),
        phaseId,
        category: sample.category,
        description: sample.description,
        estimatedCost: sample.estimatedCost,
        actualCost: sample.actualCost,
      });
    }
  }

  // Seed tasks
  const existingTaskArr = await (db as any)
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
    await (db as any).insert(tasks).values({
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

  // Seed floorplan rooms
  const existingRoomArr = await (db as any)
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
    await (db as any).insert(floorplanRooms).values({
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

  // Seed task-room assignments
  const taskRoomSamples = [
    { taskName: "Measure and Draft Layout", roomName: "Kitchen" },
    { taskName: "Install Electrical Rough-In", roomName: "Living Room" },
    { taskName: "Paint Accent Walls", roomName: "Primary Suite" },
    { taskName: "Select Finish Materials", roomName: "Kitchen" },
  ];

  if (taskIds.length && roomIds.length) {
    const existingTaskRoomsArr = await (db as any)
      .select()
      .from(taskRooms)
      .where(inArray(taskRooms.taskId, taskIds));
    const taskRoomKeys = new Set<string>(existingTaskRoomsArr.map((entry: any) => `${entry.taskId}:${entry.roomId}`));

    for (const sample of taskRoomSamples) {
      const taskId = taskMap.get(sample.taskName);
      const roomId = roomMap.get(sample.roomName);
      if (!taskId || !roomId) continue;
      const key = `${taskId}:${roomId}`;
      if (taskRoomKeys.has(key)) continue;
      await (db as any).insert(taskRooms).values({
        id: randomUUID(),
        taskId,
        roomId,
      });
      taskRoomKeys.add(key);
    }
  }

  // Seed task photos
  const taskPhotoSamples = [
    {
      taskName: "Install Electrical Rough-In",
      photoUrl: "https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=900&q=80",
      caption: "Fresh wiring installed ahead of inspections",
      order: 1,
    },
    {
      taskName: "Paint Accent Walls",
      photoUrl: "https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?auto=format&fit=crop&w=900&q=80",
      caption: "Color samples taped for final approval",
      order: 1,
    },
  ];

  const targetPhotoTaskIds = taskPhotoSamples
    .map((sample) => taskMap.get(sample.taskName))
    .filter((value): value is string => Boolean(value));

  const existingTaskPhotosArr = targetPhotoTaskIds.length
    ? await (db as any)
        .select()
        .from(taskPhotos)
        .where(inArray(taskPhotos.taskId, targetPhotoTaskIds))
    : [];
  const existingPhotoKeys = new Set<string>(existingTaskPhotosArr.map((photo: any) => `${photo.taskId}:${photo.photoUrl}`));

  for (const sample of taskPhotoSamples) {
    const taskId = taskMap.get(sample.taskName);
    if (!taskId) continue;
    const key = `${taskId}:${sample.photoUrl}`;
    if (existingPhotoKeys.has(key)) continue;
    await (db as any).insert(taskPhotos).values({
      id: randomUUID(),
      taskId,
      photoUrl: sample.photoUrl,
      caption: sample.caption,
      order: sample.order,
    });
    existingPhotoKeys.add(key);
  }

  // Seed published version
  const existingPublishedArr = await (db as any).select().from(publishedVersions).where(eq(publishedVersions.projectId, projectId));
  const existingPublished = existingPublishedArr[0];

  if (!existingPublished) {
    await (db as any).insert(publishedVersions).values({
      id: randomUUID(),
      projectId,
      label: "Initial Showcase",
      visibilitySettings: JSON.stringify({
        tenant: defaultTenant,
        publishedAt: new Date().toISOString(),
      }),
      publishedBy: defaultUserId,
      versionNumber: 1,
    });
    console.log("Seeded initial published project.");
  }

  // Seed vendors for the sample project
  const existingVendorArr = await (db as any)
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
      userId: defaultUserId,
    },
    {
      businessName: "BrightSpark Electric",
      contactName: "Luis Alvarez",
      email: "electrical@example.com",
      phone: "555-9876",
      website: "https://brightspark.example.com",
      description: "Licensed electricians specializing in remodels",
      userId: collaboratorUserId,
    },
  ];

  for (const sample of vendorSamples) {
    if (vendorMap.has(sample.businessName)) continue;
    const vendorId = randomUUID();
    await (db as any).insert(vendors).values({
      id: vendorId,
      userId: sample.userId,
      projectId,
      businessName: sample.businessName,
      contactName: sample.contactName,
      email: sample.email,
      phone: sample.phone,
      website: sample.website,
      logoUrl: "",
      description: sample.description,
    });
    vendorMap.set(sample.businessName, vendorId);
    console.log(`Seeded vendor ${sample.businessName}.`);
  }

  // Seed task costs (after vendors so vendor IDs are available)
  const taskCostSamples = [
    {
      taskName: "Install Electrical Rough-In",
      amount: "4200",
      description: "Electrical materials and licensed labor",
      receiptUrls: [
        "https://images.unsplash.com/photo-1523413229983-6c96830705be?auto=format&fit=crop&w=900&q=80",
      ],
      vendorName: "BrightSpark Electric",
      paidDaysFromNow: -2,
    },
    {
      taskName: "Select Finish Materials",
      amount: "1800",
      description: "Tile, countertop, and hardware samples",
      receiptUrls: [],
      vendorName: "Demo Vendor",
      paidDaysFromNow: -14,
    },
  ];

  const costTaskIds = taskCostSamples
    .map((sample) => taskMap.get(sample.taskName))
    .filter((value): value is string => Boolean(value));
  const existingTaskCostsArr = costTaskIds.length
    ? await (db as any)
        .select()
        .from(taskCosts)
        .where(inArray(taskCosts.taskId, costTaskIds))
    : [];
  const taskCostKeys = new Set<string>(existingTaskCostsArr.map((row: any) => `${row.taskId}:${row.description ?? ""}`));

  for (const sample of taskCostSamples) {
    const taskId = taskMap.get(sample.taskName);
    if (!taskId) continue;
    const key = `${taskId}:${sample.description}`;
    if (taskCostKeys.has(key)) continue;
    await (db as any).insert(taskCosts).values({
      id: randomUUID(),
      taskId,
      amount: sample.amount,
      description: sample.description,
      receiptUrls: sample.receiptUrls ?? [],
      vendorId: vendorMap.get(sample.vendorName) ?? null,
      paidDate: daysFromNow(sample.paidDaysFromNow),
    });
    taskCostKeys.add(key);
  }

  // Seed ideas linked to tasks
  const existingIdeasArr = await (db as any)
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
        "https://images.unsplash.com/photo-1505691723518-36a5ac3be353?auto=format&fit=crop&w=900&q=80",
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
        "https://images.unsplash.com/photo-1493663284031-b7e3aefcae8e?auto=format&fit=crop&w=900&q=80",
      ],
      taskName: "Install Electrical Rough-In",
      isPublic: true,
    },
  ];

  for (const sample of ideaSamples) {
    if (ideaMap.has(sample.title)) continue;
    const ideaId = randomUUID();
    await (db as any).insert(ideas).values({
      id: ideaId,
      projectId,
      taskId: taskMap.get(sample.taskName) ?? null,
      title: sample.title,
      description: sample.description,
      status: sample.status,
      verified: sample.verified ? 1 : 0,
      estimatedCost: sample.estimatedCost,
      actualCost: sample.actualCost,
      imageUrls: sample.imageUrls ?? [],
      isPublic: sample.isPublic ? 1 : 0,
      createdById: defaultUserId,
    });
    ideaMap.set(sample.title, ideaId);
  }

  const ideaIds = Array.from(ideaMap.values());

  // Seed votes for ideas
  const voteSamples = [
    { ideaTitle: "Open Shelving Concept", userId: defaultUserId, value: 1 },
    { ideaTitle: "Open Shelving Concept", userId: collaboratorUserId, value: 1 },
    { ideaTitle: "Statement Lighting Plan", userId: collaboratorUserId, value: 1 },
  ];

  const existingVotesArr = ideaIds.length
    ? await (db as any)
        .select()
        .from(votes)
        .where(inArray(votes.ideaId, ideaIds))
    : [];
  const voteKeys = new Set<string>(existingVotesArr.map((vote: any) => `${vote.ideaId}:${vote.userId}`));

  for (const sample of voteSamples) {
    const ideaId = ideaMap.get(sample.ideaTitle);
    if (!ideaId) continue;
    const key = `${ideaId}:${sample.userId}`;
    if (voteKeys.has(key)) continue;
    await (db as any).insert(votes).values({
      id: randomUUID(),
      ideaId,
      userId: sample.userId,
      value: sample.value,
    });
    voteKeys.add(key);
  }

  // Link ideas to vendors
  const ideaVendorSamples = [
    { ideaTitle: "Open Shelving Concept", vendorName: "Demo Vendor" },
    { ideaTitle: "Statement Lighting Plan", vendorName: "BrightSpark Electric" },
  ];

  if (ideaIds.length) {
    const existingIdeaVendorsArr = await (db as any)
      .select()
      .from(ideaVendors)
      .where(inArray(ideaVendors.ideaId, ideaIds));
    const ideaVendorKeys = new Set<string>(existingIdeaVendorsArr.map((row: any) => `${row.ideaId}:${row.vendorId}`));

    for (const sample of ideaVendorSamples) {
      const ideaId = ideaMap.get(sample.ideaTitle);
      const vendorId = vendorMap.get(sample.vendorName);
      if (!ideaId || !vendorId) continue;
      const key = `${ideaId}:${vendorId}`;
      if (ideaVendorKeys.has(key)) continue;
      await (db as any).insert(ideaVendors).values({
        id: randomUUID(),
        ideaId,
        vendorId,
      });
      ideaVendorKeys.add(key);
    }
  }

  // Seed a pending project invitation
  const pendingInviteEmail = process.env.SEED_PENDING_INVITE_EMAIL ?? "pending-member@example.com";
  const existingProjectInvites = await (db as any)
    .select()
    .from(projectInvitations)
    .where(eq(projectInvitations.projectId, projectId));
  const hasPendingInvite = existingProjectInvites.some(
    (invite: any) => invite.email === pendingInviteEmail && invite.status === "pending",
  );

  if (!hasPendingInvite) {
    await (db as any).insert(projectInvitations).values({
      id: randomUUID(),
      projectId,
      email: pendingInviteEmail,
      role: "viewer",
      status: "pending",
      token: randomUUID(),
      invitedBy: defaultUserId,
      expiresAt: daysFromNow(14),
    });
    console.log(`Seeded pending invitation for ${pendingInviteEmail}.`);
  }

  try {
    await seedSampleAssets({ force });
  } catch (error) {
    console.warn(
      "Sample asset seeding failed; UI placeholders may be missing.",
      error,
    );
  }
}

if (require.main === module) {
  const force = process.env.DB_FORCE_RESEED === "true";
  seedDatabase({ force })
    .then(() => {
      console.log("Database seeded successfully.");
      process.exit(0);
    })
    .catch((error) => {
      console.error("Seeding failed:", error);
      process.exit(1);
    });
}
