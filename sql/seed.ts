import { randomUUID } from "node:crypto";
import { isDemoProfile, runtimeConfig } from "../server/config/runtime";
import { and, eq } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import {
  addresses,
  addressMemberships,
  projects,
  publishedVersions,
  projectVisibilitySettings,
  projectMembers,
  projectInvitations,
  draftSnapshots,
  ideaVendors,
  ideaScores,
  ideas,
  featuredItems,
  taskCosts,
  taskPhotos,
  taskRooms,
  tasks,
  floorplanRooms,
  floorplanAssets,
  costItems,
  phases,
  authSessions,
  authAccounts,
  users,
  vendors,
} from "@database/schema";
import { db } from "../server/db";
import { auth } from "../server/auth";
import { seedSampleAssets } from "./seed-assets";
import { SAMPLE_ASSETS } from "./demo-assets";
import { seedSampleProjectContent } from "../server/sampleProjectContent";
import { applyDemoShowcaseNotes } from "../server/demoShowcaseNotes";
import { seedDemoCottage, COTTAGE_ADDRESS } from "./demo-cottage-project";
import { DEMO_ADDRESS, DEMO_PROJECT, DEMO_SNAPSHOT } from "./demo-identity";
import { buildAddressScope, buildProjectScope } from "../server/rbac";

export async function wipeSeedData() {
  const tables = [
    ideaVendors,
    featuredItems,
    projectInvitations,
    publishedVersions,
    draftSnapshots,
    ideaScores,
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

// Falls back to a well-known password so a plain `just dev` / `bun run dev`
// has a working login out of the box. Never applied in production, where an
// operator must opt in explicitly via SEED_DEMO_PASSWORD (or use
// SEED_ADMIN_EMAIL/SEED_ADMIN_PASSWORD for a real account instead).
const DEFAULT_LOCAL_DEV_PASSWORD = "demo1234";

/**
 * Whether the demo seed ran to the end. Its last step publishes the sample
 * project, and the public pages serve only a published snapshot, so a demo
 * without one is a demo whose first start was cut short, whatever else is in
 * the database. Judging by that, and not by whether the demo user exists, is
 * what lets a half-seeded demo finish: the user is created first, so after a
 * start that stopped part-way every later start saw "the user exists" and left
 * the rest undone for good.
 */
export async function isDemoSeedComplete(): Promise<boolean> {
  const defaultUserId = process.env.DEFAULT_USER_ID ?? "demo-user";
  const owned = await (db as any).select({ id: projects.id }).from(projects).where(eq(projects.ownerId, defaultUserId));
  if (!owned.length) return false;
  // Every project the demo owns must be published, and the second house must exist.
  for (const project of owned) {
    const [published] = await (db as any).select({ id: publishedVersions.id }).from(publishedVersions)
      .where(and(eq(publishedVersions.projectId, project.id), eq(publishedVersions.isLatestPublished, true))).limit(1);
    if (!published) return false;
  }
  const [cottage] = await (db as any).select({ id: addresses.id }).from(addresses)
    .where(and(eq(addresses.userId, defaultUserId), eq(addresses.name, COTTAGE_ADDRESS.name))).limit(1);
  return Boolean(cottage);
}

/** Create or reset the explicit local-demo credential without touching other data. */
export async function seedDemoCredentials(): Promise<void> {
  const explicitPassword = process.env.SEED_DEMO_PASSWORD?.trim();
  const isProduction = process.env.NODE_ENV === "production";
  const passwordInput = explicitPassword || (isProduction ? undefined : DEFAULT_LOCAL_DEV_PASSWORD);
  if (!passwordInput) {
    return;
  }

  const defaultUserId = process.env.DEFAULT_USER_ID ?? "demo-user";
  const defaultEmail = process.env.DEFAULT_USER_EMAIL ?? "demo@example.com";
  const credentialAccounts = await (db as any)
    .select()
    .from(authAccounts)
    .where(
      and(
        eq(authAccounts.userId, defaultUserId),
        eq(authAccounts.providerId, "credential"),
      ),
    );
  const password = await hashPassword(passwordInput);
  const credentialAccount = credentialAccounts[0];

  if (credentialAccount) {
    await (db as any)
      .update(authAccounts)
      .set({ password, updatedAt: new Date() })
      .where(eq(authAccounts.id, credentialAccount.id));
  } else {
    await (db as any).insert(authAccounts).values({
      userId: defaultUserId,
      providerId: "credential",
      accountId: defaultUserId,
      password,
    });
  }
  console.log(`Seeded demo credentials for ${defaultEmail}.`);
}

/** Provision the configured login without creating any sample content.
 * Existing accounts keep their password; reset explicitly to recreate them.
 */
export async function seedConfiguredAdmin(): Promise<void> {
  const { email, password } = runtimeConfig.seedAdmin;
  if (!password) return;
  const existing = await (db as any).select().from(users).where(eq(users.email, email));
  if (existing.length) return;
  await auth.api.signUpEmail({
    body: { name: "Admin User", email, password, rememberMe: false },
    headers: new Headers(),
  });
  console.log(`Seeded admin account ${email}.`);
}

/** An explicit local demo also needs content for a separately configured admin login. */
export async function seedConfiguredAdminDemo(): Promise<void> {
  if (!process.env.SEED_DEMO_PASSWORD?.trim() || !runtimeConfig.seedAdmin.password) return;

  const [admin] = await (db as any).select().from(users).where(eq(users.email, runtimeConfig.seedAdmin.email));
  if (!admin || admin.id === (process.env.DEFAULT_USER_ID ?? "demo-user")) return;

  const adminAddresses = await (db as any).select().from(addresses).where(eq(addresses.userId, admin.id));
  const existingProjects = await (db as any).select({ id: projects.id }).from(projects).where(eq(projects.ownerId, admin.id));
  if (existingProjects.length) return;

  const address = adminAddresses.find((item: any) => item.isDefault) ?? adminAddresses[0];
  const addressId = address?.id ?? randomUUID();
  if (!address) {
    await (db as any).insert(addresses).values({
      id: addressId, userId: admin.id, name: "Default Address", street: "123 Main St",
      city: "Sample City", state: "CA", zipCode: "94016", country: "United States",
      isDefault: true, isPublic: true,
    });
  }

  const projectId = randomUUID();
  await (db as any).insert(projects).values({
    id: projectId, addressId, ownerId: admin.id, name: "Sample Renovation Project",
    description: "Starter project seeded for local development",
    featuredImageUrl: `/assets/${SAMPLE_ASSETS.marketingHero.objectKey}`,
    startingImageUrl: `/assets/${SAMPLE_ASSETS.taskDemolitionBefore.objectKey}`,
    useAddressFloorplan: true, isDefault: true, isPublic: address ? Boolean(address.isPublic) : true,
  });
  await (db as any).insert(projectMembers).values({
    id: randomUUID(), projectId, userId: admin.id, role: "owner", scope: buildProjectScope(projectId),
  });
  await seedSampleProjectContent({ db, projectId, addressId, ownerUserId: admin.id });
  console.log(`Seeded local demo project for configured admin ${runtimeConfig.seedAdmin.email}.`);
}

export async function seedDatabase(options: { force?: boolean } = {}) {
  const { force = false } = options;
  const defaultUserId = process.env.DEFAULT_USER_ID ?? "demo-user";
  const defaultEmail = process.env.DEFAULT_USER_EMAIL ?? "demo@example.com";
  const collaboratorUserId = process.env.SEED_COLLABORATOR_ID ?? "demo-collaborator";
  const collaboratorEmail = process.env.SEED_COLLABORATOR_EMAIL ?? "collaborator@example.com";
  const defaultTenant = process.env.DEFAULT_TENANT_ID ?? "demo-tenant";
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

  await seedDemoCredentials();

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

  await seedConfiguredAdmin();

  // Seed address
  const existingAddressArr = await (db as any).select().from(addresses).where(eq(addresses.userId, defaultUserId));
  const existingAddress = existingAddressArr[0];

  let addressId = existingAddress?.id ?? randomUUID();

  const demoFloorplanUrl = `/assets/${SAMPLE_ASSETS.floorplanBlueprint.objectKey}`;

  if (!existingAddress) {
    await (db as any).insert(addresses).values({
      id: addressId,
      userId: defaultUserId,
      ...(isDemoProfile
        ? DEMO_ADDRESS
        : { name: "Default Address", street: "123 Main St", city: "Sample City", state: "CA", zipCode: "94016", country: "United States" }),
      isDefault: true,
      isPublic: true,
      floorplanUrl: demoFloorplanUrl,
    });
    console.log("Seeded default address for demo user.");
  } else {
    addressId = existingAddress.id;
    if (!existingAddress.floorplanUrl || existingAddress.floorplanUrl === "/assets/designs/floorplan-blueprint.png" || !existingAddress.isPublic) {
      await (db as any)
        .update(addresses)
        .set({ floorplanUrl: demoFloorplanUrl, isPublic: true, updatedAt: new Date() })
        .where(eq(addresses.id, addressId));
    }
  }

  // Seed project
  const existingProjectArr = await (db as any).select().from(projects).where(eq(projects.addressId, addressId));
  const existingProject = existingProjectArr[0];

  let projectId = existingProject?.id ?? randomUUID();
  const demoFeaturedImageUrl = `/assets/${SAMPLE_ASSETS.marketingHero.objectKey}`;
  const demoStartingImageUrl = `/assets/${SAMPLE_ASSETS.taskDemolitionBefore.objectKey}`;

  if (!existingProject) {
    await (db as any).insert(projects).values({
      id: projectId,
      addressId,
      ...(isDemoProfile ? DEMO_PROJECT : { name: "Sample Renovation Project", description: "Starter project seeded for local development" }),
      featuredImageUrl: demoFeaturedImageUrl,
      startingImageUrl: demoStartingImageUrl,
      ownerId: defaultUserId,
      useAddressFloorplan: true,
      isDefault: true,
      isPublic: true,
    });
    console.log("Seeded sample project.");
  } else {
    projectId = existingProject.id;
    if (!existingProject.startingImageUrl) {
      await (db as any).update(projects)
        .set({ startingImageUrl: demoStartingImageUrl, updatedAt: new Date() })
        .where(eq(projects.id, projectId));
    }
    if (!existingProject.featuredImageUrl) {
      await (db as any).update(projects)
        .set({ featuredImageUrl: demoFeaturedImageUrl, updatedAt: new Date() })
        .where(eq(projects.id, projectId));
    }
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
  } else {
    for (const asset of existingAssetArr) {
      if (asset.url === "/assets/designs/floorplan-blueprint.png") {
        await (db as any)
          .update(floorplanAssets)
          .set({ url: demoFloorplanUrl })
          .where(eq(floorplanAssets.id, asset.id));
      }
    }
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
      scope: buildProjectScope(projectId),
    });
    console.log("Seeded owner membership for default user.");
  }

  if (!hasCollaboratorMembership) {
    await (db as any).insert(projectMembers).values({
      id: randomUUID(),
      projectId,
      userId: collaboratorUserId,
      role: "collaborator",
      scope: buildProjectScope(projectId),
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
      scope: buildAddressScope(addressId),
    });
    console.log("Seeded owner address membership for default user.");
  }

  if (!hasCollaboratorAddressMembership) {
    await (db as any).insert(addressMemberships).values({
      id: randomUUID(),
      addressId,
      userId: collaboratorUserId,
      role: "collaborator",
      scope: buildAddressScope(addressId),
    });
    console.log("Seeded collaborator address membership for sample user.");
  }

  await seedSampleProjectContent({
    db,
    projectId,
    addressId,
    ownerUserId: defaultUserId,
    collaboratorUserId,
  });
  await applyDemoShowcaseNotes(db, projectId);

  // The local demo exercises the optional public showcase paths.
  const demoVisibility = await (db as any)
    .select()
    .from(projectVisibilitySettings)
    .where(eq(projectVisibilitySettings.projectId, projectId));
  if (demoVisibility[0]) {
    await (db as any)
      .update(projectVisibilitySettings)
      .set({ showVendorsPublic: true, showCostItemsPublic: true, heroDisplayMode: "gallery", updatedAt: new Date() })
      .where(eq(projectVisibilitySettings.projectId, projectId));
  } else {
    await (db as any).insert(projectVisibilitySettings).values({
      id: randomUUID(), projectId, defaultNewItemsPublic: false,
      showPricesPublic: true, showProgressPublic: true, showDatesPublic: true,
      showPhasesPublic: true, showTasksPublic: true, showIdeasPublic: true,
      showVendorsPublic: true, showCostItemsPublic: true, showFloorplanPublic: true,
      showFooterPublic: true, heroDisplayMode: "gallery",
    });
  }

  // A public flag alone is not enough for the public showcase. The public
  // routes intentionally serve the latest published snapshot, so make the
  // local sample project immediately explorable after a fresh seed.
  const existingPublished = await (db as any)
    .select()
    .from(publishedVersions)
    .where(eq(publishedVersions.projectId, projectId));
  if (!existingPublished.some((version: any) => version.isLatestPublished)) {
    const seededPhases = await (db as any).select().from(phases).where(eq(phases.projectId, projectId));
    const seededTasks = await (db as any).select().from(tasks).where(eq(tasks.projectId, projectId));
    const seededIdeas = await (db as any).select().from(ideas).where(eq(ideas.projectId, projectId));
    const seededFeaturedItems = (await Promise.all(seededIdeas.map((idea: any) => (db as any).select().from(featuredItems).where(eq(featuredItems.ideaId, idea.id))))).flat();
    const seededProject = (await (db as any).select().from(projects).where(eq(projects.id, projectId)))[0];
    const seededCostItems = (await Promise.all(seededPhases.map((phase: any) => (db as any).select().from(costItems).where(eq(costItems.phaseId, phase.id))))).flat();
    const seededTaskCosts = (await Promise.all(seededTasks.map((task: any) => (db as any).select().from(taskCosts).where(eq(taskCosts.taskId, task.id))))).flat();
    const seededTaskPhotoGroups = await Promise.all(seededTasks.map((task: any) => (db as any).select().from(taskPhotos).where(eq(taskPhotos.taskId, task.id)).orderBy(taskPhotos.order)));
    const seededRooms = await (db as any).select().from(floorplanRooms).where(eq(floorplanRooms.addressId, addressId));
    const visibilitySettings = await (db as any)
      .select()
      .from(projectVisibilitySettings)
      .where(eq(projectVisibilitySettings.projectId, projectId));
    await (db as any).insert(publishedVersions).values({
      id: randomUUID(),
      projectId,
      versionNumber: existingPublished.length + 1,
      isSnapshot: true,
      isLatestPublished: true,
      ...(isDemoProfile
        ? DEMO_SNAPSHOT
        : { label: "Initial local demo", description: "Initial public share of the local renovation demo." }),
      phases: seededPhases,
      tasks: seededTasks,
      ideas: seededIdeas,
      visibilitySettings: visibilitySettings[0] ?? {},
      phaseOverrides: [],
      taskOverrides: [],
      ideaOverrides: [],
      projectSnapshot: seededProject,
      costItems: seededCostItems,
      taskCosts: seededTaskCosts,
      featuredItems: seededFeaturedItems,
      taskPhotos: seededTaskPhotoGroups.flat(),
      floorplanRooms: seededRooms,
      publishedBy: defaultUserId,
    });
    console.log("Seeded initial public snapshot for sample project.");
  } else {
    // Keep an existing local demo snapshot aligned with the seeded optional
    // sharing settings. Public showcase routes intentionally read this
    // snapshot rather than the draft settings row.
    const latestPublished = existingPublished.find((version: any) => version.isLatestPublished);
    const currentVisibility = (await (db as any)
      .select()
      .from(projectVisibilitySettings)
      .where(eq(projectVisibilitySettings.projectId, projectId)))[0];
    if (latestPublished && currentVisibility) {
      const currentPhases = await (db as any).select().from(phases).where(eq(phases.projectId, projectId));
      const currentTasks = await (db as any).select().from(tasks).where(eq(tasks.projectId, projectId));
      const currentCostItems = (await Promise.all(currentPhases.map((phase: any) =>
        (db as any).select().from(costItems).where(eq(costItems.phaseId, phase.id))))).flat();
      const currentTaskCosts = (await Promise.all(currentTasks.map((task: any) =>
        (db as any).select().from(taskCosts).where(eq(taskCosts.taskId, task.id))))).flat();
      const currentTaskPhotos = (await Promise.all(currentTasks.map((task: any) =>
        (db as any).select().from(taskPhotos).where(eq(taskPhotos.taskId, task.id)).orderBy(taskPhotos.order)))).flat();
      const currentIdeas = await (db as any).select().from(ideas).where(eq(ideas.projectId, projectId));
      const currentFeaturedItems = (await Promise.all(currentIdeas.map((idea: any) =>
        (db as any).select().from(featuredItems).where(eq(featuredItems.ideaId, idea.id))))).flat();
      const currentProject = (await (db as any).select().from(projects).where(eq(projects.id, projectId)))[0];
      await (db as any)
        .update(publishedVersions)
        .set({
          visibilitySettings: currentVisibility,
          projectSnapshot: currentProject,
          phases: currentPhases,
          tasks: currentTasks,
          ideas: currentIdeas,
          costItems: currentCostItems,
          taskCosts: currentTaskCosts,
          featuredItems: currentFeaturedItems,
          taskPhotos: currentTaskPhotos,
        })
        .where(eq(publishedVersions.id, latestPublished.id));
      console.log("Updated public demo snapshot visibility settings.");
    }
  }

  // The demo shows a second house and a second kind of renovation beside the kitchen.
  if (isDemoProfile) {
    await seedDemoCottage({ db, ownerUserId: defaultUserId, collaboratorUserId, shared: true });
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
      scope: buildProjectScope(projectId),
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

// Deliberately doesn't compare against import.meta — once this module is
// bundled together with a larger entrypoint (e.g. dist/node-entry.js),
// every merged module's import.meta collapses to that same bundle, which
// would make this guard fire on every boot and kill the process. Checking
// the invoked script path itself survives bundling correctly.
if (process.argv[1]?.endsWith("sql/seed.ts")) {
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
