import { groupPublicAddresses } from "./services/public-addresses";
import { getEntitlements } from "./entitlements";
import type { PublicAddress } from "../contracts/public-addresses";
import type { IdeaLinks, IdeaScoreSummary } from "../contracts/decisions";
import { withIdeaLinks } from "./idea-links";
import {
  users,
  addresses,
  addressMemberships,
  addressInvitations,
  projects,
  phases,
  ideas,
  featuredItems,
  ideaScores,
  promotions,
  categories,
  ideaCategories,
  ideaRooms,
  floorplanRooms,
  floorplanAssets,
  costItems,
  projectVisibilitySettings,
  phaseVisibilityOverrides,
  ideaVisibilityOverrides,
  publishedVersions,
  draftSnapshots,
  tasks,
  taskRooms,
  taskPhotos,
  taskCosts,
  vendors,
  taskVisibilityOverrides,
  projectMembers,
  projectInvitations,
  type User,
  type UpsertUser,
  type Address,
  type InsertAddress,
  type AddressMembership,
  type InsertAddressMembership,
  type AddressInvitation,
  type InsertAddressInvitation,
  type Project,
  type InsertProject,
  type Phase,
  type InsertPhase,
  type Idea,
  type InsertIdea,
  type FeaturedItem,
  type InsertFeaturedItem,
  type Category,
  type InsertCategory,
  type FloorplanRoom,
  type InsertFloorplanRoom,
  type FloorplanAsset,
  type InsertFloorplanAsset,
  type CostItem,
  type InsertCostItem,
  type ProjectVisibilitySettings,
  type InsertProjectVisibilitySettings,
  type PhaseVisibilityOverride,
  type InsertPhaseVisibilityOverride,
  type IdeaVisibilityOverride,
  type InsertIdeaVisibilityOverride,
  type PublishedVersion,
  type InsertPublishedVersion,
  type DraftSnapshot,
  type InsertDraftSnapshot,
  type Task,
  type InsertTask,
  type TaskRoom,
  type InsertTaskRoom,
  type TaskPhoto,
  type InsertTaskPhoto,
  type TaskCost,
  type InsertTaskCost,
  type Vendor,
  type InsertVendor,
  type TaskVisibilityOverride,
  type InsertTaskVisibilityOverride,
  type ProjectMember,
  type InsertProjectMember,
  type ProjectInvitation,
  type InsertProjectInvitation,
  type ProjectMemberWithUser,
  type EmailTemplateOverride,
  type UpsertEmailTemplateOverride,
  emailTemplateOverrides,
  authAccounts,
} from "@database/schema";
import { db } from "./db";
import { eq, and, desc, inArray, isNull, notLike, sql } from "drizzle-orm";
import { isDemoProfile } from "./config/runtime";
import { SANDBOX_PREFIX } from "./config/demo-sandbox-policy";
import { buildAddressScope, buildProjectScope } from "./rbac";

function computeDisplayName(
  input: Partial<UpsertUser>,
  existing?: User | null,
): string | undefined {
  if (typeof input.name === "string") {
    const trimmed = input.name.trim();
    if (trimmed.length) {
      return trimmed;
    }
  }

  const first = (input.firstName ?? existing?.firstName ?? "").trim();
  const last = (input.lastName ?? existing?.lastName ?? "").trim();
  const combined = [first, last].filter(Boolean).join(" ").trim();
  if (combined.length) {
    return combined;
  }

  const fallback = (
    existing?.name ??
    input.email ??
    existing?.email ??
    ""
  ).trim();
  return fallback.length ? fallback : undefined;
}

type AddressMembershipInput = Omit<InsertAddressMembership, "scope"> & { scope?: string };
type ProjectMemberInput = Omit<InsertProjectMember, "scope"> & { scope?: string };
type ProjectInvitationInput = Omit<InsertProjectInvitation, "scope"> & { scope?: string };
type AddressInvitationInput = Omit<InsertAddressInvitation, "scope"> & { scope?: string };

/** An idea with the status and task links derived from its decisions (see idea-links.ts). */
export type IdeaWithLinks = Idea & IdeaLinks;

export interface IStorage {
  // User operations (required for Replit Auth)
  getUser(id: string): Promise<User | undefined>;
  getUserByEmail(email: string): Promise<User | undefined>;
  upsertCredentialAccount(userId: string, hashedPassword: string): Promise<void>;
  upsertUser(user: UpsertUser): Promise<User>;
  updateUser(id: string, user: Partial<UpsertUser>): Promise<User>;

  // Address operations
  getAddress(id: string): Promise<Address | undefined>;
  getAddressesByUserId(userId: string): Promise<Address[]>;
  createAddress(address: InsertAddress): Promise<Address>;
  updateAddress(id: string, address: Partial<InsertAddress>): Promise<Address>;
  deleteAddress(id: string): Promise<void>;
  setDefaultAddress(userId: string, addressId: string): Promise<void>;

  // Address membership operations
  getAddressMembership(addressId: string, userId: string): Promise<AddressMembership | undefined>;
  getAddressMemberships(addressId: string): Promise<AddressMembership[]>;
  getAddressesByMemberId(userId: string): Promise<Address[]>;
  createAddressMembership(membership: AddressMembershipInput): Promise<AddressMembership>;
  updateAddressMembershipRole(addressId: string, userId: string, role: 'owner' | 'manager' | 'collaborator' | 'viewer'): Promise<AddressMembership>;
  deleteAddressMembership(addressId: string, userId: string): Promise<void>;

  // Project member operations
  getProjectMember(projectId: string, userId: string): Promise<ProjectMember | undefined>;
  getProjectMembers(projectId: string): Promise<ProjectMemberWithUser[]>;
  getProjectsByMemberId(userId: string): Promise<Project[]>;
  createProjectMember(member: ProjectMemberInput): Promise<ProjectMember>;
  updateProjectMemberRole(projectId: string, userId: string, role: 'owner' | 'manager' | 'collaborator' | 'viewer'): Promise<ProjectMember>;
  deleteProjectMember(projectId: string, userId: string): Promise<void>;

  // Project invitation operations
  getProjectInvitation(id: string): Promise<ProjectInvitation | undefined>;
  getProjectInvitationByToken(token: string): Promise<ProjectInvitation | undefined>;
  getProjectInvitations(projectId: string): Promise<ProjectInvitation[]>;
  getPendingInvitationsByEmail(email: string): Promise<ProjectInvitation[]>;
  createProjectInvitation(invitation: ProjectInvitationInput): Promise<ProjectInvitation>;
  updateProjectInvitation(id: string, invitation: Partial<InsertProjectInvitation>): Promise<ProjectInvitation>;
  deleteProjectInvitation(id: string): Promise<void>;

  // Address invitation operations
  getAddressInvitation(id: string): Promise<AddressInvitation | undefined>;
  getAddressInvitationByToken(token: string): Promise<AddressInvitation | undefined>;
  getAddressInvitations(addressId: string): Promise<AddressInvitation[]>;
  createAddressInvitation(invitation: AddressInvitationInput): Promise<AddressInvitation>;
  updateAddressInvitation(id: string, invitation: Partial<InsertAddressInvitation>): Promise<AddressInvitation>;
  deleteAddressInvitation(id: string): Promise<void>;

  // Project operations
  getProject(id: string): Promise<Project | undefined>;
  getProjectsByOwnerId(ownerId: string): Promise<Project[]>;
  getProjectsByAddressId(addressId: string): Promise<Project[]>;
  getAllUserProjects(userId: string): Promise<Project[]>;
  createProject(project: InsertProject): Promise<Project>;
  updateProject(id: string, project: Partial<InsertProject>): Promise<Project>;
  deleteProject(id: string): Promise<void>;
  setDefaultProject(addressId: string, projectId: string): Promise<void>;

  // Phase operations
  getPhase(id: string): Promise<Phase | undefined>;
  getPhasesByProjectId(projectId: string): Promise<Phase[]>;
  createPhase(phase: InsertPhase): Promise<Phase>;
  updatePhase(id: string, phase: Partial<InsertPhase>): Promise<Phase>;
  deletePhase(id: string): Promise<void>;

  // Task operations
  getTask(id: string): Promise<Task | undefined>;
  getTasksByProjectId(projectId: string): Promise<Task[]>;
  getTasksByPhaseId(phaseId: string): Promise<Task[]>;
  createTask(task: InsertTask): Promise<Task>;
  updateTask(id: string, task: Partial<InsertTask>): Promise<Task>;
  deleteTask(id: string): Promise<void>;

  // Task room operations
  getTaskRooms(taskId: string): Promise<TaskRoom[]>;
  createTaskRoom(taskRoom: InsertTaskRoom): Promise<TaskRoom>;
  getTaskRoom(id: string): Promise<TaskRoom | undefined>;
  deleteTaskRoom(id: string): Promise<void>;
  deleteTaskRoomsByTaskId(taskId: string): Promise<void>;

  // Task photo operations
  getTaskPhoto(id: string): Promise<TaskPhoto | undefined>;
  getTaskPhotos(taskId: string): Promise<TaskPhoto[]>;
  createTaskPhoto(photo: InsertTaskPhoto): Promise<TaskPhoto>;
  updateTaskPhoto(id: string, photo: Partial<InsertTaskPhoto>): Promise<TaskPhoto>;
  deleteTaskPhoto(id: string): Promise<void>;

  // Task cost operations
  getTaskCost(id: string): Promise<TaskCost | undefined>;
  getTaskCosts(taskId: string): Promise<TaskCost[]>;
  getTaskCostsByVendorId(vendorId: string): Promise<TaskCost[]>;
  createTaskCost(cost: InsertTaskCost): Promise<TaskCost>;
  updateTaskCost(id: string, cost: Partial<InsertTaskCost>): Promise<TaskCost>;
  deleteTaskCost(id: string): Promise<void>;

  // Email template override operations
  getEmailTemplateOverride(templateKey: string): Promise<EmailTemplateOverride | undefined>;
  getAllEmailTemplateOverrides(): Promise<EmailTemplateOverride[]>;
  upsertEmailTemplateOverride(
    templateKey: string,
    data: UpsertEmailTemplateOverride,
    updatedBy: string,
  ): Promise<EmailTemplateOverride>;
  deleteEmailTemplateOverride(templateKey: string): Promise<void>;

  // Vendor operations (stubbed)
  getVendor(id: string): Promise<Vendor | undefined>;
  getVendorsByProjectId(projectId: string): Promise<Vendor[]>;
  createVendor(vendor: InsertVendor): Promise<Vendor>;
  updateVendor(id: string, vendor: Partial<InsertVendor>): Promise<Vendor>;
  deleteVendor(id: string): Promise<void>;

  // Idea operations
  getIdea(id: string): Promise<IdeaWithLinks | undefined>;
  getIdeasByProjectId(projectId: string): Promise<IdeaWithLinks[]>;
  getVerifiedIdeasByProjectId(projectId: string): Promise<IdeaWithLinks[]>;
  getIdeasByTaskId(taskId: string): Promise<IdeaWithLinks[]>;
  getIdeasByPhaseId(phaseId: string): Promise<IdeaWithLinks[]>;
  createIdea(idea: InsertIdea): Promise<IdeaWithLinks>;
  updateIdea(id: string, idea: Partial<InsertIdea>): Promise<IdeaWithLinks>;
  deleteIdea(id: string): Promise<void>;

  // Featured product/material references attached to ideas (not budget data)
  getFeaturedItem(id: string): Promise<FeaturedItem | undefined>;
  getFeaturedItemsByIdeaId(ideaId: string): Promise<FeaturedItem[]>;
  getFeaturedItemsByProjectId(projectId: string): Promise<FeaturedItem[]>;
  createFeaturedItem(item: InsertFeaturedItem): Promise<FeaturedItem>;
  updateFeaturedItem(id: string, item: Partial<InsertFeaturedItem>): Promise<FeaturedItem>;
  deleteFeaturedItem(id: string): Promise<void>;

  // Ad hoc idea scores (1-10). Summaries are per project so one query serves a whole list.
  getIdeaScoreSummaries(projectId: string, userId?: string | null): Promise<Map<string, IdeaScoreSummary>>;
  setIdeaScore(ideaId: string, userId: string, score: number): Promise<void>;
  deleteIdeaScore(ideaId: string, userId: string): Promise<void>;

  // Categories and the idea associations that hang off them
  getCategoriesByProjectId(projectId: string): Promise<Category[]>;
  getCategory(id: string): Promise<Category | undefined>;
  createCategory(category: InsertCategory): Promise<Category>;
  updateCategory(id: string, updates: { name?: string; sortOrder?: number }): Promise<Category>;
  deleteCategory(id: string): Promise<void>;
  getIdeaCategoryIdsByProjectId(projectId: string): Promise<Map<string, string[]>>;
  setIdeaCategories(ideaId: string, categoryIds: string[]): Promise<void>;
  getIdeaRoomsByProjectId(projectId: string): Promise<Map<string, Array<{ id: string; name: string }>>>;
  setIdeaRooms(ideaId: string, roomIds: string[]): Promise<void>;

  // Floorplan room operations
  getFloorplanRoom(id: string): Promise<FloorplanRoom | undefined>;
  getFloorplanRoomsByProjectId(projectId: string): Promise<FloorplanRoom[]>;
  getAddressFloorplanRooms(addressId: string): Promise<FloorplanRoom[]>;
  deleteFloorplanRoomsByProjectId(projectId: string): Promise<void>;
  cloneAddressFloorplanRoomsToProject(addressId: string, projectId: string): Promise<void>;
  createFloorplanRoom(room: InsertFloorplanRoom): Promise<FloorplanRoom>;
  updateFloorplanRoom(id: string, room: Partial<InsertFloorplanRoom>): Promise<FloorplanRoom>;
  deleteFloorplanRoom(id: string): Promise<void>;

  // Floorplan asset operations
  getFloorplanAsset(id: string): Promise<FloorplanAsset | undefined>;
  getFloorplanAssetsByAddress(addressId: string): Promise<FloorplanAsset[]>;
  createFloorplanAsset(asset: InsertFloorplanAsset): Promise<FloorplanAsset>;
  deleteFloorplanAsset(id: string): Promise<void>;

  // Cost item operations
  getCostItem(id: string): Promise<CostItem | undefined>;
  getCostItemsByPhaseId(phaseId: string): Promise<CostItem[]>;
  createCostItem(item: InsertCostItem): Promise<CostItem>;
  updateCostItem(id: string, item: Partial<InsertCostItem>): Promise<CostItem>;
  deleteCostItem(id: string): Promise<void>;

  // Visibility settings operations
  getVisibilitySettings(projectId: string): Promise<ProjectVisibilitySettings | undefined>;
  upsertVisibilitySettings(settings: InsertProjectVisibilitySettings): Promise<ProjectVisibilitySettings>;

  // Phase visibility override operations
  getPhaseVisibilityOverride(phaseId: string): Promise<PhaseVisibilityOverride | undefined>;
  upsertPhaseVisibilityOverride(override: InsertPhaseVisibilityOverride): Promise<PhaseVisibilityOverride>;
  deletePhaseVisibilityOverride(phaseId: string): Promise<void>;

  // Task visibility override operations
  getTaskVisibilityOverride(taskId: string): Promise<TaskVisibilityOverride | undefined>;
  upsertTaskVisibilityOverride(override: InsertTaskVisibilityOverride): Promise<TaskVisibilityOverride>;
  deleteTaskVisibilityOverride(taskId: string): Promise<void>;

  // Idea visibility override operations
  getIdeaVisibilityOverride(ideaId: string): Promise<IdeaVisibilityOverride | undefined>;
  upsertIdeaVisibilityOverride(override: InsertIdeaVisibilityOverride): Promise<IdeaVisibilityOverride>;
  deleteIdeaVisibilityOverride(ideaId: string): Promise<void>;

  // Published version operations
  getPublishedVersions(projectId: string): Promise<PublishedVersion[]>;
  getPublicAddresses(): Promise<PublicAddress[]>;
  getLatestPublishedVersion(projectId: string): Promise<PublishedVersion | undefined>;
  createPublishedVersion(version: InsertPublishedVersion): Promise<PublishedVersion>;
  
  // Draft snapshot operations
  getDraftSnapshots(projectId: string): Promise<DraftSnapshot[]>;
  createDraftSnapshot(snapshot: InsertDraftSnapshot): Promise<DraftSnapshot>;
  deleteDraftSnapshot(id: string): Promise<void>;
}

export class DatabaseStorage implements IStorage {
  // User operations
  async getUser(id: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user;
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    const normalized = email.trim().toLowerCase();
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, normalized));
    return user;
  }

  /** Sets (or replaces) a user's password credential — used by the backup-login escape hatch. */
  async upsertCredentialAccount(userId: string, hashedPassword: string): Promise<void> {
    const [existing] = await db
      .select()
      .from(authAccounts)
      .where(and(eq(authAccounts.userId, userId), eq(authAccounts.providerId, "credential")));

    if (existing) {
      await db
        .update(authAccounts)
        .set({ password: hashedPassword, updatedAt: new Date() })
        .where(eq(authAccounts.id, existing.id));
    } else {
      await db.insert(authAccounts).values({
        userId,
        providerId: "credential",
        accountId: userId,
        password: hashedPassword,
      });
    }
  }

  async upsertUser(userData: UpsertUser): Promise<User> {
    const insertPayload: UpsertUser = { ...userData };
    const derivedName =
      computeDisplayName(insertPayload) ??
      insertPayload.name ??
      insertPayload.email ??
      "User";

    insertPayload.name = derivedName;
    if (insertPayload.emailVerified === undefined) {
      insertPayload.emailVerified = false;
    }

    const {
      id: _omitId,
      createdAt: _omitCreatedAt,
      updatedAt: _omitUpdatedAt,
      ...updateSet
    } = insertPayload;

    const [user] = await db
      .insert(users)
      .values(insertPayload)
      .onConflictDoUpdate({
        target: users.id,
        set: {
          ...updateSet,
          updatedAt: new Date(),
        },
      })
      .returning();
    return user;
  }

  async updateUser(id: string, userData: Partial<UpsertUser>): Promise<User> {
    const existing = await this.getUser(id);
    const updatePayload: Partial<UpsertUser> = {
      ...userData,
      updatedAt: new Date(),
    };

    if (
      Object.prototype.hasOwnProperty.call(userData, "name") ||
      Object.prototype.hasOwnProperty.call(userData, "firstName") ||
      Object.prototype.hasOwnProperty.call(userData, "lastName")
    ) {
      updatePayload.name =
        computeDisplayName(userData, existing) ??
        existing?.name ??
        userData.email ??
        "User";
    }

    const [user] = await db
      .update(users)
      .set(updatePayload)
      .where(eq(users.id, id))
      .returning();
    return user;
  }

  // Address operations
  async getAddress(id: string): Promise<Address | undefined> {
    const [address] = await db.select().from(addresses).where(eq(addresses.id, id));
    return address;
  }

  async getAddressesByUserId(userId: string): Promise<Address[]> {
    return db.select().from(addresses).where(eq(addresses.userId, userId)).orderBy(addresses.name);
  }

  async createAddress(addressData: InsertAddress): Promise<Address> {
    if (addressData.isDefault) {
      await db
        .update(addresses)
        .set({ isDefault: false })
        .where(eq(addresses.userId, addressData.userId));
    }
    const [address] = await db.insert(addresses).values(addressData).returning();
    return address;
  }

  async updateAddress(id: string, addressData: Partial<InsertAddress>): Promise<Address> {
    if (addressData.isDefault) {
      const address = await this.getAddress(id);
      if (address) {
        await db
          .update(addresses)
          .set({ isDefault: false })
          .where(eq(addresses.userId, address.userId));
      }
    }
    const [updatedAddress] = await db
      .update(addresses)
      .set({ ...addressData, updatedAt: new Date() })
      .where(eq(addresses.id, id))
      .returning();
    return updatedAddress;
  }

  async deleteAddress(id: string): Promise<void> {
    await db.delete(addresses).where(eq(addresses.id, id));
  }

  async setDefaultAddress(userId: string, addressId: string): Promise<void> {
    await db
      .update(addresses)
      .set({ isDefault: false })
      .where(eq(addresses.userId, userId));
    
    await db
      .update(addresses)
      .set({ isDefault: true })
      .where(eq(addresses.id, addressId));
  }

  // Address membership operations
  async getAddressMembership(addressId: string, userId: string): Promise<AddressMembership | undefined> {
    const [membership] = await db
      .select()
      .from(addressMemberships)
      .where(and(eq(addressMemberships.addressId, addressId), eq(addressMemberships.userId, userId)));
    return membership;
  }

  async getAddressMemberships(addressId: string): Promise<AddressMembership[]> {
    return await db
      .select()
      .from(addressMemberships)
      .where(eq(addressMemberships.addressId, addressId));
  }

  async getAddressesByMemberId(userId: string): Promise<Address[]> {
    const results = await db
      .select({ address: addresses })
      .from(addressMemberships)
      .innerJoin(addresses, eq(addressMemberships.addressId, addresses.id))
      .where(eq(addressMemberships.userId, userId));
    return results.map((row) => row.address);
  }

  async createAddressMembership(membership: AddressMembershipInput): Promise<AddressMembership> {
    const insertValues: InsertAddressMembership = {
      ...membership,
      scope: membership.scope ?? buildAddressScope(membership.addressId),
    };

    const [created] = await db.insert(addressMemberships).values(insertValues).returning();
    return created;
  }

  async updateAddressMembershipRole(addressId: string, userId: string, role: 'owner' | 'manager' | 'collaborator' | 'viewer'): Promise<AddressMembership> {
    const [updated] = await db
      .update(addressMemberships)
      .set({ role, updatedAt: new Date() })
      .where(and(eq(addressMemberships.addressId, addressId), eq(addressMemberships.userId, userId)))
      .returning();
    if (!updated) {
      throw new Error(`Address membership not found for addressId: ${addressId}, userId: ${userId}`);
    }
    return updated;
  }

  async deleteAddressMembership(addressId: string, userId: string): Promise<void> {
    await db
      .delete(addressMemberships)
      .where(and(eq(addressMemberships.addressId, addressId), eq(addressMemberships.userId, userId)));
  }

  // Address invitation operations
  async getAddressInvitation(id: string): Promise<AddressInvitation | undefined> {
    const [invitation] = await db
      .select()
      .from(addressInvitations)
      .where(eq(addressInvitations.id, id));
    return invitation;
  }

  async getAddressInvitationByToken(token: string): Promise<AddressInvitation | undefined> {
    const [invitation] = await db
      .select()
      .from(addressInvitations)
      .where(eq(addressInvitations.token, token));
    return invitation;
  }

  async getAddressInvitations(addressId: string): Promise<AddressInvitation[]> {
    return db
      .select()
      .from(addressInvitations)
      .where(eq(addressInvitations.addressId, addressId))
      .orderBy(desc(addressInvitations.createdAt));
  }

  async createAddressInvitation(invitationData: AddressInvitationInput): Promise<AddressInvitation> {
    const insertValues: InsertAddressInvitation = {
      ...invitationData,
      scope: invitationData.scope ?? buildAddressScope(invitationData.addressId),
    };

    const [invitation] = await db.insert(addressInvitations).values(insertValues).returning();
    return invitation;
  }

  async updateAddressInvitation(
    id: string,
    invitationData: Partial<InsertAddressInvitation>,
  ): Promise<AddressInvitation> {
    const [invitation] = await db
      .update(addressInvitations)
      .set({ ...invitationData, updatedAt: new Date() })
      .where(eq(addressInvitations.id, id))
      .returning();
    return invitation;
  }

  async deleteAddressInvitation(id: string): Promise<void> {
    await db.delete(addressInvitations).where(eq(addressInvitations.id, id));
  }

  // Project member operations
  async getProjectMember(projectId: string, userId: string): Promise<ProjectMember | undefined> {
    const [member] = await db
      .select()
      .from(projectMembers)
      .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)));
    return member;
  }

  async getProjectMembers(projectId: string): Promise<ProjectMemberWithUser[]> {
    const members = await db
      .select()
      .from(projectMembers)
      .where(eq(projectMembers.projectId, projectId));

    const project = await this.getProject(projectId);

    const userIds = new Set<string>();
    for (const member of members) {
      userIds.add(member.userId);
    }
    if (project?.ownerId) {
      userIds.add(project.ownerId);
    }

    const usersById: Map<string, Pick<User, "id" | "email" | "name" | "firstName" | "lastName" | "profileImageUrl">> =
      new Map();

    if (userIds.size > 0) {
      const userRows = await db
        .select({
          id: users.id,
          email: users.email,
          name: users.name,
          firstName: users.firstName,
          lastName: users.lastName,
          profileImageUrl: users.profileImageUrl,
        })
        .from(users)
        .where(inArray(users.id, Array.from(userIds)));

      for (const user of userRows) {
        usersById.set(user.id, user);
      }
    }

    const membersWithUser: ProjectMemberWithUser[] = members.map((member) => ({
      ...member,
      user: usersById.get(member.userId) ?? null,
    }));

    if (project && !membersWithUser.some((member) => member.userId === project.ownerId)) {
      membersWithUser.unshift({
        id: `owner-${project.ownerId}`,
        projectId,
        userId: project.ownerId,
        role: "owner",
        scope: buildProjectScope(projectId),
        createdAt: new Date(),
        updatedAt: new Date(),
        user: usersById.get(project.ownerId) ?? null,
      });
    }

    return membersWithUser;
  }

  async getProjectsByMemberId(userId: string): Promise<Project[]> {
    const members = await db
      .select()
      .from(projectMembers)
      .where(eq(projectMembers.userId, userId));
    
    const projectIds = members.map(m => m.projectId);
    if (projectIds.length === 0) return [];
    
    return db
      .select()
      .from(projects)
      .where(inArray(projects.id, projectIds));
  }

  async createProjectMember(memberData: ProjectMemberInput): Promise<ProjectMember> {
    const insertValues: InsertProjectMember = {
      ...memberData,
      scope: memberData.scope ?? buildProjectScope(memberData.projectId),
    };

    const [member] = await db.insert(projectMembers).values(insertValues).returning();
    return member;
  }

  async updateProjectMemberRole(
    projectId: string,
    userId: string,
    role: 'owner' | 'manager' | 'collaborator' | 'viewer'
  ): Promise<ProjectMember> {
    const [member] = await db
      .update(projectMembers)
      .set({ role, updatedAt: new Date() })
      .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)))
      .returning();
    return member;
  }

  async deleteProjectMember(projectId: string, userId: string): Promise<void> {
    await db.delete(projectMembers)
      .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)));
  }

  // Project invitation operations
  async getProjectInvitation(id: string): Promise<ProjectInvitation | undefined> {
    const [invitation] = await db
      .select()
      .from(projectInvitations)
      .where(eq(projectInvitations.id, id));
    return invitation;
  }

  async getProjectInvitationByToken(token: string): Promise<ProjectInvitation | undefined> {
    const [invitation] = await db
      .select()
      .from(projectInvitations)
      .where(eq(projectInvitations.token, token));
    return invitation;
  }

  async getProjectInvitations(projectId: string): Promise<ProjectInvitation[]> {
    return db
      .select()
      .from(projectInvitations)
      .where(eq(projectInvitations.projectId, projectId))
      .orderBy(desc(projectInvitations.createdAt));
  }

  async getPendingInvitationsByEmail(email: string): Promise<ProjectInvitation[]> {
    return db
      .select()
      .from(projectInvitations)
      .where(and(
        eq(projectInvitations.email, email),
        eq(projectInvitations.status, 'pending')
      ));
  }

  async createProjectInvitation(invitationData: ProjectInvitationInput): Promise<ProjectInvitation> {
    const insertValues: InsertProjectInvitation = {
      ...invitationData,
      scope: invitationData.scope ?? buildProjectScope(invitationData.projectId),
    };

    const [invitation] = await db.insert(projectInvitations).values(insertValues).returning();
    return invitation;
  }

  async updateProjectInvitation(
    id: string,
    invitationData: Partial<InsertProjectInvitation>
  ): Promise<ProjectInvitation> {
    const [invitation] = await db
      .update(projectInvitations)
      .set({ ...invitationData, updatedAt: new Date() })
      .where(eq(projectInvitations.id, id))
      .returning();
    return invitation;
  }

  async deleteProjectInvitation(id: string): Promise<void> {
    await db.delete(projectInvitations).where(eq(projectInvitations.id, id));
  }

  // Project operations
  async getProject(id: string): Promise<Project | undefined> {
    const [project] = await db.select().from(projects).where(eq(projects.id, id));
    return project;
  }

  async getProjectsByOwnerId(ownerId: string): Promise<Project[]> {
    return db
      .select()
      .from(projects)
      .where(eq(projects.ownerId, ownerId))
      .orderBy(desc(projects.isDefault), desc(projects.createdAt));
  }

  async getProjectsByAddressId(addressId: string): Promise<Project[]> {
    return db
      .select()
      .from(projects)
      .where(eq(projects.addressId, addressId))
      .orderBy(desc(projects.isDefault), desc(projects.createdAt));
  }

  async getAllUserProjects(userId: string): Promise<Project[]> {
    // Get all addresses the user has access to (owned or member)
    const ownedAddresses = await db
      .select({ id: addresses.id })
      .from(addresses)
      .where(eq(addresses.userId, userId));
    
    const memberAddresses = await db
      .select({ id: addressMemberships.addressId })
      .from(addressMemberships)
      .where(eq(addressMemberships.userId, userId));
    
    const allAddressIds = [
      ...ownedAddresses.map(a => a.id),
      ...memberAddresses.map(a => a.id)
    ];
    
    if (allAddressIds.length === 0) {
      return [];
    }
    
    // Get all projects for these addresses
    return db
      .select()
      .from(projects)
      .where(inArray(projects.addressId, allAddressIds))
      .orderBy(desc(projects.isDefault), desc(projects.createdAt));
  }

  async createProject(projectData: InsertProject): Promise<Project> {
    const shouldRequestDefault = Boolean(projectData.isDefault);
    const [project] = await db
      .insert(projects)
      .values({ ...projectData, isDefault: Boolean(projectData.isDefault) })
      .returning();

    if (shouldRequestDefault) {
      await this.setDefaultProject(project.addressId, project.id);
      return { ...project, isDefault: true };
    }

    const existingDefault = await db
      .select({ count: sql<number>`COUNT(*)`.as("count") })
      .from(projects)
      .where(and(eq(projects.addressId, project.addressId), eq(projects.isDefault, true)));

    if (!existingDefault[0] || existingDefault[0].count === 0) {
      await this.setDefaultProject(project.addressId, project.id);
      return { ...project, isDefault: true };
    }

    return project;
  }

  async updateProject(id: string, projectData: Partial<InsertProject>): Promise<Project> {
    const { isDefault, ...rest } = projectData;
    const [project] = await db
      .update(projects)
      .set({ ...rest, updatedAt: new Date() })
      .where(eq(projects.id, id))
      .returning();

    if (isDefault) {
      await this.setDefaultProject(project.addressId, project.id);
      project.isDefault = true;
    }
    return project;
  }

  async deleteProject(id: string): Promise<void> {
    const project = await this.getProject(id);
    if (!project) {
      return;
    }

    await db.delete(projects).where(eq(projects.id, id));

    if (project.isDefault) {
      const [nextProject] = await db
        .select()
        .from(projects)
        .where(eq(projects.addressId, project.addressId))
        .orderBy(desc(projects.isDefault), desc(projects.createdAt))
        .limit(1);

      if (nextProject) {
        await this.setDefaultProject(nextProject.addressId, nextProject.id);
      }
    }
  }

  async setDefaultProject(addressId: string, projectId: string): Promise<void> {
    // A single statement, not a transaction: Cloudflare D1 has no interactive
    // transaction support, and this comparison is atomic on every dialect we
    // support (Postgres, libSQL, D1) without needing one.
    await db
      .update(projects)
      .set({ isDefault: sql`${projects.id} = ${projectId}`, updatedAt: new Date() })
      .where(eq(projects.addressId, addressId));
  }

  // Phase operations
  async getPhase(id: string): Promise<Phase | undefined> {
    const [phase] = await db.select().from(phases).where(eq(phases.id, id));
    return phase;
  }

  async getPhasesByProjectId(projectId: string): Promise<Phase[]> {
    return db.select().from(phases).where(eq(phases.projectId, projectId)).orderBy(phases.order);
  }

  async createPhase(phaseData: InsertPhase): Promise<Phase> {
    const [phase] = await db.insert(phases).values(phaseData).returning();
    return phase;
  }

  async updatePhase(id: string, phaseData: Partial<InsertPhase>): Promise<Phase> {
    const [phase] = await db
      .update(phases)
      .set({ ...phaseData, updatedAt: new Date() })
      .where(eq(phases.id, id))
      .returning();
    return phase;
  }

  async deletePhase(id: string): Promise<void> {
    await db.delete(phases).where(eq(phases.id, id));
  }

  // Task operations
  async getTask(id: string): Promise<Task | undefined> {
    const [task] = await db.select().from(tasks).where(eq(tasks.id, id));
    return task;
  }

  async getTasksByProjectId(projectId: string): Promise<Task[]> {
    return db.select().from(tasks).where(eq(tasks.projectId, projectId)).orderBy(desc(tasks.createdAt));
  }

  async getTasksByPhaseId(phaseId: string): Promise<Task[]> {
    return db.select().from(tasks).where(eq(tasks.phaseId, phaseId)).orderBy(desc(tasks.createdAt));
  }

  async createTask(taskData: InsertTask): Promise<Task> {
    const [task] = await db.insert(tasks).values(taskData).returning();
    return task;
  }

  async updateTask(id: string, taskData: Partial<InsertTask>): Promise<Task> {
    const [task] = await db
      .update(tasks)
      .set({ ...taskData, updatedAt: new Date() })
      .where(eq(tasks.id, id))
      .returning();
    return task;
  }

  async deleteTask(id: string): Promise<void> {
    await db.delete(tasks).where(eq(tasks.id, id));
  }

  // Task room operations
  async getTaskRooms(taskId: string): Promise<TaskRoom[]> {
    return db.select().from(taskRooms).where(eq(taskRooms.taskId, taskId));
  }

  async createTaskRoom(taskRoomData: InsertTaskRoom): Promise<TaskRoom> {
    const [taskRoom] = await db.insert(taskRooms).values(taskRoomData).returning();
    return taskRoom;
  }

  async getTaskRoom(id: string): Promise<TaskRoom | undefined> {
    const [room] = await db.select().from(taskRooms).where(eq(taskRooms.id, id));
    return room;
  }

  async deleteTaskRoom(id: string): Promise<void> {
    await db.delete(taskRooms).where(eq(taskRooms.id, id));
  }

  async deleteTaskRoomsByTaskId(taskId: string): Promise<void> {
    await db.delete(taskRooms).where(eq(taskRooms.taskId, taskId));
  }

  // Task photo operations
  async getTaskPhoto(id: string): Promise<TaskPhoto | undefined> {
    const [photo] = await db.select().from(taskPhotos).where(eq(taskPhotos.id, id));
    return photo;
  }

  async getTaskPhotos(taskId: string): Promise<TaskPhoto[]> {
    return db.select().from(taskPhotos).where(eq(taskPhotos.taskId, taskId)).orderBy(taskPhotos.order);
  }

  async createTaskPhoto(photoData: InsertTaskPhoto): Promise<TaskPhoto> {
    const [photo] = await db.insert(taskPhotos).values(photoData).returning();
    return photo;
  }

  async updateTaskPhoto(id: string, photoData: Partial<InsertTaskPhoto>): Promise<TaskPhoto> {
    const [photo] = await db
      .update(taskPhotos)
      .set(photoData)
      .where(eq(taskPhotos.id, id))
      .returning();
    return photo;
  }

  async deleteTaskPhoto(id: string): Promise<void> {
    await db.delete(taskPhotos).where(eq(taskPhotos.id, id));
  }

  // Task cost operations
  async getTaskCost(id: string): Promise<TaskCost | undefined> {
    const [cost] = await db.select().from(taskCosts).where(eq(taskCosts.id, id));
    return cost;
  }

  async getTaskCosts(taskId: string): Promise<TaskCost[]> {
    return db.select().from(taskCosts).where(eq(taskCosts.taskId, taskId)).orderBy(desc(taskCosts.createdAt));
  }

  async getTaskCostsByVendorId(vendorId: string): Promise<TaskCost[]> {
    return db.select().from(taskCosts).where(eq(taskCosts.vendorId, vendorId)).orderBy(desc(taskCosts.createdAt));
  }

  async createTaskCost(costData: InsertTaskCost): Promise<TaskCost> {
    const [cost] = await db.insert(taskCosts).values(costData).returning();
    return cost;
  }

  async updateTaskCost(id: string, costData: Partial<InsertTaskCost>): Promise<TaskCost> {
    const [cost] = await db
      .update(taskCosts)
      .set({ ...costData, updatedAt: new Date() })
      .where(eq(taskCosts.id, id))
      .returning();
    return cost;
  }

  async deleteTaskCost(id: string): Promise<void> {
    await db.delete(taskCosts).where(eq(taskCosts.id, id));
  }

  // Email template override operations
  async getEmailTemplateOverride(templateKey: string): Promise<EmailTemplateOverride | undefined> {
    const [override] = await db
      .select()
      .from(emailTemplateOverrides)
      .where(eq(emailTemplateOverrides.templateKey, templateKey));
    return override;
  }

  async getAllEmailTemplateOverrides(): Promise<EmailTemplateOverride[]> {
    return db.select().from(emailTemplateOverrides);
  }

  async upsertEmailTemplateOverride(
    templateKey: string,
    data: UpsertEmailTemplateOverride,
    updatedBy: string,
  ): Promise<EmailTemplateOverride> {
    const [override] = await db
      .insert(emailTemplateOverrides)
      .values({ ...data, templateKey, updatedBy })
      .onConflictDoUpdate({
        target: emailTemplateOverrides.templateKey,
        set: {
          ...data,
          updatedBy,
          updatedAt: new Date(),
        },
      })
      .returning();
    return override;
  }

  async deleteEmailTemplateOverride(templateKey: string): Promise<void> {
    await db.delete(emailTemplateOverrides).where(eq(emailTemplateOverrides.templateKey, templateKey));
  }

  // Vendor operations (stubbed)
  async getVendor(id: string): Promise<Vendor | undefined> {
    const [vendor] = await db.select().from(vendors).where(eq(vendors.id, id));
    return vendor;
  }

  async getVendorsByProjectId(projectId: string): Promise<Vendor[]> {
    return db.select().from(vendors).where(eq(vendors.projectId, projectId));
  }

  async createVendor(vendorData: InsertVendor): Promise<Vendor> {
    const [vendor] = await db.insert(vendors).values(vendorData).returning();
    return vendor;
  }

  async updateVendor(id: string, vendorData: Partial<InsertVendor>): Promise<Vendor> {
    const [vendor] = await db
      .update(vendors)
      .set({ ...vendorData, updatedAt: new Date() })
      .where(eq(vendors.id, id))
      .returning();
    return vendor;
  }

  async deleteVendor(id: string): Promise<void> {
    await db.delete(vendors).where(eq(vendors.id, id));
  }

  // Idea operations. Ideas are independent; `status` and `taskId` are derived (see idea-links.ts).
  async getIdea(id: string): Promise<IdeaWithLinks | undefined> {
    const [idea] = await db.select().from(ideas).where(eq(ideas.id, id));
    return idea ? (await withIdeaLinks([idea]))[0] : undefined;
  }

  async getIdeasByProjectId(projectId: string): Promise<IdeaWithLinks[]> {
    // Room-use proposals are not ideas: they stay off the Ideas page, snapshots and the showcase.
    return withIdeaLinks(await db.select().from(ideas).where(and(eq(ideas.projectId, projectId), eq(ideas.kind, "idea"))).orderBy(desc(ideas.createdAt)));
  }

  async getVerifiedIdeasByProjectId(projectId: string): Promise<IdeaWithLinks[]> {
    return withIdeaLinks(
      await db.select().from(ideas).where(and(eq(ideas.projectId, projectId), eq(ideas.kind, "idea"), eq(ideas.verified, true))).orderBy(desc(ideas.createdAt)),
    );
  }

  /** The ideas promoted to a task, through the decisions that chose them. */
  async getIdeasByTaskId(taskId: string): Promise<IdeaWithLinks[]> {
    const rows = await db
      .select({ idea: ideas })
      .from(promotions)
      .innerJoin(ideas, eq(ideas.id, promotions.ideaId))
      .where(eq(promotions.taskId, taskId))
      .orderBy(desc(ideas.createdAt));
    const unique = [...new Map(rows.map((row) => [row.idea.id, row.idea])).values()];
    return withIdeaLinks(unique);
  }

  async getIdeasByPhaseId(phaseId: string): Promise<IdeaWithLinks[]> {
    const rows = await db
      .select({ idea: ideas })
      .from(promotions)
      .innerJoin(tasks, eq(tasks.id, promotions.taskId))
      .innerJoin(ideas, eq(ideas.id, promotions.ideaId))
      .where(eq(tasks.phaseId, phaseId))
      .orderBy(desc(ideas.createdAt));
    return withIdeaLinks([...new Map(rows.map((row) => [row.idea.id, row.idea])).values()]);
  }

  async createIdea(ideaData: InsertIdea): Promise<IdeaWithLinks> {
    const [idea] = await db.insert(ideas).values(ideaData).returning();
    return (await withIdeaLinks([idea]))[0];
  }

  async updateIdea(id: string, ideaData: Partial<InsertIdea>): Promise<IdeaWithLinks> {
    const [idea] = await db
      .update(ideas)
      .set({ ...ideaData, updatedAt: new Date() })
      .where(eq(ideas.id, id))
      .returning();
    return (await withIdeaLinks([idea]))[0];
  }

  async deleteIdea(id: string): Promise<void> {
    await db.delete(ideas).where(eq(ideas.id, id));
  }

  async getFeaturedItem(id: string): Promise<FeaturedItem | undefined> {
    const [item] = await db.select().from(featuredItems).where(eq(featuredItems.id, id));
    return item;
  }

  async getFeaturedItemsByIdeaId(ideaId: string): Promise<FeaturedItem[]> {
    return db.select().from(featuredItems).where(eq(featuredItems.ideaId, ideaId));
  }

  async getFeaturedItemsByProjectId(projectId: string): Promise<FeaturedItem[]> {
    const rows = await db.select({ item: featuredItems })
      .from(featuredItems)
      .innerJoin(ideas, eq(featuredItems.ideaId, ideas.id))
      .where(eq(ideas.projectId, projectId));
    return rows.map((row) => row.item);
  }

  async createFeaturedItem(item: InsertFeaturedItem): Promise<FeaturedItem> {
    const [created] = await db.insert(featuredItems).values(item).returning();
    return created;
  }

  async updateFeaturedItem(id: string, item: Partial<InsertFeaturedItem>): Promise<FeaturedItem> {
    const [updated] = await db.update(featuredItems)
      .set({ ...item, updatedAt: new Date() })
      .where(eq(featuredItems.id, id)).returning();
    return updated;
  }

  async deleteFeaturedItem(id: string): Promise<void> {
    await db.delete(featuredItems).where(eq(featuredItems.id, id));
  }

  // Ad hoc idea scores
  async getIdeaScoreSummaries(projectId: string, userId?: string | null): Promise<Map<string, IdeaScoreSummary>> {
    const rows = await db
      .select({
        ideaId: ideaScores.ideaId,
        count: sql<number>`count(*)`,
        total: sql<number>`sum(${ideaScores.score})`,
        mine: sql<number | null>`max(case when ${ideaScores.userId} = ${userId ?? ""} then ${ideaScores.score} end)`,
      })
      .from(ideaScores)
      .innerJoin(ideas, eq(ideas.id, ideaScores.ideaId))
      .where(eq(ideas.projectId, projectId))
      .groupBy(ideaScores.ideaId);
    const summaries = new Map<string, IdeaScoreSummary>();
    for (const row of rows) {
      const count = Number(row.count);
      summaries.set(row.ideaId, {
        ideaId: row.ideaId,
        count,
        average: count > 0 ? Number(row.total) / count : null,
        mine: row.mine == null ? null : Number(row.mine),
      });
    }
    return summaries;
  }

  async setIdeaScore(ideaId: string, userId: string, score: number): Promise<void> {
    await db
      .insert(ideaScores)
      .values({ ideaId, userId, score })
      .onConflictDoUpdate({
        target: [ideaScores.ideaId, ideaScores.userId],
        set: { score, updatedAt: new Date() },
      });
  }

  async deleteIdeaScore(ideaId: string, userId: string): Promise<void> {
    await db.delete(ideaScores).where(and(eq(ideaScores.ideaId, ideaId), eq(ideaScores.userId, userId)));
  }

  // Categories
  async getCategoriesByProjectId(projectId: string): Promise<Category[]> {
    return db
      .select()
      .from(categories)
      .where(eq(categories.projectId, projectId))
      .orderBy(categories.sortOrder, categories.name);
  }

  async getCategory(id: string): Promise<Category | undefined> {
    const [category] = await db.select().from(categories).where(eq(categories.id, id));
    return category;
  }

  async createCategory(category: InsertCategory): Promise<Category> {
    const [created] = await db.insert(categories).values(category).returning();
    return created;
  }

  async updateCategory(id: string, updates: { name?: string; sortOrder?: number }): Promise<Category> {
    const [updated] = await db.update(categories).set(updates).where(eq(categories.id, id)).returning();
    return updated;
  }

  async deleteCategory(id: string): Promise<void> {
    await db.delete(categories).where(eq(categories.id, id));
  }

  async getIdeaCategoryIdsByProjectId(projectId: string): Promise<Map<string, string[]>> {
    const rows = await db
      .select({ ideaId: ideaCategories.ideaId, categoryId: ideaCategories.categoryId })
      .from(ideaCategories)
      .innerJoin(ideas, eq(ideas.id, ideaCategories.ideaId))
      .where(eq(ideas.projectId, projectId));
    const byIdea = new Map<string, string[]>();
    for (const row of rows) byIdea.set(row.ideaId, [...(byIdea.get(row.ideaId) ?? []), row.categoryId]);
    return byIdea;
  }

  async setIdeaCategories(ideaId: string, categoryIds: string[]): Promise<void> {
    const wanted = new Set(categoryIds);
    const current = await db.select().from(ideaCategories).where(eq(ideaCategories.ideaId, ideaId));
    const currentIds = new Set(current.map((row) => row.categoryId));
    const remove = [...currentIds].filter((id) => !wanted.has(id));
    const add = [...wanted].filter((id) => !currentIds.has(id));
    if (remove.length) {
      await db.delete(ideaCategories).where(and(eq(ideaCategories.ideaId, ideaId), inArray(ideaCategories.categoryId, remove)));
    }
    if (add.length) {
      await db.insert(ideaCategories).values(add.map((categoryId) => ({ ideaId, categoryId }))).onConflictDoNothing();
    }
  }

  async getIdeaRoomsByProjectId(projectId: string): Promise<Map<string, Array<{ id: string; name: string }>>> {
    const rows = await db
      .select({ ideaId: ideaRooms.ideaId, roomId: floorplanRooms.id, name: floorplanRooms.name })
      .from(ideaRooms)
      .innerJoin(ideas, eq(ideas.id, ideaRooms.ideaId))
      .innerJoin(floorplanRooms, eq(floorplanRooms.id, ideaRooms.roomId))
      .where(eq(ideas.projectId, projectId));
    const byIdea = new Map<string, Array<{ id: string; name: string }>>();
    for (const row of rows) byIdea.set(row.ideaId, [...(byIdea.get(row.ideaId) ?? []), { id: row.roomId, name: row.name }]);
    return byIdea;
  }

  async setIdeaRooms(ideaId: string, roomIds: string[]): Promise<void> {
    const wanted = new Set(roomIds);
    const current = await db.select().from(ideaRooms).where(eq(ideaRooms.ideaId, ideaId));
    const currentIds = new Set(current.map((row) => row.roomId));
    const remove = [...currentIds].filter((id) => !wanted.has(id));
    const add = [...wanted].filter((id) => !currentIds.has(id));
    if (remove.length) {
      await db.delete(ideaRooms).where(and(eq(ideaRooms.ideaId, ideaId), inArray(ideaRooms.roomId, remove)));
    }
    if (add.length) {
      await db.insert(ideaRooms).values(add.map((roomId) => ({ ideaId, roomId }))).onConflictDoNothing();
    }
  }

  // Floorplan room operations
  async getFloorplanRoom(id: string): Promise<FloorplanRoom | undefined> {
    const [room] = await db.select().from(floorplanRooms).where(eq(floorplanRooms.id, id));
    return room;
  }

  async getFloorplanRoomsByProjectId(projectId: string): Promise<FloorplanRoom[]> {
    return db.select().from(floorplanRooms).where(eq(floorplanRooms.projectId, projectId));
  }

  async getAddressFloorplanRooms(addressId: string): Promise<FloorplanRoom[]> {
    return db
      .select()
      .from(floorplanRooms)
      .where(and(eq(floorplanRooms.addressId, addressId), isNull(floorplanRooms.projectId)));
  }

  async deleteFloorplanRoomsByProjectId(projectId: string): Promise<void> {
    await db.delete(floorplanRooms).where(eq(floorplanRooms.projectId, projectId));
  }

  async cloneAddressFloorplanRoomsToProject(addressId: string, projectId: string): Promise<void> {
    const rooms = await this.getAddressFloorplanRooms(addressId);
    if (!rooms.length) {
      return;
    }

    await db
      .insert(floorplanRooms)
      .values(
        rooms.map((room) => ({
          addressId,
          projectId,
          name: room.name,
          x: room.x,
          y: room.y,
          polygon: room.polygon,
          color: room.color,
        })),
      );
  }

  async createFloorplanRoom(roomData: InsertFloorplanRoom): Promise<FloorplanRoom> {
    const [room] = await db
      .insert(floorplanRooms)
      .values({ ...roomData, projectId: roomData.projectId ?? null })
      .returning();
    return room;
  }

  async updateFloorplanRoom(id: string, roomData: Partial<InsertFloorplanRoom>): Promise<FloorplanRoom> {
    const [room] = await db
      .update(floorplanRooms)
      .set(roomData)
      .where(eq(floorplanRooms.id, id))
      .returning();
    return room;
  }

  async deleteFloorplanRoom(id: string): Promise<void> {
    await db.delete(floorplanRooms).where(eq(floorplanRooms.id, id));
  }

  async getFloorplanAsset(id: string): Promise<FloorplanAsset | undefined> {
    const [asset] = await db.select().from(floorplanAssets).where(eq(floorplanAssets.id, id));
    return asset;
  }

  async getFloorplanAssetsByAddress(addressId: string): Promise<FloorplanAsset[]> {
    return db
      .select()
      .from(floorplanAssets)
      .where(eq(floorplanAssets.addressId, addressId))
      .orderBy(desc(floorplanAssets.createdAt));
  }

  async createFloorplanAsset(assetData: InsertFloorplanAsset): Promise<FloorplanAsset> {
    const [asset] = await db.insert(floorplanAssets).values(assetData).returning();
    return asset;
  }

  async deleteFloorplanAsset(id: string): Promise<void> {
    await db.delete(floorplanAssets).where(eq(floorplanAssets.id, id));
  }

  // Cost item operations
  async getCostItem(id: string): Promise<CostItem | undefined> {
    const [item] = await db.select().from(costItems).where(eq(costItems.id, id));
    return item;
  }

  async getCostItemsByPhaseId(phaseId: string): Promise<CostItem[]> {
    return db.select().from(costItems).where(eq(costItems.phaseId, phaseId));
  }

  async createCostItem(itemData: InsertCostItem): Promise<CostItem> {
    const [item] = await db.insert(costItems).values(itemData).returning();
    return item;
  }

  async updateCostItem(id: string, itemData: Partial<InsertCostItem>): Promise<CostItem> {
    const [item] = await db
      .update(costItems)
      .set({ ...itemData, updatedAt: new Date() })
      .where(eq(costItems.id, id))
      .returning();
    return item;
  }

  async deleteCostItem(id: string): Promise<void> {
    await db.delete(costItems).where(eq(costItems.id, id));
  }

  // Visibility settings operations
  async getVisibilitySettings(projectId: string): Promise<ProjectVisibilitySettings | undefined> {
    const [settings] = await db
      .select()
      .from(projectVisibilitySettings)
      .where(eq(projectVisibilitySettings.projectId, projectId));
    return settings;
  }

  async upsertVisibilitySettings(settingsData: InsertProjectVisibilitySettings): Promise<ProjectVisibilitySettings> {
    const [settings] = await db
      .insert(projectVisibilitySettings)
      .values(settingsData)
      .onConflictDoUpdate({
        target: projectVisibilitySettings.projectId,
        set: {
          ...settingsData,
          updatedAt: new Date(),
        },
      })
      .returning();
    return settings;
  }

  // Phase visibility override operations
  async getPhaseVisibilityOverride(phaseId: string): Promise<PhaseVisibilityOverride | undefined> {
    const [override] = await db
      .select()
      .from(phaseVisibilityOverrides)
      .where(eq(phaseVisibilityOverrides.phaseId, phaseId));
    return override;
  }

  async upsertPhaseVisibilityOverride(overrideData: InsertPhaseVisibilityOverride): Promise<PhaseVisibilityOverride> {
    const [override] = await db
      .insert(phaseVisibilityOverrides)
      .values(overrideData)
      .onConflictDoUpdate({
        target: phaseVisibilityOverrides.phaseId,
        set: {
          ...overrideData,
          updatedAt: new Date(),
        },
      })
      .returning();
    return override;
  }

  async deletePhaseVisibilityOverride(phaseId: string): Promise<void> {
    await db.delete(phaseVisibilityOverrides).where(eq(phaseVisibilityOverrides.phaseId, phaseId));
  }

  // Task visibility override operations
  async getTaskVisibilityOverride(taskId: string): Promise<TaskVisibilityOverride | undefined> {
    const [override] = await db.select().from(taskVisibilityOverrides).where(eq(taskVisibilityOverrides.taskId, taskId));
    return override;
  }

  async upsertTaskVisibilityOverride(overrideData: InsertTaskVisibilityOverride): Promise<TaskVisibilityOverride> {
    const [override] = await db
      .insert(taskVisibilityOverrides)
      .values(overrideData)
      .onConflictDoUpdate({
        target: taskVisibilityOverrides.taskId,
        set: {
          ...overrideData,
          updatedAt: new Date(),
        },
      })
      .returning();
    return override;
  }

  async deleteTaskVisibilityOverride(taskId: string): Promise<void> {
    await db.delete(taskVisibilityOverrides).where(eq(taskVisibilityOverrides.taskId, taskId));
  }

  // Idea visibility override operations
  async getIdeaVisibilityOverride(ideaId: string): Promise<IdeaVisibilityOverride | undefined> {
    const [override] = await db
      .select()
      .from(ideaVisibilityOverrides)
      .where(eq(ideaVisibilityOverrides.ideaId, ideaId));
    return override;
  }

  async upsertIdeaVisibilityOverride(overrideData: InsertIdeaVisibilityOverride): Promise<IdeaVisibilityOverride> {
    const [override] = await db
      .insert(ideaVisibilityOverrides)
      .values(overrideData)
      .onConflictDoUpdate({
        target: ideaVisibilityOverrides.ideaId,
        set: {
          ...overrideData,
          updatedAt: new Date(),
        },
      })
      .returning();
    return override;
  }

  async deleteIdeaVisibilityOverride(ideaId: string): Promise<void> {
    await db.delete(ideaVisibilityOverrides).where(eq(ideaVisibilityOverrides.ideaId, ideaId));
  }

  // Published version operations
  async getPublicAddresses(): Promise<PublicAddress[]> {
    const rows = await db.select({
      id: projects.id, addressId: projects.addressId, name: projects.name,
      addressName: addresses.name, street: addresses.street, city: addresses.city, state: addresses.state,
      zipCode: addresses.zipCode, country: addresses.country, addressIsPublic: addresses.isPublic,
      showNamePublic: addresses.showNamePublic, showStreetPublic: addresses.showStreetPublic,
      showCityPublic: addresses.showCityPublic, showStatePublic: addresses.showStatePublic,
      showZipCodePublic: addresses.showZipCodePublic, showCountryPublic: addresses.showCountryPublic,
      description: projects.description, isPublic: projects.isPublic,
      isLatestPublished: publishedVersions.isLatestPublished,
      phases: publishedVersions.phases, tasks: publishedVersions.tasks, ideas: publishedVersions.ideas,
      visibilitySettings: publishedVersions.visibilitySettings,
      phaseOverrides: publishedVersions.phaseOverrides, taskOverrides: publishedVersions.taskOverrides,
      ideaOverrides: publishedVersions.ideaOverrides,
      projectSnapshot: publishedVersions.projectSnapshot,
    }).from(projects).innerJoin(publishedVersions, eq(publishedVersions.projectId, projects.id))
      .innerJoin(addresses, eq(addresses.id, projects.addressId))
      .where(and(
        eq(projects.isPublic, true),
        eq(projects.isArchived, false),
        eq(addresses.isPublic, true),
        eq(addresses.isArchived, false),
        eq(publishedVersions.isLatestPublished, true),
        // In the demo every visitor has a public copy of their own. They stay
        // out of the gallery: the one listed is the shared demo's.
        isDemoProfile ? notLike(projects.ownerId, `${SANDBOX_PREFIX}%`) : undefined,
      ))
      .orderBy(desc(publishedVersions.createdAt));
    return groupPublicAddresses(rows, getEntitlements().showcaseVideo);
  }

  async getPublishedVersions(projectId: string): Promise<PublishedVersion[]> {
    return db
      .select()
      .from(publishedVersions)
      .where(eq(publishedVersions.projectId, projectId))
      .orderBy(desc(publishedVersions.versionNumber));
  }

  async getLatestPublishedVersion(projectId: string): Promise<PublishedVersion | undefined> {
    const [version] = await db
      .select()
      .from(publishedVersions)
      .where(eq(publishedVersions.projectId, projectId))
      .orderBy(desc(publishedVersions.versionNumber))
      .limit(1);
    return version;
  }

  async createPublishedVersion(versionData: InsertPublishedVersion): Promise<PublishedVersion> {
    const [version] = await db
      .insert(publishedVersions)
      .values(versionData)
      .returning();
    return version;
  }

  // Draft snapshot operations
  async getDraftSnapshots(projectId: string): Promise<DraftSnapshot[]> {
    return db
      .select()
      .from(draftSnapshots)
      .where(eq(draftSnapshots.projectId, projectId))
      .orderBy(desc(draftSnapshots.createdAt));
  }

  async createDraftSnapshot(snapshotData: InsertDraftSnapshot): Promise<DraftSnapshot> {
    const [snapshot] = await db
      .insert(draftSnapshots)
      .values(snapshotData)
      .returning();
    return snapshot;
  }

  async deleteDraftSnapshot(id: string): Promise<void> {
    await db.delete(draftSnapshots).where(eq(draftSnapshots.id, id));
  }
}

export const storage = new DatabaseStorage();
