import {
  users,
  projects,
  phases,
  ideas,
  votes,
  floorplanRooms,
  costItems,
  projectVisibilitySettings,
  phaseVisibilityOverrides,
  ideaVisibilityOverrides,
  publishedVersions,
  type User,
  type UpsertUser,
  type Project,
  type InsertProject,
  type Phase,
  type InsertPhase,
  type Idea,
  type InsertIdea,
  type Vote,
  type InsertVote,
  type FloorplanRoom,
  type InsertFloorplanRoom,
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
} from "@shared/schema";
import { db } from "./db";
import { eq, and, desc, sql } from "drizzle-orm";

export interface IStorage {
  // User operations (required for Replit Auth)
  getUser(id: string): Promise<User | undefined>;
  upsertUser(user: UpsertUser): Promise<User>;

  // Project operations
  getProject(id: string): Promise<Project | undefined>;
  getProjectsByOwnerId(ownerId: string): Promise<Project[]>;
  createProject(project: InsertProject): Promise<Project>;
  updateProject(id: string, project: Partial<InsertProject>): Promise<Project>;
  deleteProject(id: string): Promise<void>;

  // Phase operations
  getPhase(id: string): Promise<Phase | undefined>;
  getPhasesByProjectId(projectId: string): Promise<Phase[]>;
  createPhase(phase: InsertPhase): Promise<Phase>;
  updatePhase(id: string, phase: Partial<InsertPhase>): Promise<Phase>;
  deletePhase(id: string): Promise<void>;

  // Idea operations
  getIdea(id: string): Promise<Idea | undefined>;
  getIdeasByProjectId(projectId: string): Promise<Idea[]>;
  createIdea(idea: InsertIdea): Promise<Idea>;
  updateIdea(id: string, idea: Partial<InsertIdea>): Promise<Idea>;
  deleteIdea(id: string): Promise<void>;

  // Vote operations
  getVote(ideaId: string, userId: string): Promise<Vote | undefined>;
  getVotesByIdeaId(ideaId: string): Promise<Vote[]>;
  upsertVote(vote: InsertVote): Promise<Vote>;
  deleteVote(ideaId: string, userId: string): Promise<void>;

  // Floorplan room operations
  getFloorplanRoomsByProjectId(projectId: string): Promise<FloorplanRoom[]>;
  createFloorplanRoom(room: InsertFloorplanRoom): Promise<FloorplanRoom>;
  updateFloorplanRoom(id: string, room: Partial<InsertFloorplanRoom>): Promise<FloorplanRoom>;
  deleteFloorplanRoom(id: string): Promise<void>;

  // Cost item operations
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

  // Idea visibility override operations
  getIdeaVisibilityOverride(ideaId: string): Promise<IdeaVisibilityOverride | undefined>;
  upsertIdeaVisibilityOverride(override: InsertIdeaVisibilityOverride): Promise<IdeaVisibilityOverride>;
  deleteIdeaVisibilityOverride(ideaId: string): Promise<void>;

  // Publishing operations
  getLatestPublishedVersion(projectId: string): Promise<PublishedVersion | undefined>;
  getAllVersions(projectId: string): Promise<PublishedVersion[]>;
  getVersion(versionId: string): Promise<PublishedVersion | undefined>;
  createVersion(versionData: InsertPublishedVersion): Promise<PublishedVersion>;
  getAllPhaseVisibilityOverrides(projectId: string): Promise<PhaseVisibilityOverride[]>;
  getAllIdeaVisibilityOverrides(projectId: string): Promise<IdeaVisibilityOverride[]>;
}

export class DatabaseStorage implements IStorage {
  // User operations
  async getUser(id: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user;
  }

  async upsertUser(userData: UpsertUser): Promise<User> {
    const [user] = await db
      .insert(users)
      .values(userData)
      .onConflictDoUpdate({
        target: users.id,
        set: {
          ...userData,
          updatedAt: new Date(),
        },
      })
      .returning();
    return user;
  }

  // Project operations
  async getProject(id: string): Promise<Project | undefined> {
    const [project] = await db.select().from(projects).where(eq(projects.id, id));
    return project;
  }

  async getProjectsByOwnerId(ownerId: string): Promise<Project[]> {
    return db.select().from(projects).where(eq(projects.ownerId, ownerId));
  }

  async createProject(projectData: InsertProject): Promise<Project> {
    const [project] = await db.insert(projects).values(projectData).returning();
    return project;
  }

  async updateProject(id: string, projectData: Partial<InsertProject>): Promise<Project> {
    const [project] = await db
      .update(projects)
      .set({ ...projectData, updatedAt: new Date() })
      .where(eq(projects.id, id))
      .returning();
    return project;
  }

  async deleteProject(id: string): Promise<void> {
    await db.delete(projects).where(eq(projects.id, id));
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

  // Idea operations
  async getIdea(id: string): Promise<Idea | undefined> {
    const [idea] = await db.select().from(ideas).where(eq(ideas.id, id));
    return idea;
  }

  async getIdeasByProjectId(projectId: string): Promise<Idea[]> {
    return db.select().from(ideas).where(eq(ideas.projectId, projectId)).orderBy(desc(ideas.createdAt));
  }

  async createIdea(ideaData: InsertIdea): Promise<Idea> {
    const [idea] = await db.insert(ideas).values(ideaData).returning();
    return idea;
  }

  async updateIdea(id: string, ideaData: Partial<InsertIdea>): Promise<Idea> {
    const [idea] = await db
      .update(ideas)
      .set({ ...ideaData, updatedAt: new Date() })
      .where(eq(ideas.id, id))
      .returning();
    return idea;
  }

  async deleteIdea(id: string): Promise<void> {
    await db.delete(ideas).where(eq(ideas.id, id));
  }

  // Vote operations
  async getVote(ideaId: string, userId: string): Promise<Vote | undefined> {
    const [vote] = await db
      .select()
      .from(votes)
      .where(and(eq(votes.ideaId, ideaId), eq(votes.userId, userId)));
    return vote;
  }

  async getVotesByIdeaId(ideaId: string): Promise<Vote[]> {
    return db.select().from(votes).where(eq(votes.ideaId, ideaId));
  }

  async upsertVote(voteData: InsertVote): Promise<Vote> {
    const [vote] = await db
      .insert(votes)
      .values(voteData)
      .onConflictDoUpdate({
        target: [votes.ideaId, votes.userId],
        set: { value: voteData.value },
      })
      .returning();
    return vote;
  }

  async deleteVote(ideaId: string, userId: string): Promise<void> {
    await db.delete(votes).where(and(eq(votes.ideaId, ideaId), eq(votes.userId, userId)));
  }

  // Floorplan room operations
  async getFloorplanRoomsByProjectId(projectId: string): Promise<FloorplanRoom[]> {
    return db.select().from(floorplanRooms).where(eq(floorplanRooms.projectId, projectId));
  }

  async createFloorplanRoom(roomData: InsertFloorplanRoom): Promise<FloorplanRoom> {
    const [room] = await db.insert(floorplanRooms).values(roomData).returning();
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

  // Cost item operations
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

  // Publishing operations
  async getLatestPublishedVersion(projectId: string): Promise<PublishedVersion | undefined> {
    const [version] = await db
      .select()
      .from(publishedVersions)
      .where(and(eq(publishedVersions.projectId, projectId), eq(publishedVersions.isLatestPublished, true)));
    return version;
  }

  async getAllVersions(projectId: string): Promise<PublishedVersion[]> {
    return db
      .select()
      .from(publishedVersions)
      .where(eq(publishedVersions.projectId, projectId))
      .orderBy(desc(publishedVersions.createdAt));
  }

  async getVersion(versionId: string): Promise<PublishedVersion | undefined> {
    const [version] = await db.select().from(publishedVersions).where(eq(publishedVersions.id, versionId));
    return version;
  }

  async createVersion(versionData: InsertPublishedVersion): Promise<PublishedVersion> {
    // If this is being set as the latest published, unmark all others
    if (versionData.isLatestPublished) {
      await db
        .update(publishedVersions)
        .set({ isLatestPublished: false })
        .where(eq(publishedVersions.projectId, versionData.projectId));
    }

    const [version] = await db.insert(publishedVersions).values(versionData).returning();
    return version;
  }

  async getAllPhaseVisibilityOverrides(projectId: string): Promise<PhaseVisibilityOverride[]> {
    const projectPhases = await this.getPhasesByProjectId(projectId);
    const phaseIds = projectPhases.map(p => p.id);
    
    if (phaseIds.length === 0) return [];
    
    return db
      .select()
      .from(phaseVisibilityOverrides)
      .where(sql`${phaseVisibilityOverrides.phaseId} = ANY(${phaseIds})`);
  }

  async getAllIdeaVisibilityOverrides(projectId: string): Promise<IdeaVisibilityOverride[]> {
    const projectIdeas = await this.getIdeasByProjectId(projectId);
    const ideaIds = projectIdeas.map(i => i.id);
    
    if (ideaIds.length === 0) return [];
    
    return db
      .select()
      .from(ideaVisibilityOverrides)
      .where(sql`${ideaVisibilityOverrides.ideaId} = ANY(${ideaIds})`);
  }
}

export const storage = new DatabaseStorage();
