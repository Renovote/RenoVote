/**
 * Client-facing data shapes.
 *
 * Routes currently expose these persisted records directly. Keep browser code
 * importing this module rather than the Drizzle schema; route DTOs can evolve
 * here without exposing database implementation details to the client.
 */
import type { Idea as StoredIdea } from "../server/database/schema";
import type { IdeaLinks } from "./decisions";

/** An idea as the API returns it: the stored record plus the links derived from decisions. */
/** `kind` is server bookkeeping (ordinary ideas vs room-use proposals); client code never has to set it. */
export type Idea = Omit<StoredIdea, "kind"> & { kind?: string } & IdeaLinks;

export type {
  Address,
  Category,
  CostItem,
  DraftSnapshot,
  EmailTemplateOverride,
  FloorplanRoom,
  FeaturedItem,
  IdeaVendor,
  IdeaVisibilityOverride,
  InsertAddress,
  InsertPhase,
  InsertVendor,
  Phase,
  PhaseVisibilityOverride,
  Project,
  ProjectInvitation,
  ProjectMemberWithUser,
  ProjectVisibilitySettings,
  PublishedVersion,
  Task,
  TaskCost,
  TaskPhoto,
  TaskRoom,
  TaskVisibilityOverride,
  User,
  Vendor,
} from "../server/database/schema";
