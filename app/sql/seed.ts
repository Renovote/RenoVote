import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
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
  costItems,
  phases,
  sessions,
  users,
} from "@shared/drizzle-schema";
import { db } from "../server/db";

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
    sessions,
  ];

  for (const table of tables) {
    await db.delete(table);
  }
  console.log("Existing data wiped before seeding.");
}

export async function seedDatabase(options: { force?: boolean } = {}) {
  const { force = false } = options;
  const defaultUserId = process.env.DEFAULT_USER_ID ?? "demo-user";
  const defaultEmail = process.env.DEFAULT_USER_EMAIL ?? "demo@example.com";
  const defaultTenant = process.env.DEFAULT_TENANT_ID ?? "demo-tenant";

  if (force) {
    await wipeSeedData();
  }

  const existingUser = await db.query.users.findFirst({
    where: eq(users.id, defaultUserId),
  });

  if (!existingUser) {
    await db.insert(users).values({
      id: defaultUserId,
      email: defaultEmail,
      firstName: "Demo",
      lastName: "User",
      profileImageUrl: "",
    });
    console.log(`Seeded demo user ${defaultEmail} (${defaultUserId})`);
  }

  const existingAddress = await db.query.addresses.findFirst({
    where: eq(addresses.userId, defaultUserId),
  });

  let addressId = existingAddress?.id ?? randomUUID();

  if (!existingAddress) {
    await db.insert(addresses).values({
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
    });
    console.log("Seeded default address for demo user.");
  } else {
    addressId = existingAddress.id;
  }

  const existingProject = await db.query.projects.findFirst({
    where: eq(projects.addressId, addressId),
  });

  let projectId = existingProject?.id ?? randomUUID();

  if (!existingProject) {
    await db.insert(projects).values({
      id: projectId,
      addressId,
      name: "Sample Renovation Project",
      description: "Starter project seeded for local development",
      ownerId: defaultUserId,
      isPublic: true,
    });
    console.log("Seeded sample project.");
  } else {
    projectId = existingProject.id;
  }

  const existingMembership = await db.query.projectMembers.findFirst({
    where: eq(projectMembers.projectId, projectId),
  });

  if (!existingMembership) {
    await db.insert(projectMembers).values({
      id: randomUUID(),
      projectId,
      userId: defaultUserId,
      role: "owner",
    });
  }

  const existingAddressMembership = await db
    .query.addressMemberships
    .findFirst({
      where: eq(addressMemberships.addressId, addressId),
    });

  if (!existingAddressMembership) {
    await db.insert(addressMemberships).values({
      id: randomUUID(),
      addressId,
      userId: defaultUserId,
      role: "owner",
    });
  }

  const existingPublished = await db.query.publishedVersions.findFirst({
    where: eq(publishedVersions.projectId, projectId),
  });

  if (!existingPublished) {
    await db.insert(publishedVersions).values({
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
}

if (import.meta.main) {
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
