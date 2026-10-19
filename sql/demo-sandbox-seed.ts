import { randomUUID } from "node:crypto";
import {
  addressMemberships,
  addresses,
  floorplanAssets,
  projectMembers,
  projectVisibilitySettings,
  projects,
  users,
} from "@database/schema";
import { SAMPLE_ASSETS } from "./demo-assets";
import { seedSampleProjectContent } from "../server/sampleProjectContent";
import { seedDemoCottage } from "./demo-cottage-project";
import { DEMO_ADDRESS, DEMO_PROJECT } from "./demo-identity";
import { applyDemoShowcaseNotes } from "../server/demoShowcaseNotes";
import { buildAddressScope, buildProjectScope } from "../server/rbac";

/**
 * One visitor's private copy of the demo: their own account, address and
 * sample renovation, built by the same content seed the shared demo uses, so
 * it is the real thing and not a lookalike.
 *
 * Made for the public demo workspace (SEED_PROFILE=demo), where every visitor
 * gets one on arrival and edits it freely without anyone else seeing a change.
 * Nothing here is shared except the pictures (SAMPLE_ASSETS) and the fictional
 * collaborator, who is a member of every copy so voting and assigning have
 * someone to talk to. The copy is deleted whole, by deleting the user: every
 * table below cascades from it.
 *
 * Private and unpublished, on purpose. The public side of the demo is the one
 * shared showcase, which is static: nothing a visitor does reaches it, and a
 * visitor's edits are seen only by that visitor. Their own Public preview shows
 * them what publishing would look like, because the showcase settings below are
 * all on, as in the shared demo, but nothing is published until they choose to.
 * If one does, it still stays out of the gallery (see getPublicAddresses in
 * server/storage.ts): only the shared demo is listed.
 */
export interface SandboxSeedOptions {
  db: any;
  userId: string;
  collaboratorUserId: string;
}

export async function seedDemoSandbox({ db, userId, collaboratorUserId }: SandboxSeedOptions): Promise<{ addressId: string; projectId: string }> {
  const addressId = randomUUID();
  const projectId = randomUUID();
  const floorplanUrl = `/assets/${SAMPLE_ASSETS.floorplanBlueprint.objectKey}`;

  await db.insert(users).values({
    id: userId,
    email: `${userId}@demo.invalid`,
    name: "Demo Visitor",
    emailVerified: true,
    firstName: "Demo",
    lastName: "Visitor",
    profileImageUrl: "",
    // The practice address is the beginner's starter, never the demo's.
    exampleSeededAt: new Date(),
  });

  await db.insert(addresses).values({
    id: addressId,
    userId,
    ...DEMO_ADDRESS,
    isDefault: true,
    isPublic: false,
    floorplanUrl,
  });

  await db.insert(projects).values({
    id: projectId,
    addressId,
    name: DEMO_PROJECT.name,
    description: "Your own copy of the demo. Change anything; it is yours until it resets.",
    featuredImageUrl: `/assets/${SAMPLE_ASSETS.marketingHero.objectKey}`,
    startingImageUrl: `/assets/${SAMPLE_ASSETS.taskDemolitionBefore.objectKey}`,
    ownerId: userId,
    useAddressFloorplan: true,
    isDefault: true,
    isPublic: false,
  });

  await db.insert(floorplanAssets).values({
    id: randomUUID(),
    addressId,
    projectId,
    uploadedBy: userId,
    label: "Sample Floorplan",
    url: floorplanUrl,
  });

  await db.insert(projectMembers).values([
    { id: randomUUID(), projectId, userId, role: "owner", scope: buildProjectScope(projectId) },
    { id: randomUUID(), projectId, userId: collaboratorUserId, role: "collaborator", scope: buildProjectScope(projectId) },
  ]);
  await db.insert(addressMemberships).values([
    { id: randomUUID(), addressId, userId, role: "owner", scope: buildAddressScope(addressId) },
    { id: randomUUID(), addressId, userId: collaboratorUserId, role: "collaborator", scope: buildAddressScope(addressId) },
  ]);

  await seedSampleProjectContent({ db, projectId, addressId, ownerUserId: userId, collaboratorUserId });
  await applyDemoShowcaseNotes(db, projectId);

  // The same showcase settings the shared demo has: everything on, so the
  // visitor's own preview of the public page shows the whole renovation.
  await db.insert(projectVisibilitySettings).values({
    id: randomUUID(),
    projectId,
    defaultNewItemsPublic: false,
    showPricesPublic: true,
    showProgressPublic: true,
    showDatesPublic: true,
    showPhasesPublic: true,
    showTasksPublic: true,
    showIdeasPublic: true,
    showVendorsPublic: true,
    showCostItemsPublic: true,
    showFloorplanPublic: true,
    showFooterPublic: true,
    heroDisplayMode: "gallery",
  });
  await seedDemoCottage({ db, ownerUserId: userId, collaboratorUserId, shared: false });
  return { addressId, projectId };
}
