import type { ShowcaseCopy } from "../../contracts/showcase";
import { purchaseFieldsSchema } from "../../contracts/purchases";
import { sql } from "drizzle-orm";
import {
  index,
  jsonb,
  pgTable,
  timestamp,
  varchar,
  text,
  integer,
  boolean,
  decimal,
  real,
  pgEnum,
  unique,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

function generateId(): string {
  const globalCrypto = globalThis.crypto as
    | Crypto
    | (Crypto & { randomUUID?: () => string })
    | undefined;

  if (globalCrypto && typeof globalCrypto.randomUUID === "function") {
    return globalCrypto.randomUUID();
  }

  const pattern = "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx";
  const randomBytes = new Uint8Array(32);
  if (globalCrypto && typeof globalCrypto.getRandomValues === "function") {
    globalCrypto.getRandomValues(randomBytes);
  } else {
    for (let i = 0; i < randomBytes.length; i++) randomBytes[i] = Math.floor(Math.random() * 256);
  }
  let cursor = 0;
  return pattern.replace(/[xy]/g, (char) => {
    const random = randomBytes[cursor++] & 0xf;
    const value = char === "x" ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}

// Enums for project roles and invitation status
export const projectRoleEnum = pgEnum('project_role', ['owner', 'manager', 'collaborator', 'viewer']);
export const invitationStatusEnum = pgEnum('invitation_status', ['pending', 'accepted', 'declined', 'expired']);

export const users = pgTable("users", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  email: varchar("email").unique().notNull(),
  name: varchar("name").notNull().default("User"),
  emailVerified: boolean("email_verified").notNull().default(false),
  firstName: varchar("first_name"),
  lastName: varchar("last_name"),
  profileImageUrl: varchar("profile_image_url"),
  preferredCurrency: varchar("preferred_currency", { length: 3 }).notNull().default("USD"),
  // Null means "use the plan's default" (see imageCompressionDefault in
  // contracts/entitlements.ts); true/false is the person's own choice.
  imageCompression: boolean("image_compression"),
  // Set once the example address has been added, so deleting it never brings it back.
  exampleSeededAt: timestamp("example_seeded_at"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
  updatedAt: timestamp("updated_at").default(sql`CURRENT_TIMESTAMP`),
});

export type UpsertUser = typeof users.$inferInsert;
export type User = typeof users.$inferSelect;

// Addresses
export const addresses = pgTable("addresses", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 100 }).notNull(),
  street: varchar("street", { length: 255 }).notNull(),
  city: varchar("city", { length: 100 }).notNull(),
  state: varchar("state", { length: 100 }),
  zipCode: varchar("zip_code", { length: 20 }),
  country: varchar("country", { length: 100 }).notNull().default("United States"),
  isDefault: boolean("is_default").notNull().default(false),
  isPublic: boolean("is_public").notNull().default(false),
  showNamePublic: boolean("show_name_public").notNull().default(true),
  showStreetPublic: boolean("show_street_public").notNull().default(false),
  showCityPublic: boolean("show_city_public").notNull().default(true),
  showStatePublic: boolean("show_state_public").notNull().default(true),
  showZipCodePublic: boolean("show_zip_code_public").notNull().default(false),
  showCountryPublic: boolean("show_country_public").notNull().default(false),
  floorplanUrl: text("floorplan_url"),
  isArchived: boolean("is_archived").notNull().default(false),
  archivedAt: timestamp("archived_at"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
  updatedAt: timestamp("updated_at").default(sql`CURRENT_TIMESTAMP`),
});

export const insertAddressSchema = createInsertSchema(addresses).omit({
  id: true,
  isArchived: true,
  archivedAt: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertAddress = z.infer<typeof insertAddressSchema>;
export type Address = typeof addresses.$inferSelect;

// Address Memberships
export const addressMemberships = pgTable("address_memberships", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  addressId: varchar("address_id").notNull().references(() => addresses.id, { onDelete: "cascade" }),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: projectRoleEnum("role").notNull().default('viewer'),
  scope: varchar("scope", { length: 255 }).notNull(),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
  updatedAt: timestamp("updated_at").default(sql`CURRENT_TIMESTAMP`),
}, (table) => [
  unique().on(table.addressId, table.userId),
]);

export const insertAddressMembershipSchema = createInsertSchema(addressMemberships).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertAddressMembership = z.infer<typeof insertAddressMembershipSchema>;
export type AddressMembership = typeof addressMemberships.$inferSelect;

export const addressInvitations = pgTable("address_invitations", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  addressId: varchar("address_id").notNull().references(() => addresses.id, { onDelete: "cascade" }),
  email: varchar("email", { length: 255 }).notNull(),
  role: projectRoleEnum("role").notNull().default('viewer'),
  status: invitationStatusEnum("status").notNull().default('pending'),
  token: varchar("token", { length: 255 }).notNull().unique(),
  invitedBy: varchar("invited_by").notNull().references(() => users.id, { onDelete: "cascade" }),
  scope: varchar("scope", { length: 255 }).notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
  updatedAt: timestamp("updated_at").default(sql`CURRENT_TIMESTAMP`),
});

export const insertAddressInvitationSchema = createInsertSchema(addressInvitations).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertAddressInvitation = z.infer<typeof insertAddressInvitationSchema>;
export type AddressInvitation = typeof addressInvitations.$inferSelect;

export const authSessions = pgTable(
  "auth_sessions",
  {
    id: varchar("id").$defaultFn(generateId).primaryKey(),
    userId: varchar("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    token: varchar("token").notNull().unique(),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
    updatedAt: timestamp("updated_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    ipAddress: varchar("ip_address"),
    userAgent: varchar("user_agent"),
  },
  (table) => [
    index("idx_auth_sessions_user_id").on(table.userId),
    index("idx_auth_sessions_token").on(table.token),
  ],
);

export type AuthSession = typeof authSessions.$inferSelect;
export type InsertAuthSession = typeof authSessions.$inferInsert;

export const authAccounts = pgTable(
  "auth_accounts",
  {
    id: varchar("id").$defaultFn(generateId).primaryKey(),
    userId: varchar("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    providerId: varchar("provider_id").notNull(),
    accountId: varchar("account_id").notNull(),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at"),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
    updatedAt: timestamp("updated_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
  },
  (table) => [
    unique("uniq_auth_account_provider").on(table.providerId, table.accountId),
    index("idx_auth_accounts_user_id").on(table.userId),
  ],
);

export type AuthAccount = typeof authAccounts.$inferSelect;
export type InsertAuthAccount = typeof authAccounts.$inferInsert;

export const authVerifications = pgTable(
  "auth_verifications",
  {
    id: varchar("id").$defaultFn(generateId).primaryKey(),
    identifier: varchar("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
    updatedAt: timestamp("updated_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
  },
  (table) => [index("idx_auth_verifications_identifier").on(table.identifier)],
);

export type AuthVerification = typeof authVerifications.$inferSelect;
export type InsertAuthVerification = typeof authVerifications.$inferInsert;

export type { ShowcaseCopy } from "../../contracts/showcase";

// Projects
export const projects = pgTable("projects", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  addressId: varchar("address_id").notNull().references(() => addresses.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 255 }).notNull(),
  description: text("description"),
  ownerId: varchar("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  featuredImageUrl: text("featured_image_url"),
  startingImageUrl: text("starting_image_url"),
  estimatedBudget: decimal("estimated_budget", { precision: 12, scale: 2 }),
  actualBudget: decimal("actual_budget", { precision: 12, scale: 2 }),
  // Held back for what nobody can see yet (old wiring, a damaged subfloor), as a share of the estimate.
  contingencyPercent: decimal("contingency_percent", { precision: 5, scale: 2 }),
  // The practice project every new account starts with. It never counts toward plan limits.
  isExample: boolean("is_example").notNull().default(false),
  showcaseCopy: jsonb("showcase_copy").$type<ShowcaseCopy>(),
  floorplanUrl: text("floorplan_url"),
  useAddressFloorplan: boolean("use_address_floorplan").notNull().default(true),
  isDefault: boolean("is_default").notNull().default(false),
  isPublic: boolean("is_public").notNull().default(false),
  autoPublish: boolean("auto_publish").notNull().default(false),
  isArchived: boolean("is_archived").notNull().default(false),
  archivedAt: timestamp("archived_at"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
  updatedAt: timestamp("updated_at").default(sql`CURRENT_TIMESTAMP`),
});

export const insertProjectSchema = createInsertSchema(projects).omit({
  id: true,
  isArchived: true,
  archivedAt: true,
  createdAt: true,
  updatedAt: true,
}).extend({
  contingencyPercent: z
    .union([z.string(), z.number()])
    .transform((value) => String(value))
    .refine((value) => Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= 100, "Contingency must be between 0 and 100 percent")
    .nullable()
    .optional(),
});

export type InsertProject = z.infer<typeof insertProjectSchema>;
export type Project = typeof projects.$inferSelect;

// Phases
export const phases = pgTable("phases", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  projectId: varchar("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 255 }).notNull(),
  description: text("description"),
  status: varchar("status", { length: 50 }).notNull().default("pending"),
  progress: integer("progress").notNull().default(0),
  estimatedCost: decimal("estimated_cost", { precision: 12, scale: 2 }).notNull().default("0"),
  order: integer("order").notNull().default(0),
  startDate: timestamp("start_date"),
  endDate: timestamp("end_date"),
  isPublic: boolean("is_public").notNull().default(false),
  isArchived: boolean("is_archived").notNull().default(false),
  archivedAt: timestamp("archived_at"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
  updatedAt: timestamp("updated_at").default(sql`CURRENT_TIMESTAMP`),
});

export const insertPhaseSchema = createInsertSchema(phases).omit({
  id: true,
  isArchived: true,
  archivedAt: true,
  createdAt: true,
  updatedAt: true,
}).extend({
  startDate: z.coerce.date().optional().nullable(),
  endDate: z.coerce.date().optional().nullable(),
});

export type InsertPhase = z.infer<typeof insertPhaseSchema>;
export type Phase = typeof phases.$inferSelect;

// Vendors (stubbed for future contractor/vendor tracking)
export const vendors = pgTable("vendors", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  projectId: varchar("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  businessName: varchar("business_name", { length: 255 }).notNull(),
  contactName: varchar("contact_name", { length: 255 }),
  email: varchar("email", { length: 255 }),
  phone: varchar("phone", { length: 50 }),
  website: varchar("website", { length: 500 }),
  logoUrl: text("logo_url"),
  description: text("description"),
  showPricePublic: boolean("show_price_public").notNull().default(false),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
  updatedAt: timestamp("updated_at").default(sql`CURRENT_TIMESTAMP`),
});

export const insertVendorSchema = createInsertSchema(vendors).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertVendor = z.infer<typeof insertVendorSchema>;
export type Vendor = typeof vendors.$inferSelect;

// Tasks
export const tasks = pgTable("tasks", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  projectId: varchar("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  phaseId: varchar("phase_id").notNull().references(() => phases.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 255 }).notNull(),
  description: text("description"),
  status: varchar("status", { length: 50 }).notNull().default("pending"),
  progress: integer("progress").notNull().default(0),
  featuredPhotoUrl: text("featured_photo_url"),
  isDiy: boolean("is_diy").notNull().default(false),
  diySavings: decimal("diy_savings", { precision: 12, scale: 2 }).notNull().default("0"),
  startDate: timestamp("start_date"),
  endDate: timestamp("end_date"),
  isPublic: boolean("is_public").notNull().default(false),
  isArchived: boolean("is_archived").notNull().default(false),
  archivedAt: timestamp("archived_at"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
  updatedAt: timestamp("updated_at").default(sql`CURRENT_TIMESTAMP`),
});

export const insertTaskSchema = createInsertSchema(tasks).omit({
  id: true,
  isArchived: true,
  archivedAt: true,
  createdAt: true,
  updatedAt: true,
}).extend({
  startDate: z.coerce.date().optional().nullable(),
  endDate: z.coerce.date().optional().nullable(),
  diySavings: z.string().refine((value) => Number.isFinite(Number(value)) && Number(value) >= 0, "Savings must be nonnegative").optional(),
});

export type InsertTask = z.infer<typeof insertTaskSchema>;
export type Task = typeof tasks.$inferSelect;

// Task-Room assignment (many-to-many)
export const taskRooms = pgTable("task_rooms", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  taskId: varchar("task_id").notNull().references(() => tasks.id, { onDelete: "cascade" }),
  roomId: varchar("room_id").notNull().references(() => floorplanRooms.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
});

export const insertTaskRoomSchema = createInsertSchema(taskRooms).omit({
  id: true,
  createdAt: true,
});

export type InsertTaskRoom = z.infer<typeof insertTaskRoomSchema>;
export type TaskRoom = typeof taskRooms.$inferSelect;

// Task Photos (progress/completion photos)
export const taskPhotos = pgTable("task_photos", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  taskId: varchar("task_id").notNull().references(() => tasks.id, { onDelete: "cascade" }),
  photoUrl: text("photo_url").notNull(),
  caption: text("caption"),
  photoType: varchar("photo_type", { length: 20 }),
  order: integer("order").notNull().default(0),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
});

export const insertTaskPhotoSchema = createInsertSchema(taskPhotos).omit({
  id: true,
  createdAt: true,
}).extend({
  photoType: z.enum(["before", "after"]).optional().nullable(),
});

export type InsertTaskPhoto = z.infer<typeof insertTaskPhotoSchema>;
export type TaskPhoto = typeof taskPhotos.$inferSelect;

// Task Costs (actual costs with receipts)
export const taskCosts = pgTable("task_costs", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  taskId: varchar("task_id").notNull().references(() => tasks.id, { onDelete: "cascade" }),
  amount: decimal("amount", { precision: 12, scale: 2 }).notNull(),
  description: text("description"),
  vendorId: varchar("vendor_id").references(() => vendors.id, { onDelete: "set null" }),
  paidDate: timestamp("paid_date"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
  updatedAt: timestamp("updated_at").default(sql`CURRENT_TIMESTAMP`),
});

export const insertTaskCostSchema = createInsertSchema(taskCosts).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
}).extend({
  paidDate: z.coerce.date().optional().nullable(),
});

export type InsertTaskCost = z.infer<typeof insertTaskCostSchema>;
export type TaskCost = typeof taskCosts.$inferSelect;

// Ideas are independent records. What they relate to (categories, rooms, decision
  // candidates, tasks via promotions) lives in link tables, and their old `status` and
  // `task_id` are derived from those (see server/idea-links.ts). Existing SQLite-family
  // databases keep the two legacy columns as inert, emptied columns, because SQLite
  // cannot drop a column that carries a foreign key without rebuilding the table.
export const ideas = pgTable("ideas", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  projectId: varchar("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  title: varchar("title", { length: 255 }).notNull(),
  description: text("description"),
  imageUrls: text("image_urls").array(),
  // "idea" is the ordinary kind. "room_use" is a proposal for what a room is for; it is kept off the
  // Ideas page, the public showcase and the plan's item count.
  kind: varchar("kind", { length: 15 }).notNull().default("idea"),
  verified: boolean("verified").notNull().default(false),
  estimatedCost: decimal("estimated_cost", { precision: 12, scale: 2 }).default("0"),
  actualCost: decimal("actual_cost", { precision: 12, scale: 2 }),
  plannedDate: timestamp("planned_date"),
  reportedAt: timestamp("reported_at"),
  isPublic: boolean("is_public").notNull().default(false),
  isArchived: boolean("is_archived").notNull().default(false),
  archivedAt: timestamp("archived_at"),
  createdById: varchar("created_by_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
  updatedAt: timestamp("updated_at").default(sql`CURRENT_TIMESTAMP`),
});

export const insertIdeaSchema = createInsertSchema(ideas).omit({
  id: true,
  isArchived: true,
  archivedAt: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertIdea = z.infer<typeof insertIdeaSchema>;
export type Idea = typeof ideas.$inferSelect;

// Products or materials featured by an idea. These are references for voting
// and planning; observed prices never contribute to the project budget.
export const featuredItems = pgTable("featured_items", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  ideaId: varchar("idea_id").notNull().references(() => ideas.id, { onDelete: "cascade" }),
  taskId: varchar("task_id").references(() => tasks.id, { onDelete: "set null" }),
  sourceUrl: text("source_url"),
  renovoteAffiliate: boolean("renovote_affiliate").notNull().default(false),
  name: varchar("name", { length: 255 }).notNull(),
  description: text("description"),
  imageUrl: text("image_url"),
  retailerName: varchar("retailer_name", { length: 255 }),
  observedPrice: decimal("observed_price", { precision: 12, scale: 2 }),
  purchasedPrice: decimal("purchased_price", { precision: 12, scale: 2 }),
  // Purchase tracking (see contracts/purchases.ts). These are private: the public showcase
  // serves products through an explicit field list that does not include them.
  purchaseStatus: varchar("purchase_status", { length: 15 }).notNull().default("considering"),
  orderedAt: timestamp("ordered_at"),
  deliveredAt: timestamp("delivered_at"),
  installedAt: timestamp("installed_at"),
  leadTimeDays: integer("lead_time_days"),
  dimensions: text("dimensions"),
  finish: text("finish"),
  material: text("material"),
  warrantyNote: text("warranty_note"),
  returnPolicy: text("return_policy"),
  batchNote: text("batch_note"),
  spareQuantity: integer("spare_quantity"),
  receiptUrl: text("receipt_url"),
  currency: varchar("currency", { length: 3 }).notNull().default("USD"),
  isPublic: boolean("is_public").notNull().default(false),
  scrapedAt: timestamp("scraped_at"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
  updatedAt: timestamp("updated_at").default(sql`CURRENT_TIMESTAMP`),
});

export const insertFeaturedItemSchema = createInsertSchema(featuredItems).omit({
  renovoteAffiliate: true,
  id: true,
  createdAt: true,
  updatedAt: true,
}).extend({
  scrapedAt: z.coerce.date().optional().nullable(),
  purchasedPrice: z.string().refine((value) => Number.isFinite(Number(value)) && Number(value) >= 0, "Purchase price must be nonnegative").optional().nullable(),
}).extend(purchaseFieldsSchema.shape);

export type InsertFeaturedItem = z.infer<typeof insertFeaturedItemSchema>;
export type FeaturedItem = typeof featuredItems.$inferSelect;

// Floorplan Rooms
export const floorplanRooms = pgTable("floorplan_rooms", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  addressId: varchar("address_id").notNull().references(() => addresses.id, { onDelete: "cascade" }),
  projectId: varchar("project_id").references(() => projects.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 255 }).notNull(),
  x: decimal("x", { precision: 5, scale: 2 }).notNull(),
  y: decimal("y", { precision: 5, scale: 2 }).notNull(),
  polygon: jsonb("polygon"), // Array of {x, y} coordinates for the room shape
  color: varchar("color", { length: 20 }).default("#3b82f6"), // Background color for the room
  phaseId: varchar("phase_id").references(() => phases.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
});

export const insertFloorplanRoomSchema = createInsertSchema(floorplanRooms).omit({
  id: true,
  createdAt: true,
});

export type InsertFloorplanRoom = z.infer<typeof insertFloorplanRoomSchema>;
export type FloorplanRoom = typeof floorplanRooms.$inferSelect;

// Floorplan Assets
export const floorplanAssets = pgTable("floorplan_assets", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  addressId: varchar("address_id").notNull().references(() => addresses.id, { onDelete: "cascade" }),
  projectId: varchar("project_id").references(() => projects.id, { onDelete: "set null" }),
  uploadedBy: varchar("uploaded_by").references(() => users.id, { onDelete: "set null" }),
  label: varchar("label", { length: 255 }),
  url: text("url").notNull(),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
});

export const insertFloorplanAssetSchema = createInsertSchema(floorplanAssets).omit({
  id: true,
  createdAt: true,
});

export type InsertFloorplanAsset = z.infer<typeof insertFloorplanAssetSchema>;
export type FloorplanAsset = typeof floorplanAssets.$inferSelect;

// Binary content belongs to the configured asset adapter; this table is the
// provider-neutral authorization and ownership record for newly uploaded files.
export const assetMetadata = pgTable("asset_metadata", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  addressId: varchar("address_id").references(() => addresses.id, { onDelete: "set null" }),
  projectId: varchar("project_id").references(() => projects.id, { onDelete: "set null" }),
  uploadedBy: varchar("uploaded_by").references(() => users.id, { onDelete: "set null" }),
  originalFilename: varchar("original_filename", { length: 512 }).notNull(),
  storageKey: text("storage_key").notNull().unique(),
  mimeType: varchar("mime_type", { length: 255 }),
  size: integer("size").notNull(),
  assetType: varchar("asset_type", { length: 80 }).notNull(),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
});

export const insertAssetMetadataSchema = createInsertSchema(assetMetadata).omit({
  id: true,
  createdAt: true,
});

export type InsertAssetMetadata = z.infer<typeof insertAssetMetadataSchema>;
export type AssetMetadata = typeof assetMetadata.$inferSelect;

// Cost Items
export const costItems = pgTable("cost_items", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  phaseId: varchar("phase_id").notNull().references(() => phases.id, { onDelete: "cascade" }),
  category: varchar("category", { length: 255 }).notNull(),
  description: text("description"),
  estimatedCost: decimal("estimated_cost", { precision: 12, scale: 2 }).notNull(),
  actualCost: decimal("actual_cost", { precision: 12, scale: 2 }).default("0"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
  updatedAt: timestamp("updated_at").default(sql`CURRENT_TIMESTAMP`),
});

export const insertCostItemSchema = createInsertSchema(costItems).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertCostItem = z.infer<typeof insertCostItemSchema>;
export type CostItem = typeof costItems.$inferSelect;

// Project Visibility Settings
export const projectVisibilitySettings = pgTable("project_visibility_settings", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  projectId: varchar("project_id").notNull().unique().references(() => projects.id, { onDelete: "cascade" }),
  defaultNewItemsPublic: boolean("default_new_items_public").notNull().default(false),
  showPricesPublic: boolean("show_prices_public").notNull().default(true),
  showProgressPublic: boolean("show_progress_public").notNull().default(true),
  showDatesPublic: boolean("show_dates_public").notNull().default(true),
  showPhasesPublic: boolean("show_phases_public").notNull().default(true),
  showTasksPublic: boolean("show_tasks_public").notNull().default(true),
  showIdeasPublic: boolean("show_ideas_public").notNull().default(true),
  showVendorsPublic: boolean("show_vendors_public").notNull().default(false),
  showCostItemsPublic: boolean("show_cost_items_public").notNull().default(false),
  showFloorplanPublic: boolean("show_floorplan_public").notNull().default(true),
  showFooterPublic: boolean("show_footer_public").notNull().default(true),
  heroDisplayMode: varchar("hero_display_mode", { length: 20 }).notNull().default("static"),
  footerContactEmail: varchar("footer_contact_email", { length: 255 }),
  footerInstagramUrl: varchar("footer_instagram_url", { length: 500 }),
  footerPinterestUrl: varchar("footer_pinterest_url", { length: 500 }),
  // The "Powered by RenoVote" credit. On unless turned off, and plans that carry the
  // credit (renovoteBranding) cannot turn it off: see showRenovoteCredit() in services/public-projection.ts.
  showRenovoteCredit: boolean("show_renovote_credit").notNull().default(true),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
  updatedAt: timestamp("updated_at").default(sql`CURRENT_TIMESTAMP`),
});

export const insertProjectVisibilitySettingsSchema = createInsertSchema(projectVisibilitySettings).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertProjectVisibilitySettings = z.infer<typeof insertProjectVisibilitySettingsSchema>;
export type ProjectVisibilitySettings = typeof projectVisibilitySettings.$inferSelect;

// Phase Visibility Overrides (per-item exceptions to global settings)
export const phaseVisibilityOverrides = pgTable("phase_visibility_overrides", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  phaseId: varchar("phase_id").notNull().unique().references(() => phases.id, { onDelete: "cascade" }),
  showPrice: boolean("show_price"),
  showProgress: boolean("show_progress"),
  showDates: boolean("show_dates"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
  updatedAt: timestamp("updated_at").default(sql`CURRENT_TIMESTAMP`),
});

export const insertPhaseVisibilityOverrideSchema = createInsertSchema(phaseVisibilityOverrides).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertPhaseVisibilityOverride = z.infer<typeof insertPhaseVisibilityOverrideSchema>;
export type PhaseVisibilityOverride = typeof phaseVisibilityOverrides.$inferSelect;

// Task Visibility Overrides (per-item exceptions to global settings)
export const taskVisibilityOverrides = pgTable("task_visibility_overrides", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  taskId: varchar("task_id").notNull().unique().references(() => tasks.id, { onDelete: "cascade" }),
  showPrice: boolean("show_price"),
  showProgress: boolean("show_progress"),
  showDates: boolean("show_dates"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
  updatedAt: timestamp("updated_at").default(sql`CURRENT_TIMESTAMP`),
});

export const insertTaskVisibilityOverrideSchema = createInsertSchema(taskVisibilityOverrides).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertTaskVisibilityOverride = z.infer<typeof insertTaskVisibilityOverrideSchema>;
export type TaskVisibilityOverride = typeof taskVisibilityOverrides.$inferSelect;

// Idea Visibility Overrides (per-item exceptions to global settings)
export const ideaVisibilityOverrides = pgTable("idea_visibility_overrides", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  ideaId: varchar("idea_id").notNull().unique().references(() => ideas.id, { onDelete: "cascade" }),
  showPrice: boolean("show_price"),
  showDates: boolean("show_dates"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
  updatedAt: timestamp("updated_at").default(sql`CURRENT_TIMESTAMP`),
});

export const insertIdeaVisibilityOverrideSchema = createInsertSchema(ideaVisibilityOverrides).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertIdeaVisibilityOverride = z.infer<typeof insertIdeaVisibilityOverrideSchema>;
export type IdeaVisibilityOverride = typeof ideaVisibilityOverrides.$inferSelect;

// Published Versions (snapshots of published state)
export const publishedVersions = pgTable("published_versions", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  projectId: varchar("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  versionNumber: integer("version_number").notNull().default(1),
  isSnapshot: boolean("is_snapshot").notNull().default(false),
  isLatestPublished: boolean("is_latest_published").notNull().default(false),
  label: varchar("label", { length: 255 }),
  phases: jsonb("phases").notNull(),
  tasks: jsonb("tasks").notNull(),
  ideas: jsonb("ideas").notNull(),
  visibilitySettings: jsonb("visibility_settings").notNull(),
  phaseOverrides: jsonb("phase_overrides").notNull(),
  taskOverrides: jsonb("task_overrides").notNull(),
  ideaOverrides: jsonb("idea_overrides").notNull(),
  projectSnapshot: jsonb("project_snapshot").notNull().default({}),
  costItems: jsonb("cost_items").notNull().default([]),
  taskCosts: jsonb("task_costs").notNull().default([]),
  taskPhotos: jsonb("task_photos").notNull().default([]),
  featuredItems: jsonb("featured_items").notNull().default([]),
  floorplanRooms: jsonb("floorplan_rooms").notNull().default([]),
  publishedBy: varchar("published_by").notNull().references(() => users.id, { onDelete: "cascade" }),
  description: text("description"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
});

export const insertPublishedVersionSchema = createInsertSchema(publishedVersions).omit({
  id: true,
  createdAt: true,
});

export type InsertPublishedVersion = z.infer<typeof insertPublishedVersionSchema>;
export type PublishedVersion = typeof publishedVersions.$inferSelect;

// Draft Snapshots (saved drafts that haven't been published)
export const draftSnapshots = pgTable("draft_snapshots", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  projectId: varchar("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 255 }).notNull(),
  description: text("description"),
  savedBy: varchar("saved_by").notNull().references(() => users.id, { onDelete: "cascade" }),
  snapshot: jsonb("snapshot").notNull(),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
});

export const insertDraftSnapshotSchema = createInsertSchema(draftSnapshots).omit({
  id: true,
  createdAt: true,
});

// One row per reconcileEntitlements() pass that actually changed something
// (see server/services/entitlements-reconcile.ts) — the record a customer
// sees when a plan downgrade archived or unpublished something on their
// behalf, so it doesn't just look like data silently vanished.
export const entitlementReconciliations = pgTable("entitlement_reconciliations", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  archivedProjectIds: jsonb("archived_project_ids").notNull(),
  unpublishedProjectIds: jsonb("unpublished_project_ids").notNull(),
  archivedItems: jsonb("archived_items").notNull(),
  acknowledgedAt: timestamp("acknowledged_at"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
});

export type EntitlementReconciliation = typeof entitlementReconciliations.$inferSelect;

// One row per cleaned product URL a free-plan showcase has asked RenoVote's main
// site about (see server/services/affiliate-links.ts): what it answered, and when
// to ask again. Persisted rather than cached in memory because the answer can take
// minutes to arrive and a Cloudflare Worker keeps no memory between requests.
// Timestamps are ISO-8601 text, compared in code, so they behave the same on
// SQLite, D1 and Postgres.
export const affiliateLookups = pgTable("affiliate_lookups", {
  cleanUrl: text("clean_url").primaryKey(),
  // pending: not answered yet | match: affiliateUrl is RenoVote's link | none: no partner link | failed: gave up for now
  status: varchar("status", { length: 16 }).notNull().default("pending"),
  affiliateUrl: text("affiliate_url"),
  attempts: integer("attempts").notNull().default(0),
  nextAttemptAt: text("next_attempt_at").notNull(),
  checkedAt: text("checked_at"),
});

export type AffiliateLookup = typeof affiliateLookups.$inferSelect;

export type InsertDraftSnapshot = z.infer<typeof insertDraftSnapshotSchema>;
export type DraftSnapshot = typeof draftSnapshots.$inferSelect;

// Project Members (for role-based access control)
export const projectMembers = pgTable("project_members", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  projectId: varchar("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: projectRoleEnum("role").notNull().default('viewer'),
  scope: varchar("scope", { length: 255 }).notNull(),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
  updatedAt: timestamp("updated_at").default(sql`CURRENT_TIMESTAMP`),
}, (table) => [
  unique().on(table.projectId, table.userId),
]);

export const insertProjectMemberSchema = createInsertSchema(projectMembers).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertProjectMember = z.infer<typeof insertProjectMemberSchema>;
export type ProjectMember = typeof projectMembers.$inferSelect;

export interface ProjectMemberWithUser extends ProjectMember {
  user: Pick<User, "id" | "email" | "name" | "firstName" | "lastName" | "profileImageUrl"> | null;
}

// Project Invitations
export const projectInvitations = pgTable("project_invitations", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  projectId: varchar("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  email: varchar("email", { length: 255 }).notNull(),
  role: projectRoleEnum("role").notNull().default('viewer'),
  status: invitationStatusEnum("status").notNull().default('pending'),
  token: varchar("token", { length: 255 }).notNull().unique(),
  invitedBy: varchar("invited_by").notNull().references(() => users.id, { onDelete: "cascade" }),
  scope: varchar("scope", { length: 255 }).notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
  updatedAt: timestamp("updated_at").default(sql`CURRENT_TIMESTAMP`),
});

export const insertProjectInvitationSchema = createInsertSchema(projectInvitations).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertProjectInvitation = z.infer<typeof insertProjectInvitationSchema>;
export type ProjectInvitation = typeof projectInvitations.$inferSelect;

// Idea Vendors (many-to-many relationship)
export const ideaVendors = pgTable("idea_vendors", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  ideaId: varchar("idea_id").notNull().references(() => ideas.id, { onDelete: "cascade" }),
  vendorId: varchar("vendor_id").notNull().references(() => vendors.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
}, (table) => [
  unique().on(table.ideaId, table.vendorId),
]);

export const insertIdeaVendorSchema = createInsertSchema(ideaVendors).omit({
  id: true,
  createdAt: true,
});

export type InsertIdeaVendor = z.infer<typeof insertIdeaVendorSchema>;
export type IdeaVendor = typeof ideaVendors.$inferSelect;

// Categories bucket ideas for search and grouping. They never restrict what a
// decision can pull from.
export const categories = pgTable("categories", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  projectId: varchar("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 100 }).notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  createdById: varchar("created_by_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
}, (table) => [
  unique().on(table.projectId, table.name),
]);

export const insertCategorySchema = createInsertSchema(categories).omit({
  id: true,
  createdAt: true,
}).extend({
  name: z.string().trim().min(1).max(100),
});

export type InsertCategory = z.infer<typeof insertCategorySchema>;
export type Category = typeof categories.$inferSelect;

// An idea can sit in any number of categories and rooms; neither side owns the other.
export const ideaCategories = pgTable("idea_categories", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  ideaId: varchar("idea_id").notNull().references(() => ideas.id, { onDelete: "cascade" }),
  categoryId: varchar("category_id").notNull().references(() => categories.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
}, (table) => [
  unique().on(table.ideaId, table.categoryId),
]);

export type IdeaCategory = typeof ideaCategories.$inferSelect;

export const ideaRooms = pgTable("idea_rooms", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  ideaId: varchar("idea_id").notNull().references(() => ideas.id, { onDelete: "cascade" }),
  roomId: varchar("room_id").notNull().references(() => floorplanRooms.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
}, (table) => [
  unique().on(table.ideaId, table.roomId),
]);

export type IdeaRoom = typeof ideaRooms.$inferSelect;

// Ad hoc 1-10 scores: a member's casual signal on an idea, any time. These
// replace the old +1/-1 votes and are separate from formal decision ballots.
export const ideaScores = pgTable("idea_scores", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  ideaId: varchar("idea_id").notNull().references(() => ideas.id, { onDelete: "cascade" }),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  score: integer("score").notNull(),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
  updatedAt: timestamp("updated_at").default(sql`CURRENT_TIMESTAMP`),
}, (table) => [
  unique().on(table.ideaId, table.userId),
]);

export type IdeaScore = typeof ideaScores.$inferSelect;

// One-time data migrations that must not run twice (for example turning legacy
// votes into scores), so a user deleting a score is never undone by a restart.
export const dataMigrations = pgTable("data_migrations", {
  id: varchar("id").primaryKey(),
  appliedAt: timestamp("applied_at").default(sql`CURRENT_TIMESTAMP`),
});

// ---------------------------------------------------------------------------
// Decisions (docs/decision-workflow-plan.md). A decision picks from ideas. Every
// foreign key on the promotion chain is SET NULL: deleting a task, idea or
// decision never deletes another, and the promotion keeps a snapshot.
// ---------------------------------------------------------------------------
export const decisions = pgTable("decisions", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  projectId: varchar("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  title: varchar("title", { length: 255 }).notNull(),
  description: text("description"),
  // "choice" picks one idea per slot; "room_use" picks the top few uses for a room.
  kind: varchar("kind", { length: 15 }).notNull().default("choice"),
  roomId: varchar("room_id").references(() => floorplanRooms.id, { onDelete: "set null" }),
  status: varchar("status", { length: 20 }).notNull().default("collecting"),
  currentRound: integer("current_round").notNull().default(0),
  currentCycle: integer("current_cycle").notNull().default(1),
  settings: jsonb("settings").notNull().default({}),
  dueAt: timestamp("due_at"),
  outcomeMode: varchar("outcome_mode", { length: 20 }),
  decidedAt: timestamp("decided_at"),
  decidedByUserId: varchar("decided_by_user_id").references(() => users.id, { onDelete: "set null" }),
  version: integer("version").notNull().default(1),
  createdById: varchar("created_by_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
  updatedAt: timestamp("updated_at").default(sql`CURRENT_TIMESTAMP`),
});

export type Decision = typeof decisions.$inferSelect;

export const decisionSlots = pgTable("decision_slots", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  decisionId: varchar("decision_id").notNull().references(() => decisions.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 100 }).notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  weight: real("weight").notNull().default(1),
});

export type DecisionSlot = typeof decisionSlots.$inferSelect;

// The candidate link; ballots hang off it.
export const decisionSlotIdeas = pgTable("decision_slot_ideas", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  slotId: varchar("slot_id").notNull().references(() => decisionSlots.id, { onDelete: "cascade" }),
  ideaId: varchar("idea_id").notNull().references(() => ideas.id, { onDelete: "cascade" }),
  state: varchar("state", { length: 20 }).notNull().default("candidate"),
  declinedInRound: integer("declined_in_round"),
  declineReason: jsonb("decline_reason"),
  addedById: varchar("added_by_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
}, (table) => [
  unique().on(table.slotId, table.ideaId),
]);

export type DecisionSlotIdea = typeof decisionSlotIdeas.$inferSelect;

export const decisionRounds = pgTable("decision_rounds", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  decisionId: varchar("decision_id").notNull().references(() => decisions.id, { onDelete: "cascade" }),
  cycle: integer("cycle").notNull().default(1),
  number: integer("number").notNull(),
  method: varchar("method", { length: 10 }).notNull(),
  target: varchar("target", { length: 15 }).notNull().default("ideas"),
  status: varchar("status", { length: 10 }).notNull().default("open"),
  openedAt: timestamp("opened_at").default(sql`CURRENT_TIMESTAMP`),
  closesAt: timestamp("closes_at"),
  closedAt: timestamp("closed_at"),
  closeReason: varchar("close_reason", { length: 15 }),
  closedByUserId: varchar("closed_by_user_id").references(() => users.id, { onDelete: "set null" }),
  // Snapshot written on close: scores by pool, cull outcome, classification.
  result: jsonb("result"),
}, (table) => [
  unique().on(table.decisionId, table.cycle, table.number),
]);

export type DecisionRound = typeof decisionRounds.$inferSelect;

// Who is voting. Members only for now; guests, accounts and anonymous voters add rows, not a migration.
export const voterIdentities = pgTable("voter_identities", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  kind: varchar("kind", { length: 15 }).notNull().default("member"),
  userId: varchar("user_id").references(() => users.id, { onDelete: "set null" }).unique(),
  upstreamSubject: varchar("upstream_subject", { length: 255 }),
  displayName: varchar("display_name", { length: 255 }),
  email: varchar("email", { length: 255 }),
  metadata: jsonb("metadata"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
});

export type VoterIdentity = typeof voterIdentities.$inferSelect;

// The roster of people expected to vote, frozen when the vote opens.
export const decisionVoters = pgTable("decision_voters", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  decisionId: varchar("decision_id").notNull().references(() => decisions.id, { onDelete: "cascade" }),
  voterIdentityId: varchar("voter_identity_id").notNull().references(() => voterIdentities.id, { onDelete: "cascade" }),
  pool: varchar("pool", { length: 15 }).notNull().default("household"),
  required: boolean("required").notNull().default(true),
  invitedAt: timestamp("invited_at").default(sql`CURRENT_TIMESTAMP`),
  lastReminderAt: timestamp("last_reminder_at"),
}, (table) => [
  unique().on(table.decisionId, table.voterIdentityId),
]);

export type DecisionVoter = typeof decisionVoters.$inferSelect;

export const ballots = pgTable("ballots", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  roundId: varchar("round_id").notNull().references(() => decisionRounds.id, { onDelete: "cascade" }),
  voterIdentityId: varchar("voter_identity_id").notNull().references(() => voterIdentities.id, { onDelete: "cascade" }),
  slotIdeaId: varchar("slot_idea_id").references(() => decisionSlotIdeas.id, { onDelete: "cascade" }),
  combinationKey: text("combination_key"),
  value: integer("value").notNull(),
  pool: varchar("pool", { length: 15 }).notNull().default("household"),
  isLate: boolean("is_late").notNull().default(false),
  isSeeded: boolean("is_seeded").notNull().default(false),
  invalidatedAt: timestamp("invalidated_at"),
  invalidatedById: varchar("invalidated_by_id").references(() => users.id, { onDelete: "set null" }),
  metadata: jsonb("metadata"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
  updatedAt: timestamp("updated_at").default(sql`CURRENT_TIMESTAMP`),
}, (table) => [
  unique().on(table.roundId, table.voterIdentityId, table.slotIdeaId),
  unique().on(table.roundId, table.voterIdentityId, table.combinationKey),
]);

export type Ballot = typeof ballots.$inferSelect;

// "Finished voting" is a submission row; partial ballots can be saved but do not count as done.
export const ballotSubmissions = pgTable("ballot_submissions", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  roundId: varchar("round_id").notNull().references(() => decisionRounds.id, { onDelete: "cascade" }),
  voterIdentityId: varchar("voter_identity_id").notNull().references(() => voterIdentities.id, { onDelete: "cascade" }),
  submittedAt: timestamp("submitted_at").default(sql`CURRENT_TIMESTAMP`),
  isLate: boolean("is_late").notNull().default(false),
}, (table) => [
  unique().on(table.roundId, table.voterIdentityId),
]);

export type BallotSubmission = typeof ballotSubmissions.$inferSelect;

// Audit and override log.
export const decisionEvents = pgTable("decision_events", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  decisionId: varchar("decision_id").notNull().references(() => decisions.id, { onDelete: "cascade" }),
  type: varchar("type", { length: 30 }).notNull(),
  actorUserId: varchar("actor_user_id").references(() => users.id, { onDelete: "set null" }),
  payload: jsonb("payload"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
});

export type DecisionEvent = typeof decisionEvents.$inferSelect;

// A decided slot's winning idea, optionally attached to a task. Optionally
// relational, never dependent: every link may be null and the snapshot keeps the
// record readable if the idea or task disappears.
export const promotions = pgTable("promotions", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  decisionId: varchar("decision_id").references(() => decisions.id, { onDelete: "set null" }),
  slotId: varchar("slot_id").references(() => decisionSlots.id, { onDelete: "set null" }),
  ideaId: varchar("idea_id").references(() => ideas.id, { onDelete: "set null" }),
  taskId: varchar("task_id").references(() => tasks.id, { onDelete: "set null" }),
  snapshot: jsonb("snapshot").notNull().default({}),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
  updatedAt: timestamp("updated_at").default(sql`CURRENT_TIMESTAMP`),
});

export type Promotion = typeof promotions.$inferSelect;

// Email Template Overrides — customized copy for transactional emails,
// keyed by template name. A missing row means "use the built-in default".
export const emailTemplateOverrides = pgTable("email_template_overrides", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  templateKey: varchar("template_key", { length: 100 }).notNull().unique(),
  subject: text("subject"),
  heading: text("heading"),
  bodyText: text("body_text"),
  ctaLabel: varchar("cta_label", { length: 100 }),
  updatedBy: varchar("updated_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
  updatedAt: timestamp("updated_at").default(sql`CURRENT_TIMESTAMP`),
});

export const upsertEmailTemplateOverrideSchema = createInsertSchema(emailTemplateOverrides)
  .pick({
    subject: true,
    heading: true,
    bodyText: true,
    ctaLabel: true,
  })
  .partial();

export type UpsertEmailTemplateOverride = z.infer<typeof upsertEmailTemplateOverrideSchema>;
export type EmailTemplateOverride = typeof emailTemplateOverrides.$inferSelect;

// API tokens for MCP clients. Only a hash of the secret is kept; `role` caps what the
// token may do on top of what its owner may do (see server/mcp/roles.ts).
export const mcpTokens = pgTable("mcp_tokens", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 100 }).notNull(),
  role: varchar("role", { length: 20 }).notNull().default("read_only"),
  tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
  tokenPrefix: varchar("token_prefix", { length: 16 }).notNull(),
  expiresAt: timestamp("expires_at"),
  lastUsedAt: timestamp("last_used_at"),
  revokedAt: timestamp("revoked_at"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
});

export type McpToken = typeof mcpTokens.$inferSelect;

// One row per change an MCP client made.
export const mcpAuditLog = pgTable("mcp_audit_log", {
  id: varchar("id").$defaultFn(generateId).primaryKey(),
  tokenId: varchar("token_id"),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tool: varchar("tool", { length: 100 }).notNull(),
  method: varchar("method", { length: 10 }).notNull(),
  path: text("path").notNull(),
  status: integer("status").notNull(),
  // "token" for an API token, "help-chat" for the help chat's signed requests.
  source: varchar("source", { length: 20 }).notNull().default("token"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
});

// Ids of signed help-chat requests that made a change, so a replay inside the request's short life is refused.
export const mcpDelegationJtis = pgTable("mcp_delegation_jtis", {
  jti: varchar("jti", { length: 128 }).primaryKey(),
  expiresAt: timestamp("expires_at").notNull(),
});
