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

  // Seed vendor for the sample project
  const existingVendorArr = await (db as any).select().from(vendors).where(eq(vendors.projectId, projectId));
  const existingVendor = existingVendorArr[0];

  if (!existingVendor) {
    await (db as any).insert(vendors).values({
      id: randomUUID(),
      userId: defaultUserId,
      projectId,
      businessName: "Demo Vendor",
      contactName: "Jane Doe",
      email: "vendor@example.com",
      phone: "555-1234",
      website: "https://vendor.example.com",
      logoUrl: "",
      description: "Demo vendor for seeded project",
    });
    console.log("Seeded demo vendor for sample project.");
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
