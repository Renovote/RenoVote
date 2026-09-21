/**
 * Client-facing data shapes.
 *
 * Routes currently expose these persisted records directly. Keep browser code
 * importing this module rather than the Drizzle schema; route DTOs can evolve
 * here without exposing database implementation details to the client.
 */
export type {
  Address,
  CostItem,
  DraftSnapshot,
  EmailTemplateOverride,
  FloorplanRoom,
  FeaturedItem,
  Idea,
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
