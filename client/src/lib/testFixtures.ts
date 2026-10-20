import {
  type Address,
  type CostItem,
  type DraftSnapshot,
  type EmailTemplateOverride,
  type FloorplanRoom,
  type Idea,
  type IdeaVisibilityOverride,
  type IdeaVendor,
  type Phase,
  type PhaseVisibilityOverride,
  type Project,
  type ProjectInvitation,
  type ProjectMemberWithUser,
  type ProjectVisibilitySettings,
  type PublishedVersion,
  type Task,
  type TaskVisibilityOverride,
  type TaskCost,
  type TaskPhoto,
  type TaskRoom,
  type User,
  type Vendor,
} from "@contracts/models";
import type { FloorplanAsset, FloorplanSummary } from "@/types/floorplan";
import { getSampleAssetUrl } from "./sampleAssets";

interface TestInvitationDetails {
  token: string;
  email: string;
  role: string;
  projectId: string;
  projectName: string;
  expiresAt: string;
  invitedBy: string | null;
}

interface TestScoreSummary {
  ideaId: string;
  /** Score per user id, so the fixture can answer for the signed-in demo user. */
  scores: Record<string, number>;
}

interface TestPublicProject {
  estimatedBudget?: string | null;
  actualBudget?: string | null;
  showcaseCopy?: Project["showcaseCopy"];
  id: string;
  name: string;
  featuredImageUrl: string | null;
  startingImageUrl: string | null;
  description: string | null;
  ownerId: string;
  ownerFirstName: string | null;
  ownerLastName: string | null;
  publishedAt: string;
}

interface MutableTestData {
  user: User;
  addresses: Address[];
  projects: Project[];
  projectMembers: ProjectMemberWithUser[];
  invitations: ProjectInvitation[];
  invitationDetails: TestInvitationDetails[];
  phases: Phase[];
  costItems: CostItem[];
  tasks: Task[];
  taskRooms: TaskRoom[];
  taskPhotos: TaskPhoto[];
  taskCosts: TaskCost[];
  ideas: Idea[];
  ideaScores: TestScoreSummary[];
  ideaVendors: IdeaVendor[];
  vendors: Vendor[];
  floorplanRooms: FloorplanRoom[];
  floorplanAssets: FloorplanAsset[];
  visibilitySettings: ProjectVisibilitySettings[];
  phaseOverrides: PhaseVisibilityOverride[];
  taskOverrides: TaskVisibilityOverride[];
  ideaOverrides: IdeaVisibilityOverride[];
  publishedVersions: PublishedVersion[];
  draftSnapshots: DraftSnapshot[];
  publicProjects: TestPublicProject[];
  emailTemplateOverrides: EmailTemplateOverride[];
}

interface EmailTemplateContent {
  subject: string;
  heading: string;
  bodyText: string;
  ctaLabel: string;
}

const EMAIL_TEMPLATE_DEFAULTS: Record<string, EmailTemplateContent> = {
  welcomeUser: {
    subject: "Welcome to RenoVote!",
    heading: "Welcome, {{userName}}!",
    bodyText:
      "We're excited to help you plan, organize, and track every part of your renovation.\n\nHead to your dashboard to explore phases, tasks, and ideas, and start tracking your budget.",
    ctaLabel: "Go to dashboard",
  },
  passwordReset: {
    subject: "Reset your RenoVote password",
    heading: "Reset your password, {{userName}}",
    bodyText: "We received a request to reset your RenoVote password. Click the button below to choose a new one.",
    ctaLabel: "Reset password",
  },
  projectInvitation: {
    subject: "You're invited to collaborate on {{projectName}}",
    heading: "Join {{projectName}}",
    bodyText:
      "{{inviterName}} invited you to collaborate on {{projectName}} as a {{role}}.\n\nAccept the invitation below to see phases, tasks, ideas, and the budget as it comes together.",
    ctaLabel: "Accept invitation",
  },
};

const EMAIL_TEMPLATE_LABELS: Record<string, string> = {
  welcomeUser: "Welcome email",
  passwordReset: "Password reset",
  projectInvitation: "Project invitation",
};

function daysFrom(base: Date, offset: number): Date {
  const clone = new Date(base);
  clone.setDate(clone.getDate() + offset);
  return clone;
}

function isoFrom(base: Date, offset: number): string {
  return daysFrom(base, offset).toISOString();
}

const baseDate = new Date("2024-02-01T15:30:00.000Z");

function generateId(prefix: string): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

const demoUser: User = {
  id: "user-demo-001",
  email: "avery.stone@example.com",
  name: "Avery Stone",
  firstName: "Avery",
  lastName: "Stone",
  emailVerified: true,
  profileImageUrl: null,
  preferredCurrency: "USD",
  imageCompression: true,
  exampleSeededAt: null,
  createdAt: baseDate,
  updatedAt: baseDate,
};

const addressId = "addr-heritage-loft";
const secondAddressId = "addr-lake-house";

const sampleAddresses: Address[] = [
  {
    id: addressId,
    userId: demoUser.id,
    name: "Heritage Loft",
    street: "1207 NW Glisan St",
    city: "Portland",
    state: "OR",
    zipCode: "97209",
    country: "United States",
    isDefault: true,
    isPublic: true,
    floorplanUrl: getSampleAssetUrl("floorplanLoft"),
    showNamePublic: true,
    showStreetPublic: false,
    showCityPublic: true,
    showStatePublic: true,
    showZipCodePublic: false,
    showCountryPublic: false,
    createdAt: baseDate,
    isArchived: false,
    archivedAt: null,
    updatedAt: baseDate,
  },
  {
    id: secondAddressId,
    userId: demoUser.id,
    name: "Lake Cottage",
    street: "88 Shoreline Ave",
    city: "Sandpoint",
    state: "ID",
    zipCode: "83864",
    country: "United States",
    isDefault: false,
    isPublic: false,
    floorplanUrl: null,
    showNamePublic: true,
    showStreetPublic: false,
    showCityPublic: true,
    showStatePublic: true,
    showZipCodePublic: false,
    showCountryPublic: false,
    createdAt: baseDate,
    isArchived: false,
    archivedAt: null,
    updatedAt: baseDate,
  },
];

const heritageProjectId = "proj-heritage-kitchen";
const loftRefreshProjectId = "proj-heritage-refresh";
const cottageProjectId = "proj-cottage-exterior";

const sampleProjects: Project[] = [
  {
    id: heritageProjectId,
    addressId,
    ownerId: demoUser.id,
    name: "Historic Loft Kitchen",
    featuredImageUrl: getSampleAssetUrl("marketingHero"),
    estimatedBudget: null, actualBudget: null, contingencyPercent: null, isExample: false, showcaseCopy: null,
    startingImageUrl: getSampleAssetUrl("taskLayoutSketch"),
    description: "Transform the loft kitchen with warm oak cabinetry and brass fixtures.",
    floorplanUrl: null,
    useAddressFloorplan: true,
    isDefault: true,
    isPublic: true,
    autoPublish: false,
    createdAt: baseDate,
    isArchived: false,
    archivedAt: null,
    updatedAt: baseDate,
  },
  {
    id: loftRefreshProjectId,
    addressId,
    ownerId: demoUser.id,
    name: "Loft Lighting Refresh",
    featuredImageUrl: null,
    estimatedBudget: null, actualBudget: null, contingencyPercent: null, isExample: false, showcaseCopy: null,
    startingImageUrl: null,
    description: "Layered lighting plan to highlight exposed brick and new artwork.",
    floorplanUrl: null,
    useAddressFloorplan: true,
    isDefault: false,
    isPublic: false,
    autoPublish: false,
    createdAt: baseDate,
    isArchived: false,
    archivedAt: null,
    updatedAt: baseDate,
  },
  {
    id: cottageProjectId,
    addressId: secondAddressId,
    ownerId: demoUser.id,
    name: "Lake Cottage Exterior",
    featuredImageUrl: null,
    estimatedBudget: null, actualBudget: null, contingencyPercent: null, isExample: false, showcaseCopy: null,
    startingImageUrl: null,
    description: "Upgrade siding, windows, and outdoor living zones for the cottage.",
    floorplanUrl: null,
    useAddressFloorplan: true,
    isDefault: true,
    isPublic: false,
    autoPublish: false,
    createdAt: baseDate,
    isArchived: false,
    archivedAt: null,
    updatedAt: baseDate,
  },
];

const planningPhaseId = "phase-planning";
const roughInPhaseId = "phase-rough-in";
const finishingPhaseId = "phase-finishing";

const samplePhases: Phase[] = [
  {
    id: planningPhaseId,
    projectId: heritageProjectId,
    name: "Planning & Design",
    description: "Define concept palette and finalize cabinet elevations.",
    status: "in_progress",
    progress: 55,
    estimatedCost: "25000",
    order: 1,
    startDate: daysFrom(baseDate, -45),
    endDate: daysFrom(baseDate, -7),
    isPublic: true,
    createdAt: baseDate,
    isArchived: false,
    archivedAt: null,
    updatedAt: baseDate,
  },
  {
    id: roughInPhaseId,
    projectId: heritageProjectId,
    name: "Structural & Rough-In",
    description: "Address electrical and plumbing updates before finishes.",
    status: "in_progress",
    progress: 40,
    estimatedCost: "48000",
    order: 2,
    startDate: daysFrom(baseDate, -6),
    endDate: daysFrom(baseDate, 28),
    isPublic: true,
    createdAt: baseDate,
    isArchived: false,
    archivedAt: null,
    updatedAt: baseDate,
  },
  {
    id: finishingPhaseId,
    projectId: heritageProjectId,
    name: "Finishing & Styling",
    description: "Install cabinetry, lighting, and custom banquette seating.",
    status: "pending",
    progress: 0,
    estimatedCost: "32000",
    order: 3,
    startDate: daysFrom(baseDate, 29),
    endDate: daysFrom(baseDate, 60),
    isPublic: false,
    createdAt: baseDate,
    isArchived: false,
    archivedAt: null,
    updatedAt: baseDate,
  },
];

const sampleCostItems: CostItem[] = [
  {
    id: "cost-architect",
    phaseId: planningPhaseId,
    category: "Architectural Fees",
    description: "Concept drawings and layout iterations",
    estimatedCost: "12000",
    actualCost: "9500",
    createdAt: baseDate,
    updatedAt: baseDate,
  },
  {
    id: "cost-electrical",
    phaseId: roughInPhaseId,
    category: "Electrical",
    description: "Upgrade wiring and add task lighting circuits",
    estimatedCost: "8500",
    actualCost: "0",
    createdAt: baseDate,
    updatedAt: baseDate,
  },
  {
    id: "cost-cabinetry",
    phaseId: finishingPhaseId,
    category: "Cabinetry",
    description: "Custom quarter-sawn oak cabinetry",
    estimatedCost: "18000",
    actualCost: "0",
    createdAt: baseDate,
    updatedAt: baseDate,
  },
];

const draftingTaskId = "task-drafting";
const finishesTaskId = "task-finishes";
const electricalTaskId = "task-electrical";
const paintingTaskId = "task-painting";

const sampleTasks: Task[] = [
  {
    id: draftingTaskId,
    projectId: heritageProjectId,
    phaseId: planningPhaseId,
    name: "Measure and Draft Layout",
    description: "Capture existing conditions and draft the new floorplan.",
    status: "completed",
    progress: 100,
    featuredPhotoUrl: null,
    isDiy: false,
    diySavings: "0",
    startDate: daysFrom(baseDate, -50),
    endDate: daysFrom(baseDate, -42),
    isPublic: true,
    createdAt: baseDate,
    isArchived: false,
    archivedAt: null,
    updatedAt: baseDate,
  },
  {
    id: finishesTaskId,
    projectId: heritageProjectId,
    phaseId: planningPhaseId,
    name: "Select Finish Materials",
    description: "Source cabinetry, tile, and countertop samples.",
    status: "in_progress",
    progress: 60,
    featuredPhotoUrl: null,
    isDiy: false,
    diySavings: "0",
    startDate: daysFrom(baseDate, -30),
    endDate: daysFrom(baseDate, -5),
    isPublic: true,
    createdAt: baseDate,
    isArchived: false,
    archivedAt: null,
    updatedAt: baseDate,
  },
  {
    id: electricalTaskId,
    projectId: heritageProjectId,
    phaseId: roughInPhaseId,
    name: "Install Electrical Rough-In",
    description: "Add recessed lighting and relocate appliance circuits.",
    status: "in_progress",
    progress: 35,
    featuredPhotoUrl: null,
    isDiy: false,
    diySavings: "0",
    startDate: daysFrom(baseDate, -4),
    endDate: daysFrom(baseDate, 10),
    isPublic: false,
    createdAt: baseDate,
    isArchived: false,
    archivedAt: null,
    updatedAt: baseDate,
  },
  {
    id: paintingTaskId,
    projectId: heritageProjectId,
    phaseId: finishingPhaseId,
    name: "Paint Accent Walls",
    description: "Prime surfaces and apply the approved color palette.",
    status: "pending",
    progress: 0,
    featuredPhotoUrl: null,
    isDiy: false,
    diySavings: "0",
    startDate: daysFrom(baseDate, 32),
    endDate: daysFrom(baseDate, 45),
    isPublic: false,
    createdAt: baseDate,
    isArchived: false,
    archivedAt: null,
    updatedAt: baseDate,
  },
];

const kitchenIslandRoomId = "room-kitchen-island";
const pantryRoomId = "room-pantry";
const diningNookRoomId = "room-dining-nook";

const sampleFloorplanRooms: FloorplanRoom[] = [
  {
    id: kitchenIslandRoomId,
    addressId,
    projectId: heritageProjectId,
    name: "Kitchen Core",
    x: "28.4",
    y: "36.2",
    polygon: [
      { x: 22, y: 30 },
      { x: 36, y: 30 },
      { x: 36, y: 42 },
      { x: 22, y: 42 },
    ],
    color: "#f97316",
    phaseId: roughInPhaseId,
    createdAt: baseDate,
  },
  {
    id: pantryRoomId,
    addressId,
    projectId: heritageProjectId,
    name: "Hidden Pantry",
    x: "18.2",
    y: "28.9",
    polygon: [
      { x: 14, y: 24 },
      { x: 22, y: 24 },
      { x: 22, y: 32 },
      { x: 14, y: 32 },
    ],
    color: "#22d3ee",
    phaseId: planningPhaseId,
    createdAt: baseDate,
  },
  {
    id: diningNookRoomId,
    addressId,
    projectId: heritageProjectId,
    name: "Dining Nook",
    x: "40.5",
    y: "30.4",
    polygon: [
      { x: 38, y: 24 },
      { x: 46, y: 24 },
      { x: 46, y: 34 },
      { x: 38, y: 34 },
    ],
    color: "#a855f7",
    phaseId: finishingPhaseId,
    createdAt: baseDate,
  },
];

const sampleFloorplanAssets: FloorplanAsset[] = [
  {
    id: "asset-loft-shared",
    addressId,
    projectId: null,
    uploadedBy: demoUser.id,
    label: "Heritage Loft Shared Plan",
    url: getSampleAssetUrl("floorplanLoft"),
    createdAt: baseDate.toISOString(),
  },
  {
    id: "asset-loft-kitchen",
    addressId,
    projectId: heritageProjectId,
    uploadedBy: demoUser.id,
    label: "Kitchen Renovation Layout",
    url: getSampleAssetUrl("floorplanLoft"),
    createdAt: baseDate.toISOString(),
  },
];

const sampleTaskRooms: TaskRoom[] = [
  {
    id: "taskroom-drafting-core",
    taskId: draftingTaskId,
    roomId: kitchenIslandRoomId,
    createdAt: baseDate,
  },
  {
    id: "taskroom-finishes-pantry",
    taskId: finishesTaskId,
    roomId: pantryRoomId,
    createdAt: baseDate,
  },
  {
    id: "taskroom-electrical-core",
    taskId: electricalTaskId,
    roomId: kitchenIslandRoomId,
    createdAt: baseDate,
  },
];

const sampleTaskPhotos: TaskPhoto[] = [
  {
    id: "photo-layout-sketch",
    taskId: draftingTaskId,
    photoUrl: getSampleAssetUrl("taskLayoutSketch"),
    caption: "Initial layout sketch exploring the island proportions.",
    order: 1,
    photoType: "before",
    createdAt: baseDate,
  },
  {
    id: "photo-electrical",
    taskId: electricalTaskId,
    photoUrl: getSampleAssetUrl("taskElectrical"),
    caption: "Electricians rerouting circuits behind the brick wall.",
    order: 1,
    photoType: "after",
    createdAt: baseDate,
  },
];

const sampleTaskCosts: TaskCost[] = [
  {
    id: "taskcost-drafting",
    taskId: draftingTaskId,
    amount: "1200",
    description: "As-built measurements and CAD drafting",
    vendorId: "vendor-clearsite",
    paidDate: daysFrom(baseDate, -48),
    createdAt: baseDate,
    updatedAt: baseDate,
  },
  {
    id: "taskcost-electricians",
    taskId: electricalTaskId,
    amount: "6400",
    description: "Electrical contractors rough-in labor",
    vendorId: "vendor-northline",
    paidDate: daysFrom(baseDate, 2),
    createdAt: baseDate,
    updatedAt: baseDate,
  },
  {
    id: "taskcost-northline-drafting",
    taskId: draftingTaskId,
    amount: "500",
    description: "Additional site measurements",
    vendorId: "vendor-northline",
    paidDate: daysFrom(baseDate, -40),
    createdAt: baseDate,
    updatedAt: baseDate,
  },
];

const kitchenIdeaId = "idea-kitchen-oak";
const backsplashIdeaId = "idea-backsplash";
const banquetteIdeaId = "idea-banquette";

const sampleIdeas: Idea[] = [
  {
    id: kitchenIdeaId,
    projectId: heritageProjectId,
    taskId: finishesTaskId,
    title: "Oak Cabinetry with Brass Rails",
    description: "Custom oak cabinetry with integrated brass shelving for cookbooks.",
    imageUrls: [getSampleAssetUrl("ideaKitchen")],
    status: "approved",
    verified: true,
    estimatedCost: "18000",
    actualCost: "0",
    plannedDate: null,
    reportedAt: null,
    isPublic: true,
    createdById: demoUser.id,
    createdAt: baseDate,
    isArchived: false,
    archivedAt: null,
    updatedAt: baseDate,
  },
  {
    id: backsplashIdeaId,
    projectId: heritageProjectId,
    taskId: finishesTaskId,
    title: "Handmade Tile Backsplash",
    description: "Emerald zellige tiles with staggered layout behind the range.",
    imageUrls: [getSampleAssetUrl("ideaBacksplash")],
    status: "in_review",
    verified: false,
    estimatedCost: "3200",
    actualCost: "0",
    plannedDate: null,
    reportedAt: null,
    isPublic: true,
    createdById: demoUser.id,
    createdAt: baseDate,
    isArchived: false,
    archivedAt: null,
    updatedAt: baseDate,
  },
  {
    id: banquetteIdeaId,
    projectId: heritageProjectId,
    taskId: paintingTaskId,
    title: "Channel-Tufted Banquette",
    description: "Custom leather banquette wrapping the dining nook.",
    imageUrls: [getSampleAssetUrl("ideaBanquette")],
    status: "pending",
    verified: false,
    estimatedCost: "7200",
    actualCost: "0",
    plannedDate: null,
    reportedAt: null,
    isPublic: false,
    createdById: demoUser.id,
    createdAt: baseDate,
    isArchived: false,
    archivedAt: null,
    updatedAt: baseDate,
  },
];

const sampleIdeaScores: TestScoreSummary[] = [
  { ideaId: kitchenIdeaId, scores: { [demoUser.id]: 8, "member-2": 10 } },
  { ideaId: backsplashIdeaId, scores: { "member-2": 9 } },
  { ideaId: banquetteIdeaId, scores: { "member-2": 3 } },
];

const clearSiteVendorId = "vendor-clearsite";
const northlineVendorId = "vendor-northline";

const sampleVendors: Vendor[] = [
  {
    id: clearSiteVendorId,
    userId: demoUser.id,
    projectId: heritageProjectId,
    businessName: "ClearSite Demolition",
    contactName: "Jane Doe",
    email: "hello@clearsite.example.com",
    phone: "503-555-1070",
    website: "https://clearsite.example.com",
    logoUrl: getSampleAssetUrl("vendorClearSiteLogo"),
    description: "Residential interior demolition and site-preparation specialists for kitchen remodels.",
    showPricePublic: true,
    createdAt: baseDate,
    updatedAt: baseDate,
  },
  {
    id: northlineVendorId,
    userId: demoUser.id,
    projectId: heritageProjectId,
    businessName: "Northline Kitchens",
    contactName: "Luis Alvarez",
    email: "kitchens@example.com",
    phone: "503-555-8822",
    website: "https://northlinekitchens.example.com",
    logoUrl: getSampleAssetUrl("vendorNorthlineLogo"),
    description: "Kitchen remodeling specialists in cabinet placement, wall repair, countertops, backsplash installation, and appliance fitting.",
    showPricePublic: true,
    createdAt: baseDate,
    updatedAt: baseDate,
  },
];

const sampleIdeaVendors: IdeaVendor[] = [
  {
    id: "ideavendor-artisan",
    ideaId: kitchenIdeaId,
    vendorId: clearSiteVendorId,
    createdAt: baseDate,
  },
];

const sampleVisibilitySettings: ProjectVisibilitySettings[] = [
  {
    id: "vis-heritage",
    projectId: heritageProjectId,
    defaultNewItemsPublic: true,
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
    heroDisplayMode: "static",
    footerContactEmail: "hello@renovote.app",
    footerInstagramUrl: null,
    footerPinterestUrl: null,
    showRenovoteCredit: true,
    createdAt: baseDate,
    updatedAt: baseDate,
  },
];

const samplePhaseOverrides: PhaseVisibilityOverride[] = [
  {
    id: "phaseoverride-finishing",
    phaseId: finishingPhaseId,
    showPrice: false,
    showProgress: true,
    showDates: false,
    createdAt: baseDate,
    updatedAt: baseDate,
  },
];

const sampleIdeaOverrides: IdeaVisibilityOverride[] = [
  {
    id: "ideaoverride-banquette",
    ideaId: banquetteIdeaId,
    showPrice: false,
    showDates: null,
    createdAt: baseDate,
    updatedAt: baseDate,
  },
];

const sampleProjectMembers: ProjectMemberWithUser[] = [
  {
    id: "member-owner",
    projectId: heritageProjectId,
    userId: demoUser.id,
    role: "owner",
    scope: `project:${heritageProjectId}`,
    createdAt: baseDate,
    updatedAt: baseDate,
    user: {
      id: demoUser.id,
      email: demoUser.email,
      name: demoUser.name,
      firstName: demoUser.firstName,
      lastName: demoUser.lastName,
      profileImageUrl: demoUser.profileImageUrl,
    },
  },
  {
    id: "member-collaborator",
    projectId: heritageProjectId,
    userId: "user-collab-01",
    role: "collaborator",
    scope: `project:${heritageProjectId}`,
    createdAt: baseDate,
    updatedAt: baseDate,
    user: {
      id: "user-collab-01",
      email: "collab@studioform.com",
      name: "Jordan Lee",
      firstName: "Jordan",
      lastName: "Lee",
      profileImageUrl: null,
    },
  },
];

const sampleInvitations: ProjectInvitation[] = [
  {
    id: "invite-viewer",
    projectId: heritageProjectId,
    email: "viewer@example.com",
    role: "viewer",
    status: "pending",
    token: "invite-token-001",
    invitedBy: demoUser.id,
    scope: `project:${heritageProjectId}`,
    expiresAt: daysFrom(baseDate, 14),
    createdAt: baseDate,
    updatedAt: baseDate,
  },
];

const sampleInvitationDetails: TestInvitationDetails[] = [
  {
    token: "invite-token-001",
    email: "viewer@example.com",
    role: "Viewer",
    projectId: heritageProjectId,
    projectName: "Historic Loft Kitchen",
    expiresAt: isoFrom(baseDate, 14),
    invitedBy: demoUser.name,
  },
];

const samplePublishedVersions: PublishedVersion[] = [
  {
    id: "pub-v1",
    projectId: heritageProjectId,
    versionNumber: 1,
    isSnapshot: false,
    isLatestPublished: true,
    label: "Launch Showcase",
    phases: samplePhases.filter((phase) => phase.isPublic),
    tasks: sampleTasks.filter((task) => task.isPublic),
    ideas: sampleIdeas.filter((idea) => idea.isPublic),
    visibilitySettings: sampleVisibilitySettings[0],
    phaseOverrides: samplePhaseOverrides,
    taskOverrides: [],
    ideaOverrides: sampleIdeaOverrides,
    projectSnapshot: sampleProjects[0],
    costItems: sampleCostItems,
    taskCosts: sampleTaskCosts,
    taskPhotos: sampleTaskPhotos,
    featuredItems: [],
    floorplanRooms: sampleFloorplanRooms,
    publishedBy: demoUser.id,
    description: "Initial public share of the heritage loft renovation.",
    createdAt: daysFrom(baseDate, -1),
  },
];

const sampleDraftSnapshots: DraftSnapshot[] = [
  {
    id: "draft-v1",
    projectId: heritageProjectId,
    name: "Material Board",
    description: "Captured selections before final procurement.",
    savedBy: demoUser.id,
    snapshot: {
      phases: samplePhases,
      ideas: sampleIdeas,
      visibilitySettings: sampleVisibilitySettings[0],
    },
    createdAt: daysFrom(baseDate, -3),
  },
];

const samplePublicProjects: TestPublicProject[] = [
  {
    id: heritageProjectId,
    name: "Historic Loft Kitchen",
    description: sampleProjects[0].description,
    featuredImageUrl: sampleProjects[0].featuredImageUrl,
    estimatedBudget: null, actualBudget: null, showcaseCopy: null,
    startingImageUrl: sampleProjects[0].startingImageUrl,
    ownerId: demoUser.id,
    ownerFirstName: demoUser.firstName,
    ownerLastName: demoUser.lastName,
    publishedAt: isoFrom(baseDate, -1),
  },
];

const initialState: MutableTestData = {
  user: demoUser,
  addresses: sampleAddresses,
  projects: sampleProjects,
  projectMembers: sampleProjectMembers,
  invitations: sampleInvitations,
  invitationDetails: sampleInvitationDetails,
  phases: samplePhases,
  costItems: sampleCostItems,
  tasks: sampleTasks,
  taskRooms: sampleTaskRooms,
  taskPhotos: sampleTaskPhotos,
  taskCosts: sampleTaskCosts,
  ideas: sampleIdeas,
  ideaScores: sampleIdeaScores,
  ideaVendors: sampleIdeaVendors,
  vendors: sampleVendors,
  floorplanRooms: sampleFloorplanRooms,
  floorplanAssets: sampleFloorplanAssets,
  visibilitySettings: sampleVisibilitySettings,
  phaseOverrides: samplePhaseOverrides,
  taskOverrides: [],
  ideaOverrides: sampleIdeaOverrides,
  publishedVersions: samplePublishedVersions,
  draftSnapshots: sampleDraftSnapshots,
  publicProjects: samplePublicProjects,
  emailTemplateOverrides: [],
};

const mutableState: MutableTestData = JSON.parse(JSON.stringify(initialState));

function ensureVisibilitySettings(projectId: string): ProjectVisibilitySettings {
  let settings = mutableState.visibilitySettings.find((item) => item.projectId === projectId);
  if (!settings) {
    settings = {
      id: generateId("visibility"),
      projectId,
      defaultNewItemsPublic: true,
      showPricesPublic: true,
      showProgressPublic: true,
      showDatesPublic: true,
      showPhasesPublic: true,
      showTasksPublic: true,
      showIdeasPublic: true,
      showVendorsPublic: true,
      showCostItemsPublic: true,
      showFloorplanPublic: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    } as unknown as ProjectVisibilitySettings;
    mutableState.visibilitySettings.push(settings);
  }
  return settings;
}

function buildFloorplanSummary(project: Project): FloorplanSummary {
  const address = mutableState.addresses.find((item) => item.id === project.addressId);
  const projectRooms = mutableState.floorplanRooms.filter((room) => room.projectId === project.id);
  const addressRooms = mutableState.floorplanRooms.filter((room) => room.addressId === project.addressId);
  const resolvedRooms = project.useAddressFloorplan ? addressRooms : projectRooms;

  return {
    scope: project.useAddressFloorplan ? "address" : "project",
    rooms: resolvedRooms,
    useAddressFloorplan: project.useAddressFloorplan,
    addressId: project.addressId,
    projectId: project.id,
    addressFloorplanUrl: address?.floorplanUrl ?? null,
    projectFloorplanUrl: project.floorplanUrl ?? null,
    effectiveFloorplanUrl: project.useAddressFloorplan
      ? address?.floorplanUrl ?? null
      : project.floorplanUrl ?? address?.floorplanUrl ?? null,
    addressRoomCount: addressRooms.length,
    projectRoomCount: projectRooms.length,
  } satisfies FloorplanSummary;
}

/** The score fields the API adds to an idea. Public viewers never see the caller's own score. */
function scoreFields(ideaId: string, forPublic = false) {
  const scores = Object.entries(mutableState.ideaScores.find((entry) => entry.ideaId === ideaId)?.scores ?? {});
  const total = scores.reduce((sum, [, score]) => sum + score, 0);
  return {
    myScore: forPublic ? null : (scores.find(([userId]) => userId === mutableState.user.id)?.[1] ?? null),
    scoreAverage: scores.length ? total / scores.length : null,
    scoreCount: scores.length,
    categoryIds: [] as string[],
    roomIds: [] as string[],
    rooms: [] as string[],
  };
}

function jsonResponse(body: unknown, init?: ResponseInit): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
    ...init,
  });
}

function noContentResponse(status = 204): Response {
  return new Response(null, { status });
}

function notFoundResponse(message: string): Response {
  return jsonResponse({ message }, { status: 404 });
}

function getProject(projectId: string): Project | undefined {
  return mutableState.projects.find((project) => project.id === projectId);
}

function serialize<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

interface TestRequest {
  method: string;
  url: URL;
  payload?: unknown;
}

export function handleTestRequest({ method, url, payload }: TestRequest): Response | null {
  const pathname = url.pathname;
  const searchParams = url.searchParams;

  if (method === "GET" && pathname === "/api/session/status") {
    return jsonResponse({
      authenticated: true,
      // oauth: false - a test run has no real openstarterkit.dev tenant to
      // redirect to, unlike the other two flags this fixture turns on to
      // exercise their UI.
      features: { emailTemplates: true, billing: true, billingUrl: "https://openstarterkit.dev/billing", oauth: false, help: false },
    });
  }

  if (method === "GET" && pathname === "/api/auth/user") {
    return jsonResponse(serialize(mutableState.user));
  }

  if (method === "GET" && pathname === "/api/entitlements/reconciliation-events") {
    return jsonResponse([]);
  }

  if (method === "GET" && pathname === "/api/mcp-tokens") {
    return jsonResponse({ tokens: [] });
  }

  if (method === "GET" && pathname === "/api/entitlements/features") {
    return jsonResponse({ showcaseNotes: true, showcasePersonalization: true, showcaseVideo: true, mcpAccess: true });
  }

  if (method === "GET" && pathname === "/api/entitlements/usage") {
    return jsonResponse({
      unlimited: false,
      planTier: "free",
      activeProjects: { current: 1, limit: 1 },
      publicShowcases: { current: 0, limit: 1 },
      collaborators: { current: 1, limit: 1 },
      storageBytes: { current: 0, limit: 100 * 1024 * 1024 },
      originalImageRetention: false,
      renovoteBranding: true,
    });
  }

  if (method === "POST" && pathname === "/api/auth/sign-out") {
    return noContentResponse();
  }

  if (method === "GET" && pathname === "/api/addresses") {
    return jsonResponse(serialize(mutableState.addresses));
  }

  if (method === "PATCH" && pathname === "/api/auth/user") {
    const body = (payload ?? {}) as Record<string, any>;
    Object.assign(mutableState.user, body, { updatedAt: new Date().toISOString() });
    return jsonResponse(serialize(mutableState.user));
  }

  if (method === "POST" && pathname === "/api/addresses") {
    const body = (payload ?? {}) as Record<string, any>;
    const addressId = generateId("addr");
    const address = {
      id: addressId,
      userId: body.userId ?? mutableState.user.id,
      name: body.name ?? "New Address",
      street: body.street ?? "",
      city: body.city ?? "",
      state: body.state ?? "",
      zipCode: body.zipCode ?? "",
      country: body.country ?? "United States",
      isDefault: Boolean(body.isDefault),
      isPublic: Boolean(body.isPublic ?? false),
      floorplanUrl: body.floorplanUrl ?? getSampleAssetUrl("floorplanLoft"),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    } as unknown as Address;

    if (address.isDefault) {
      mutableState.addresses.forEach((existing) => {
        existing.isDefault = false;
      });
    }

    mutableState.addresses.push(address);
    return jsonResponse(serialize(address));
  }

  const addressMatch = pathname.match(/^\/api\/addresses\/([^/]+)(.*)$/);
  if (addressMatch) {
    const addressId = addressMatch[1];
    const suffix = addressMatch[2];
    const address = mutableState.addresses.find((item) => item.id === addressId);

    if (!address) {
      return notFoundResponse("Address not found");
    }

    if (method === "GET" && suffix === "/floorplans") {
      const assets = mutableState.floorplanAssets.filter((asset) => asset.addressId === addressId);
      return jsonResponse(serialize(assets));
    }

    if (method === "PATCH" && suffix === "") {
      const body = (payload ?? {}) as Record<string, any>;
      Object.assign(address, body, { updatedAt: new Date().toISOString() });
      if (typeof body.isDefault === "boolean" && body.isDefault) {
        mutableState.addresses.forEach((item) => {
          item.isDefault = item.id === addressId;
        });
      }
      return jsonResponse(serialize(address));
    }

    if (method === "DELETE" && suffix === "") {
      const index = mutableState.addresses.findIndex((item) => item.id === addressId);
      if (index !== -1) {
        mutableState.addresses.splice(index, 1);
      }
      return noContentResponse();
    }

    if (method === "POST" && suffix === "/set-default") {
      mutableState.addresses.forEach((item) => {
        item.isDefault = item.id === addressId;
      });
      return noContentResponse();
    }
  }

  if (method === "GET" && pathname === "/api/projects") {
    const addressIdParam = searchParams.get("addressId");
    let projects = mutableState.projects;
    if (addressIdParam) {
      projects = projects.filter((project) => project.addressId === addressIdParam);
    }
    return jsonResponse(serialize(projects));
  }

  if (method === "POST" && pathname === "/api/projects") {
    const body = (payload ?? {}) as Record<string, any>;
    const id = `proj-${Math.random().toString(36).slice(2, 10)}`;
    const project: Project = {
      id,
      addressId: body.addressId,
      ownerId: body.ownerId ?? mutableState.user.id,
      name: body.name ?? "Untitled Project",
      featuredImageUrl: body.featuredImageUrl ?? null,
      estimatedBudget: null, actualBudget: null, contingencyPercent: null, isExample: false, showcaseCopy: null,
    startingImageUrl: body.startingImageUrl ?? null,
      description: body.description ?? null,
      floorplanUrl: null,
      useAddressFloorplan: true,
      isDefault: Boolean(body.isDefault),
      isPublic: Boolean(body.isPublic),
      autoPublish: false,
      isArchived: false,
      archivedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    if (project.isDefault) {
      mutableState.projects.forEach((p) => {
        if (p.addressId === project.addressId) {
          p.isDefault = false;
        }
      });
    }
    mutableState.projects.push(project);
    if (project.isPublic) {
      mutableState.publicProjects.push({
        id: project.id,
        name: project.name,
        description: project.description,
        featuredImageUrl: project.featuredImageUrl,
        estimatedBudget: null, actualBudget: null, showcaseCopy: null,
    startingImageUrl: project.startingImageUrl,
        ownerId: project.ownerId,
        ownerFirstName: mutableState.user.firstName,
        ownerLastName: mutableState.user.lastName,
        publishedAt: new Date().toISOString(),
      });
    }
    return jsonResponse(serialize(project));
  }

  const projectIdMatch = pathname.match(/^\/api\/projects\/([^/]+)(.*)$/);
  if (projectIdMatch) {
    const projectId = projectIdMatch[1];
    const suffix = projectIdMatch[2];

    if (method === "GET" && suffix === "") {
      const project = getProject(projectId);
      if (!project) return notFoundResponse("Project not found");
      return jsonResponse(serialize(project));
    }

    if (method === "PATCH" && suffix === "") {
      const project = getProject(projectId);
      if (!project) return notFoundResponse("Project not found");
      const body = (payload ?? {}) as Record<string, any>;
      project.name = body.name ?? project.name;
      project.description = body.description ?? project.description;
      if (Object.hasOwn(body, "showcaseCopy")) project.showcaseCopy = {
        ...project.showcaseCopy, ...body.showcaseCopy,
        ...(body.showcaseCopy?.stories ? { stories: { ...project.showcaseCopy?.stories, ...body.showcaseCopy.stories } } : {}),
      };
      if (Object.hasOwn(body, "featuredImageUrl")) project.featuredImageUrl = body.featuredImageUrl;
      if (Object.hasOwn(body, "startingImageUrl")) project.startingImageUrl = body.startingImageUrl;
      const nextPublic = body.isPublic ?? project.isPublic;
      if (typeof body.isDefault === "boolean" && body.isDefault) {
        mutableState.projects.forEach((p) => {
          if (p.addressId === project.addressId) {
            p.isDefault = false;
          }
        });
        project.isDefault = true;
      }
      project.isPublic = nextPublic;
      project.updatedAt = new Date();

      const publicIndex = mutableState.publicProjects.findIndex((item) => item.id === project.id);
      if (project.isPublic) {
        const payloadProject = {
          id: project.id,
          name: project.name,
          description: project.description,
          featuredImageUrl: project.featuredImageUrl,
          estimatedBudget: null, actualBudget: null, showcaseCopy: null,
    startingImageUrl: project.startingImageUrl,
          ownerId: project.ownerId,
          ownerFirstName: mutableState.user.firstName,
          ownerLastName: mutableState.user.lastName,
          publishedAt:
            mutableState.publicProjects[publicIndex]?.publishedAt ?? new Date().toISOString(),
        };
        if (publicIndex === -1) {
          mutableState.publicProjects.push(payloadProject);
        } else {
          mutableState.publicProjects[publicIndex] = payloadProject;
        }
      } else if (publicIndex !== -1) {
        mutableState.publicProjects.splice(publicIndex, 1);
      }
      return jsonResponse(serialize(project));
    }

    if (method === "DELETE" && suffix === "") {
      const index = mutableState.projects.findIndex((project) => project.id === projectId);
      if (index === -1) return notFoundResponse("Project not found");
      mutableState.projects.splice(index, 1);
      return noContentResponse();
    }

    if (method === "POST" && suffix === "/set-default") {
      const project = getProject(projectId);
      if (!project) return notFoundResponse("Project not found");
      mutableState.projects.forEach((p) => {
        if (p.addressId === project.addressId) {
          p.isDefault = p.id === projectId;
        }
      });
      return noContentResponse();
    }

    if (method === "GET" && suffix === "/phases") {
      const phases = mutableState.phases.filter((phase) => phase.projectId === projectId);
      return jsonResponse(serialize(phases));
    }

    if (method === "GET" && suffix === "/budget-summary") {
      const phases = mutableState.phases.filter((phase) => phase.projectId === projectId);
      const tasks = mutableState.tasks.filter((task) => task.projectId === projectId);
      const vendors = mutableState.vendors.filter((vendor) => vendor.projectId === projectId);
      const relevantTaskIds = new Set(tasks.map((task) => task.id));

      const taskCostsByTaskId = new Map<string, TaskCost[]>();
      for (const cost of mutableState.taskCosts) {
        if (!relevantTaskIds.has(cost.taskId)) continue;
        const bucket = taskCostsByTaskId.get(cost.taskId) ?? [];
        bucket.push(cost);
        taskCostsByTaskId.set(cost.taskId, bucket);
      }

      const toAmount = (value: unknown): number => {
        if (value == null) return 0;
        if (typeof value === "number") return value;
        const parsed = Number(value);
        return Number.isFinite(parsed) ? parsed : 0;
      };

      const toIsoString = (value: unknown): string | null => {
        if (!value) return null;
        const date = new Date(value as string);
        return Number.isNaN(date.getTime()) ? null : date.toISOString();
      };

      const buildSparkline = (entries: Array<{ amount: number; occurredOn: string | null }>) => {
        const sorted = [...entries].sort((a, b) => {
          const left = a.occurredOn ?? "";
          const right = b.occurredOn ?? "";
          if (left === right) return 0;
          return left < right ? -1 : 1;
        });
        let running = 0;
        return sorted.map((entry) => {
          running += entry.amount;
          return { date: entry.occurredOn, total: running };
        });
      };

      const allCategories = new Set<string>();

      const phaseSummaries = phases.map((phase) => {
        const phaseCostItems = mutableState.costItems.filter((item) => item.phaseId === phase.id);
        const phaseTasks = tasks.filter((task) => task.phaseId === phase.id);
        const ledger: Array<{
          id: string;
          type: "costItem" | "taskCost";
          label: string;
          category: string;
          description: string | null;
          amount: number;
          estimated: number | null;
          occurredOn: string | null;
          taskId?: string | null;
          taskName?: string | null;
          vendorId?: string | null;
          vendorName?: string | null;
        }> = [];

        let costItemEstimatedTotal = 0;
        let costItemActualTotal = 0;

        for (const item of phaseCostItems) {
          const estimated = toAmount(item.estimatedCost);
          const actual = toAmount(item.actualCost);
          costItemEstimatedTotal += estimated;
          costItemActualTotal += actual;
          allCategories.add(item.category);
          ledger.push({
            id: item.id,
            type: "costItem",
            label: item.category,
            category: item.category,
            description: item.description ?? null,
            amount: actual,
            estimated,
            occurredOn: toIsoString(item.updatedAt ?? item.createdAt ?? null),
          });
        }

        let taskActualTotal = 0;

        for (const task of phaseTasks) {
          const costs = taskCostsByTaskId.get(task.id) ?? [];
          for (const cost of costs) {
            const amount = toAmount(cost.amount);
            taskActualTotal += amount;
            const vendor = cost.vendorId
              ? vendors.find((vendor) => vendor.id === cost.vendorId)
              : undefined;
            ledger.push({
              id: cost.id,
              type: "taskCost",
              label: task.name ?? "Task Cost",
              category: task.name ?? "Task Cost",
              description: cost.description ?? null,
              amount,
              estimated: null,
              occurredOn: toIsoString(cost.paidDate ?? cost.createdAt ?? null),
              taskId: task.id,
              taskName: task.name ?? null,
              vendorId: cost.vendorId ?? null,
              vendorName: vendor?.businessName ?? vendor?.contactName ?? null,
            });
          }
        }

        const phaseEstimate = toAmount((phase as any)?.estimatedCost ?? 0);
        const estimatedTotal = phaseEstimate + costItemEstimatedTotal;
        const actualTotal = costItemActualTotal + taskActualTotal;
        const variance = actualTotal - estimatedTotal;
        const isCompleted = phaseTasks.length > 0 && phaseTasks.every((task) => task.status === "completed");

        const sparkline = buildSparkline(
          ledger.map((entry) => ({ amount: entry.amount, occurredOn: entry.occurredOn })),
        );

        return {
          id: phase.id,
          name: phase.name ?? "Phase",
          progress: typeof (phase as any)?.progress === "number" ? (phase as any)?.progress : null,
          order: typeof (phase as any)?.order === "number" ? (phase as any)?.order : null,
          isCompleted,
          totals: {
            actual: actualTotal,
            estimated: estimatedTotal,
            variance,
            costItemActual: costItemActualTotal,
            taskActual: taskActualTotal,
            phaseEstimate,
          },
          categories: Array.from(new Set(phaseCostItems.map((item) => item.category))),
          ledger,
          sparkline,
        };
      });

      phaseSummaries.sort((a, b) => {
        const left = a.order ?? 0;
        const right = b.order ?? 0;
        if (left === right) return a.name.localeCompare(b.name);
        return left - right;
      });

      return jsonResponse({
        projectId,
        generatedAt: new Date().toISOString(),
        vendors: vendors.map((vendor) => ({
          id: vendor.id,
          name: vendor.businessName ?? vendor.contactName ?? vendor.email ?? "Vendor",
        })),
        categories: Array.from(allCategories),
        phases: phaseSummaries,
      });
    }

    if (method === "GET" && suffix === "/categories") {
      return jsonResponse([]);
    }

    if (method === "GET" && suffix === "/decisions") {
      return jsonResponse([]);
    }

    if (method === "GET" && suffix === "/budget-health") {
      return jsonResponse({
        projectId, generatedAt: new Date().toISOString(),
        totals: { estimated: 0, actual: 0, variance: 0, variancePercent: null }, contingency: null,
        committed: { actual: 0, spentLines: 0 }, uncommitted: { estimated: 0, openLines: 0 },
        biggestOverages: [], drift: null, toOrder: { count: 0, totalsByCurrency: {} },
      });
    }

    if (method === "GET" && suffix === "/purchases") {
      return jsonResponse([]);
    }

    if (method === "GET" && suffix === "/ideas") {
      const ideas = mutableState.ideas.filter((idea) => idea.projectId === projectId);
      const enriched = ideas.map((idea) => ({
        ...idea,
        ...scoreFields(idea.id),
      }));
      return jsonResponse(serialize(enriched));
    }

    if (method === "GET" && suffix === "/verified-ideas") {
      const ideas = mutableState.ideas.filter(
        (idea) => idea.projectId === projectId && idea.verified,
      );
      return jsonResponse(serialize(ideas));
    }

    if (method === "GET" && suffix === "/tasks") {
      const tasks = mutableState.tasks.filter((task) => task.projectId === projectId);
      return jsonResponse(serialize(tasks));
    }

    if (method === "GET" && suffix === "/vendors") {
      const vendors = mutableState.vendors.filter((vendor) => vendor.projectId === projectId);
      return jsonResponse(serialize(vendors));
    }

    if (method === "GET" && suffix === "/floorplan-rooms") {
      const project = getProject(projectId);
      if (!project) return notFoundResponse("Project not found");
      return jsonResponse(serialize(buildFloorplanSummary(project)));
    }

    if (method === "GET" && suffix === "/visibility-settings") {
      const settings = mutableState.visibilitySettings.find(
        (setting) => setting.projectId === projectId,
      );
      if (!settings) return notFoundResponse("Visibility settings not found");
      return jsonResponse(serialize(settings));
    }

    if (method === "PUT" && suffix === "/visibility-settings") {
      const body = (payload ?? {}) as Record<string, any>;
      const settings = ensureVisibilitySettings(projectId);
      Object.assign(settings, body, { updatedAt: new Date().toISOString() });
      return jsonResponse(serialize(settings));
    }

    if (method === "GET" && suffix === "/phase-visibility-overrides") {
      const overrides = mutableState.phaseOverrides.filter((override) => {
        const phase = mutableState.phases.find((p) => p.id === override.phaseId);
        return phase?.projectId === projectId;
      });
      return jsonResponse(serialize(overrides));
    }

    if (method === "GET" && suffix === "/idea-visibility-overrides") {
      const overrides = mutableState.ideaOverrides.filter((override) => {
        const idea = mutableState.ideas.find((i) => i.id === override.ideaId);
        return idea?.projectId === projectId;
      });
      return jsonResponse(serialize(overrides));
    }

    if (method === "GET" && suffix === "/task-visibility-overrides") {
      const overrides = mutableState.taskOverrides.filter((override) => {
        const task = mutableState.tasks.find((t) => t.id === override.taskId);
        return task?.projectId === projectId;
      });
      return jsonResponse(serialize(overrides));
    }

    if (method === "GET" && suffix === "/published-versions") {
      const versions = mutableState.publishedVersions.filter(
        (version) => version.projectId === projectId,
      );
      return jsonResponse(serialize(versions));
    }

    if (method === "GET" && suffix === "/published-versions/latest") {
      const versions = mutableState.publishedVersions
        .filter((version) => version.projectId === projectId)
        .sort((a, b) => b.versionNumber - a.versionNumber);
      const latest = versions[0];
      if (!latest) return notFoundResponse("No published versions yet");
      return jsonResponse(serialize(latest));
    }

    if (method === "GET" && suffix === "/changes-summary") {
      const phases = mutableState.phases
        .filter((phase) => phase.projectId === projectId && phase.isPublic)
        .map((phase) => ({
          type: "phase" as const,
          action: "added" as const,
          id: phase.id,
          name: phase.name,
          item: phase,
        }));
      const ideas = mutableState.ideas
        .filter((idea) => idea.projectId === projectId && idea.isPublic)
        .map((idea) => ({
          type: "idea" as const,
          action: "added" as const,
          id: idea.id,
          name: idea.title,
          item: idea,
        }));
      return jsonResponse({
        isFirstPublish: true,
        changes: serialize([...phases, ...ideas]),
        totalChanges: phases.length + ideas.length,
      });
    }

    if (method === "GET" && suffix === "/draft-snapshots") {
      const drafts = mutableState.draftSnapshots.filter(
        (draft) => draft.projectId === projectId,
      );
      return jsonResponse(serialize(drafts));
    }

    if (method === "POST" && suffix === "/publish") {
      const body = (payload ?? {}) as Record<string, any>;
      const existingVersions = mutableState.publishedVersions.filter(
        (version) => version.projectId === projectId,
      );
      const nextVersionNumber =
        existingVersions.reduce((max, version) => Math.max(max, version.versionNumber), 0) + 1;
      existingVersions.forEach((version) => {
        version.isLatestPublished = false;
      });
      const visibilitySettings = ensureVisibilitySettings(projectId);
      const version: PublishedVersion = {
        id: generateId("pub"),
        projectId,
        versionNumber: nextVersionNumber,
        isSnapshot: false,
        isLatestPublished: true,
        label: body.label ?? body.description ?? `Version ${nextVersionNumber}`,
        phases: mutableState.phases.filter((phase) => phase.projectId === projectId),
        tasks: mutableState.tasks.filter((task) => task.projectId === projectId),
        ideas: mutableState.ideas.filter((idea) => idea.projectId === projectId),
        visibilitySettings,
        phaseOverrides: mutableState.phaseOverrides.filter((override) => {
          const phase = mutableState.phases.find((item) => item.id === override.phaseId);
          return phase?.projectId === projectId;
        }),
        taskOverrides: [],
        ideaOverrides: mutableState.ideaOverrides.filter((override) => {
          const idea = mutableState.ideas.find((item) => item.id === override.ideaId);
          return idea?.projectId === projectId;
        }),
        taskPhotos: mutableState.taskPhotos.filter((photo) =>
          mutableState.tasks.some((task) => task.id === photo.taskId && task.projectId === projectId),
        ),
        featuredItems: [],
        publishedBy: mutableState.user.id,
        description: body.description ?? null,
        createdAt: new Date().toISOString(),
      } as unknown as PublishedVersion;
      mutableState.publishedVersions.push(version);
      return jsonResponse(serialize(version));
    }

    if (method === "POST" && suffix === "/snapshot") {
      const body = (payload ?? {}) as Record<string, any>;
      const visibilitySettings = ensureVisibilitySettings(projectId);
      const snapshot: DraftSnapshot = {
        id: generateId("draft"),
        projectId,
        name: body.name ?? `Snapshot ${new Date().toLocaleString()}`,
        description: body.description ?? null,
        savedBy: mutableState.user.id,
        snapshot: {
          phases: mutableState.phases.filter((phase) => phase.projectId === projectId),
          ideas: mutableState.ideas.filter((idea) => idea.projectId === projectId),
          visibilitySettings,
        },
        createdAt: new Date().toISOString(),
      } as unknown as DraftSnapshot;
      mutableState.draftSnapshots.push(snapshot);
      return jsonResponse(serialize(snapshot));
    }

    const rollbackMatch = suffix.match(/^\/rollback\/(.+)$/);
    if (method === "POST" && rollbackMatch) {
      const versionId = rollbackMatch[1];
      mutableState.publishedVersions
        .filter((version) => version.projectId === projectId)
        .forEach((version) => {
          version.isLatestPublished = version.id === versionId;
        });
      return jsonResponse({ success: true });
    }

    if (method === "GET" && suffix === "/members") {
      const members = mutableState.projectMembers.filter(
        (member) => member.projectId === projectId,
      );
      return jsonResponse(serialize(members));
    }

    if (method === "GET" && suffix === "/invitations") {
      const invitations = mutableState.invitations.filter(
        (invitation) => invitation.projectId === projectId,
      );
      return jsonResponse(serialize(invitations));
    }

    if (method === "POST" && suffix === "/invitations") {
      const body = (payload ?? {}) as Record<string, any>;
      const invitation: ProjectInvitation = {
        id: generateId("invite"),
        projectId,
        email: body.email ?? "guest@example.com",
        role: body.role ?? "viewer",
        status: "pending",
        token: generateId("token"),
        invitedBy: mutableState.user.id,
        expiresAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as unknown as ProjectInvitation;
      mutableState.invitations.push(invitation);
      return jsonResponse(serialize(invitation));
    }

    const invitationSegment = suffix.match(/^\/invitations\/([^/]+)(.*)$/);
    if (invitationSegment) {
      const invitationId = invitationSegment[1];
      const invitationSuffix = invitationSegment[2];
      const invitation = mutableState.invitations.find((item) => item.id === invitationId);
      if (!invitation) {
        return notFoundResponse("Invitation not found");
      }

      if (method === "DELETE" && invitationSuffix === "") {
        const index = mutableState.invitations.findIndex((item) => item.id === invitationId);
        if (index !== -1) {
          mutableState.invitations.splice(index, 1);
        }
        return noContentResponse();
      }

      if (method === "POST" && invitationSuffix === "/resend") {
        invitation.updatedAt = new Date().toISOString() as unknown as Date;
        return jsonResponse({ success: true });
      }
    }

    const memberSegment = suffix.match(/^\/members\/([^/]+)(.*)$/);
    if (memberSegment) {
      const memberUserId = memberSegment[1];
      const memberSuffix = memberSegment[2];
      const member = mutableState.projectMembers.find(
        (item) => item.projectId === projectId && item.userId === memberUserId,
      );
      if (!member) {
        return notFoundResponse("Member not found");
      }

      if (method === "PATCH" && memberSuffix === "/role") {
        const body = (payload ?? {}) as { role?: ProjectMemberWithUser["role"] };
        if (body.role) {
          member.role = body.role;
        }
        member.updatedAt = new Date().toISOString() as unknown as Date;
        return jsonResponse(serialize(member));
      }

      if (method === "DELETE" && memberSuffix === "") {
        const index = mutableState.projectMembers.findIndex(
          (item) => item.projectId === projectId && item.userId === memberUserId,
        );
        if (index !== -1) {
          mutableState.projectMembers.splice(index, 1);
        }
        return noContentResponse();
      }
    }
  }

  const showcaseMatch = pathname.match(/^\/api\/showcase\/([^/]+)(.*)$/);
  if (showcaseMatch) {
    const projectId = showcaseMatch[1];
    const suffix = showcaseMatch[2] ?? "";
    const project = getProject(projectId);

    if (!project || !project.isPublic) {
      return notFoundResponse("Project not found");
    }

    if (method === "GET") {
      const resourcePath = suffix.replace(/^\/+/, "");

      if (!resourcePath) {
        return jsonResponse(serialize(project));
      }

      const [resource] = resourcePath.split("/");

      if (resource === "phases") {
        const phases = mutableState.phases.filter(
          (phase) => phase.projectId === projectId && phase.isPublic,
        );
        return jsonResponse(serialize(phases));
      }

      if (resource === "ideas") {
        const ideas = mutableState.ideas
          .filter((idea) => idea.projectId === projectId && idea.isPublic)
          .map((idea) => ({
            ...idea,
            ...scoreFields(idea.id, true),
          }));
        return jsonResponse(serialize(ideas));
      }

      if (resource === "tasks") {
        const tasks = mutableState.tasks.filter(
          (task) => task.projectId === projectId && task.isPublic,
        );
        return jsonResponse(serialize(tasks));
      }

      if (resource === "cost-items") {
        const publicPhaseIds = new Set(
          mutableState.phases
            .filter((phase) => phase.projectId === projectId && phase.isPublic)
            .map((phase) => phase.id),
        );
        const costItems = mutableState.costItems.filter((item) => publicPhaseIds.has(item.phaseId));
        return jsonResponse(serialize(costItems));
      }

      if (resource === "vendors") {
        const settings = mutableState.visibilitySettings.find((item) => item.projectId === projectId);
        if (!settings?.showVendorsPublic) return jsonResponse([]);
        const vendors = mutableState.vendors.filter((vendor) => vendor.projectId === projectId);
        return jsonResponse(serialize(vendors));
      }

      if (resource === "task-costs") {
        const publicTaskIds = new Set(
          mutableState.tasks.filter((task) => task.projectId === projectId && task.isPublic).map((task) => task.id),
        );
        const vendorsById = new Map(mutableState.vendors.map((vendor) => [vendor.id, vendor]));
        const costs = mutableState.taskCosts
          .filter((cost) => publicTaskIds.has(cost.taskId))
          .map((cost) => {
            const vendor = cost.vendorId ? vendorsById.get(cost.vendorId) : undefined;
            if (vendor?.showPricePublic) {
              return { id: cost.id, taskId: cost.taskId, description: cost.description, amount: cost.amount, paidDate: cost.paidDate, vendorId: vendor.id, vendorName: vendor.businessName ?? vendor.contactName ?? "Vendor" };
            }
            return { id: cost.id, taskId: cost.taskId, description: cost.description, amount: cost.amount, paidDate: cost.paidDate, vendorId: null, vendorName: cost.vendorId ? "Vendor" : null };
          });
        return jsonResponse(serialize(costs));
      }

      if (resource === "floorplan-rooms") {
        return jsonResponse(serialize(buildFloorplanSummary(project)));
      }

      if (resource === "visibility-settings") {
        const settings = mutableState.visibilitySettings.find((item) => item.projectId === projectId);
        return jsonResponse(serialize(settings ?? { showFooterPublic: true }));
      }
    }
  }

  if (method === "POST" && pathname === "/api/floorplan-rooms") {
    const body = (payload ?? {}) as Record<string, any>;
    const room: FloorplanRoom = {
      id: generateId("room"),
      addressId: body.addressId,
      projectId: body.projectId ?? null,
      name: body.name ?? "New Room",
      x: body.x ?? "50",
      y: body.y ?? "50",
      polygon: body.polygon ?? null,
      color: body.color ?? "#3b82f6",
      phaseId: body.phaseId ?? null,
      createdAt: new Date(),
    };
    mutableState.floorplanRooms.push(room);
    return jsonResponse(serialize(room));
  }

  const floorplanRoomMatch = pathname.match(/^\/api\/floorplan-rooms\/([^/]+)$/);
  if (floorplanRoomMatch) {
    const roomId = floorplanRoomMatch[1];
    const room = mutableState.floorplanRooms.find((item) => item.id === roomId);
    if (!room) return notFoundResponse("Floorplan room not found");

    if (method === "PATCH") {
      const body = (payload ?? {}) as Record<string, any>;
      Object.assign(room, body);
      return jsonResponse(serialize(room));
    }

    if (method === "DELETE") {
      const index = mutableState.floorplanRooms.findIndex((item) => item.id === roomId);
      if (index !== -1) mutableState.floorplanRooms.splice(index, 1);
      return noContentResponse();
    }
  }

  if (method === "POST" && pathname === "/api/phases") {
    const body = (payload ?? {}) as Record<string, any>;
    const phaseId = generateId("phase");
    const phase: Phase = {
      id: phaseId,
      projectId: body.projectId,
      name: body.name ?? "New Phase",
      description: body.description ?? null,
      status: body.status ?? "pending",
      progress: body.progress ?? 0,
      estimatedCost: body.estimatedCost ?? "0",
      order:
        body.order ??
        mutableState.phases.filter((existing) => existing.projectId === body.projectId).length + 1,
      startDate: body.startDate ?? null,
      endDate: body.endDate ?? null,
      isPublic: Boolean(body.isPublic ?? false),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    } as unknown as Phase;
    mutableState.phases.push(phase);
    return jsonResponse(serialize(phase));
  }

  const phaseMatch = pathname.match(/^\/api\/phases\/([^/]+)(.*)$/);
  if (phaseMatch) {
    const phaseId = phaseMatch[1];
    const suffix = phaseMatch[2];
    const phase = mutableState.phases.find((item) => item.id === phaseId) ?? null;

    if (method === "PATCH" && suffix === "") {
      if (!phase) return notFoundResponse("Phase not found");
      const body = (payload ?? {}) as Record<string, any>;
      Object.assign(phase, body, { updatedAt: new Date().toISOString() });
      return jsonResponse(serialize(phase));
    }

    if (method === "PATCH" && suffix === "/visibility") {
      if (!phase) return notFoundResponse("Phase not found");
      const body = (payload ?? {}) as { isPublic?: boolean };
      if (typeof body.isPublic === "boolean") {
        phase.isPublic = body.isPublic;
      }
      phase.updatedAt = new Date().toISOString() as unknown as Date;
      return jsonResponse(serialize(phase));
    }

    if (method === "DELETE" && suffix === "") {
      const index = mutableState.phases.findIndex((item) => item.id === phaseId);
      if (index !== -1) {
        mutableState.phases.splice(index, 1);
        mutableState.costItems = mutableState.costItems.filter((item) => item.phaseId !== phaseId);
        mutableState.tasks = mutableState.tasks.filter((task) => task.phaseId !== phaseId);
      }
      return noContentResponse();
    }

    if (method === "POST" && suffix === "/ideas/bulk-visibility") {
      const body = (payload ?? {}) as Record<string, any>;
      const isPublic = Boolean(body.isPublic);
      mutableState.tasks
        .filter((task) => task.phaseId === phaseId)
        .forEach((task) => {
          mutableState.ideas
            .filter((idea) => idea.taskId === task.id)
            .forEach((idea) => {
              idea.isPublic = isPublic;
            });
        });
      return jsonResponse({ success: true });
    }

    if (method === "GET" && suffix === "/tasks") {
      const tasks = mutableState.tasks.filter((task) => task.phaseId === phaseId);
      return jsonResponse(serialize(tasks));
    }
    if (method === "GET" && suffix === "/ideas") {
      const ideas = mutableState.ideas.filter((idea) => idea.taskId && idea.projectId);
      const filtered = ideas.filter((idea) => {
        const task = mutableState.tasks.find((t) => t.id === idea.taskId);
        return task?.phaseId === phaseId;
      });
      return jsonResponse(serialize(filtered));
    }
    if (method === "GET" && suffix === "/cost-items") {
      const items = mutableState.costItems.filter((item) => item.phaseId === phaseId);
      return jsonResponse(serialize(items));
    }
    if (method === "GET" && suffix === "/visibility-override") {
      const override = mutableState.phaseOverrides.find((o) => o.phaseId === phaseId) ?? null;
      return jsonResponse(serialize(override));
    }
  }

  if (method === "POST" && pathname === "/api/tasks") {
    const body = (payload ?? {}) as Record<string, any>;
    const taskId = generateId("task");
    const task: Task = {
      id: taskId,
      projectId: body.projectId,
      phaseId: body.phaseId,
      name: body.name ?? "New Task",
      description: body.description ?? null,
      status: body.status ?? "pending",
      progress: body.progress ?? 0,
      featuredPhotoUrl: body.featuredPhotoUrl ?? null,
      isDiy: Boolean(body.isDiy ?? false),
      diySavings: body.diySavings ?? "0",
      startDate: body.startDate ?? null,
      endDate: body.endDate ?? null,
      isPublic: Boolean(body.isPublic ?? false),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    } as unknown as Task;
    mutableState.tasks.push(task);
    return jsonResponse(serialize(task));
  }

  const taskMatch = pathname.match(/^\/api\/tasks\/([^/]+)/);
  if (taskMatch) {
    const taskId = taskMatch[1];
    const task = mutableState.tasks.find((t) => t.id === taskId);
    if (!task) {
      return notFoundResponse("Task not found");
    }

    if (method === "GET" && pathname === `/api/tasks/${taskId}`) {
      return jsonResponse(serialize(task));
    }

    if (method === "PATCH" && pathname === `/api/tasks/${taskId}`) {
      const body = (payload ?? {}) as Record<string, any>;
      Object.assign(task, body, { updatedAt: new Date().toISOString() });
      return jsonResponse(serialize(task));
    }

    if (method === "PATCH" && pathname === `/api/tasks/${taskId}/visibility`) {
      task.isPublic = Boolean((payload as any)?.isPublic);
      return jsonResponse(serialize(task));
    }

    if (pathname.endsWith("/visibility-override")) {
      const existing = mutableState.taskOverrides.find((override) => override.taskId === taskId) ?? null;
      if (method === "GET") return jsonResponse(serialize(existing));
      if (method === "PUT") {
        const body = (payload ?? {}) as Record<string, any>;
        if (existing) Object.assign(existing, body);
        else mutableState.taskOverrides.push({ id: generateId("task-override"), taskId, showPrice: null, showProgress: null, showDates: null, ...body } as any);
        return jsonResponse(serialize(mutableState.taskOverrides.find((override) => override.taskId === taskId)));
      }
      if (method === "DELETE") {
        mutableState.taskOverrides = mutableState.taskOverrides.filter((override) => override.taskId !== taskId);
        return noContentResponse();
      }
    }

    if (method === "GET" && pathname.endsWith("/rooms")) {
      const rooms = mutableState.taskRooms
        .filter((assignment) => assignment.taskId === taskId)
        .map((assignment) => {
          const room = mutableState.floorplanRooms.find((r) => r.id === assignment.roomId);
          return room;
        })
        .filter(Boolean);
      return jsonResponse(serialize(rooms));
    }

    if (method === "GET" && pathname.endsWith("/photos")) {
      const photos = mutableState.taskPhotos.filter((photo) => photo.taskId === taskId);
      return jsonResponse(serialize(photos));
    }

    if (method === "GET" && pathname.endsWith("/costs")) {
      const costs = mutableState.taskCosts.filter((cost) => cost.taskId === taskId);
      return jsonResponse(serialize(costs));
    }

    if (method === "POST" && pathname === `/api/tasks/${taskId}/costs`) {
      const body = (payload ?? {}) as Record<string, any>;
      const cost: TaskCost = {
        id: generateId("taskcost"),
        taskId,
        amount: String(body.amount ?? "0"),
        description: body.description ?? null,
        vendorId: body.vendorId || null,
        paidDate: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      mutableState.taskCosts.push(cost);
      return jsonResponse(serialize(cost));
    }

    if (method === "GET" && pathname.endsWith("/ideas")) {
      const ideas = mutableState.ideas.filter((idea) => idea.taskId === taskId);
      const enriched = ideas.map((idea) => ({
        ...idea,
        ...scoreFields(idea.id),
        // An idea is on a task because a decision chose it; the task screen detaches by promotion.
        promotionId: `promotion-${idea.id}`,
        decisionId: `decision-${idea.id}`,
      }));
      return jsonResponse(serialize(enriched));
    }
  }

  const ideaMatch = pathname.match(/^\/api\/ideas\/([^/]+)(.*)$/);
  if (ideaMatch) {
    const ideaId = ideaMatch[1];
    const suffix = ideaMatch[2];
    const idea = mutableState.ideas.find((item) => item.id === ideaId) ?? null;

    if (method === "PATCH" && suffix === "") {
      if (!idea) return notFoundResponse("Idea not found");
      const body = (payload ?? {}) as Record<string, any>;
      Object.assign(idea, body, { updatedAt: new Date().toISOString() });
      return jsonResponse(serialize(idea));
    }

    if (method === "PATCH" && suffix === "/visibility") {
      if (!idea) return notFoundResponse("Idea not found");
      const body = (payload ?? {}) as { isPublic?: boolean };
      if (typeof body.isPublic === "boolean") {
        idea.isPublic = body.isPublic;
      }
      idea.updatedAt = new Date().toISOString() as unknown as Date;
      return jsonResponse(serialize(idea));
    }

    if (method === "DELETE" && suffix === "") {
      const index = mutableState.ideas.findIndex((item) => item.id === ideaId);
      if (index !== -1) {
        mutableState.ideas.splice(index, 1);
        mutableState.ideaScores = mutableState.ideaScores.filter((entry) => entry.ideaId !== ideaId);
      }
      return noContentResponse();
    }

    if (method === "GET" && suffix === "/visibility-override") {
      const override = mutableState.ideaOverrides.find((o) => o.ideaId === ideaId) ?? null;
      return jsonResponse(serialize(override));
    }
  }

  if (method === "GET" && pathname === "/api/public-addresses") {
    const groups = new Map<string, { id: string; name: string | null; street: string | null; city: string | null; state: string | null; zipCode: string | null; country: string | null; projects: Array<{ id: string; name: string; description: string | null; imageUrl: string | null; highlights: Array<{ key: string; label: string; value: string }> }> }>();
    for (const project of mutableState.publicProjects) {
      const source = mutableState.projects.find(item => item.id === project.id);
      const address = mutableState.addresses.find(item => item.id === source?.addressId);
      if (!source?.addressId || !source.isPublic || !address?.isPublic) continue;
      const group = groups.get(source.addressId) ?? {
        id: source.addressId,
        name: address.showNamePublic === false ? null : address.name,
        street: address.showStreetPublic ? address.street : null,
        city: address.showCityPublic === false ? null : address.city,
        state: address.showStatePublic === false ? null : address.state,
        zipCode: address.showZipCodePublic ? address.zipCode : null,
        country: address.showCountryPublic ? address.country : null,
        projects: [],
      };
      const imageUrl = project.featuredImageUrl ?? null;
      const phaseCount = mutableState.phases.filter(item => item.projectId === project.id && item.isPublic).length;
      const taskCount = mutableState.tasks.filter(item => item.projectId === project.id && item.isPublic).length;
      const ideaCount = mutableState.ideas.filter(item => item.projectId === project.id && item.isPublic).length;
      const highlights = [
        phaseCount ? { key: "phases", label: phaseCount === 1 ? "Phase" : "Phases", value: String(phaseCount) } : null,
        taskCount ? { key: "tasks", label: taskCount === 1 ? "Task" : "Tasks", value: String(taskCount) } : null,
        ideaCount ? { key: "ideas", label: ideaCount === 1 ? "Idea" : "Ideas", value: String(ideaCount) } : null,
      ].filter((item): item is NonNullable<typeof item> => item !== null);
      group.projects.push({ id: project.id, name: project.name, description: project.description, imageUrl, highlights });
      groups.set(source.addressId, group);
    }
    return jsonResponse(serialize([...groups.values()]));
  }

  if (method === "GET" && pathname === "/api/public-projects") {
    return jsonResponse(serialize(mutableState.publicProjects));
  }

  const scoreMatch = pathname.match(/^\/api\/ideas\/([^/]+)\/score$/);
  if (scoreMatch && method === "PUT") {
    const ideaId = scoreMatch[1];
    const score = Number((payload as { score?: number } | undefined)?.score);
    if (!Number.isInteger(score) || score < 1 || score > 10) {
      return jsonResponse({ message: "Score must be a whole number from 1 to 10" }, { status: 400 });
    }
    let entry = mutableState.ideaScores.find((item) => item.ideaId === ideaId);
    if (!entry) {
      entry = { ideaId, scores: {} };
      mutableState.ideaScores.push(entry);
    }
    entry.scores[mutableState.user.id] = score;
    return jsonResponse({ ideaId, score });
  }

  if (scoreMatch && method === "DELETE") {
    const entry = mutableState.ideaScores.find((item) => item.ideaId === scoreMatch[1]);
    if (entry) delete entry.scores[mutableState.user.id];
    return jsonResponse({ success: true });
  }

  if (method === "POST" && pathname === "/api/vendors") {
    const body = (payload ?? {}) as Record<string, any>;
    const vendorId = generateId("vendor");
    const vendor: Vendor = {
      id: vendorId,
      userId: body.userId ?? mutableState.user.id,
      projectId: body.projectId,
      businessName: body.businessName ?? "New Vendor",
      contactName: body.contactName ?? null,
      email: body.email ?? null,
      phone: body.phone ?? null,
      website: body.website ?? null,
      logoUrl: body.logoUrl ?? getSampleAssetUrl("vendorClearSiteLogo"),
      description: body.description ?? null,
      showPricePublic: body.showPricePublic ?? false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    } as unknown as Vendor;
    mutableState.vendors.push(vendor);
    return jsonResponse(serialize(vendor));
  }

  const vendorCostsMatch = pathname.match(/^\/api\/vendors\/([^/]+)\/costs$/);
  if (vendorCostsMatch && method === "GET") {
    const vendorId = vendorCostsMatch[1];
    const vendor = mutableState.vendors.find((item) => item.id === vendorId);
    if (!vendor) return notFoundResponse("Vendor not found");
    const tasksById = new Map(mutableState.tasks.map((task) => [task.id, task]));
    const phasesById = new Map(mutableState.phases.map((phase) => [phase.id, phase]));
    const phaseTotals = new Map<string, { phaseId: string; phaseName: string; total: number }>();
    let total = 0;
    for (const cost of mutableState.taskCosts.filter((item) => item.vendorId === vendorId)) {
      const amount = Number(cost.amount) || 0;
      total += amount;
      const task = tasksById.get(cost.taskId);
      const phase = task ? phasesById.get(task.phaseId) : undefined;
      const phaseId = phase?.id ?? "unknown";
      const phaseName = phase?.name ?? "Other";
      const existing = phaseTotals.get(phaseId);
      if (existing) existing.total += amount;
      else phaseTotals.set(phaseId, { phaseId, phaseName, total: amount });
    }
    return jsonResponse({ total, phases: Array.from(phaseTotals.values()) });
  }

  if (method === "GET" && pathname === "/api/email-templates") {
    const overridesByKey = new Map(mutableState.emailTemplateOverrides.map((item) => [item.templateKey, item]));
    const templates = Object.keys(EMAIL_TEMPLATE_DEFAULTS).map((key) => {
      const override = overridesByKey.get(key);
      const defaults = EMAIL_TEMPLATE_DEFAULTS[key];
      return {
        key,
        label: EMAIL_TEMPLATE_LABELS[key],
        isCustomized: Boolean(override),
        subject: override?.subject ?? defaults.subject,
        heading: override?.heading ?? defaults.heading,
        bodyText: override?.bodyText ?? defaults.bodyText,
        ctaLabel: override?.ctaLabel ?? defaults.ctaLabel,
        updatedAt: override?.updatedAt ?? null,
      };
    });
    return jsonResponse({ templates });
  }

  const emailTemplateMatch = pathname.match(/^\/api\/email-templates\/([^/]+)$/);
  if (emailTemplateMatch) {
    const key = emailTemplateMatch[1];
    if (method === "PUT") {
      const body = (payload ?? {}) as Partial<EmailTemplateContent>;
      const existing = mutableState.emailTemplateOverrides.find((item) => item.templateKey === key);
      if (existing) {
        Object.assign(existing, body, { updatedAt: new Date() });
        return jsonResponse(serialize(existing));
      }
      const created: EmailTemplateOverride = {
        id: generateId("email-template"),
        templateKey: key,
        subject: body.subject ?? null,
        heading: body.heading ?? null,
        bodyText: body.bodyText ?? null,
        ctaLabel: body.ctaLabel ?? null,
        updatedBy: mutableState.user.id,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      mutableState.emailTemplateOverrides.push(created);
      return jsonResponse(serialize(created));
    }
    if (method === "DELETE") {
      mutableState.emailTemplateOverrides = mutableState.emailTemplateOverrides.filter(
        (item) => item.templateKey !== key,
      );
      return jsonResponse({ success: true, defaults: EMAIL_TEMPLATE_DEFAULTS[key] });
    }
  }

  const emailTemplatePreviewMatch = pathname.match(/^\/api\/email-templates\/([^/]+)\/preview$/);
  if (method === "GET" && emailTemplatePreviewMatch) {
    const key = emailTemplatePreviewMatch[1];
    const defaults = EMAIL_TEMPLATE_DEFAULTS[key] ?? { subject: "", heading: "", bodyText: "", ctaLabel: "" };
    const variant = searchParams.get("variant") === "default" ? "default" : "current";
    const content =
      variant === "default"
        ? defaults
        : {
            subject: searchParams.get("subject") || defaults.subject,
            heading: searchParams.get("heading") || defaults.heading,
            bodyText: searchParams.get("bodyText") || defaults.bodyText,
            ctaLabel: searchParams.get("ctaLabel") || defaults.ctaLabel,
          };
    const html = `<!doctype html><html><body style="font-family:sans-serif;padding:24px;">
      <p style="text-transform:uppercase;font-size:12px;color:#6b7668;">${EMAIL_TEMPLATE_LABELS[key] ?? key}</p>
      <h1 style="margin:0 0 16px;">${content.heading}</h1>
      ${content.bodyText
        .split(/\n{2,}/)
        .map((paragraph) => `<p>${paragraph}</p>`)
        .join("")}
      <p><button style="background:#2f5148;color:#fff;border:none;padding:12px 24px;border-radius:8px;">${content.ctaLabel}</button></p>
    </body></html>`;
    return new Response(html, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } });
  }

  const vendorMatch = pathname.match(/^\/api\/vendors\/([^/]+)$/);
  if (vendorMatch) {
    const vendorId = vendorMatch[1];
    const vendor = mutableState.vendors.find((item) => item.id === vendorId);
    if (!vendor) {
      return notFoundResponse("Vendor not found");
    }

    if (method === "PATCH" && pathname === `/api/vendors/${vendorId}`) {
      const body = (payload ?? {}) as Record<string, any>;
      Object.assign(vendor, body, { updatedAt: new Date().toISOString() });
      return jsonResponse(serialize(vendor));
    }

    if (method === "DELETE" && pathname === `/api/vendors/${vendorId}`) {
      const index = mutableState.vendors.findIndex((item) => item.id === vendorId);
      if (index !== -1) {
        mutableState.vendors.splice(index, 1);
      }
      return noContentResponse();
    }
  }

  if (method === "GET" && pathname === "/api/public/invitations") {
    return jsonResponse([]);
  }

  const invitationMatch = pathname.match(/^\/api\/public\/invitations\/([^/]+)(.*)$/);
  if (invitationMatch) {
    const token = invitationMatch[1];
    const suffix = invitationMatch[2];
    const details = mutableState.invitationDetails.find((detail) => detail.token === token);
    if (method === "GET" && suffix === "") {
      if (details == null) return notFoundResponse("Invitation not found");
      return jsonResponse(serialize(details));
    }
    if (method === "POST" && suffix === "/signup") {
      if (details == null) return notFoundResponse("Invitation not found");
      return jsonResponse({ success: true });
    }
  }

  if (method === "POST" && pathname === "/api/auth/sign-in/email") {
    return jsonResponse({ authenticated: true });
  }

  if (method !== "GET") {
    if (method === "DELETE") {
      return noContentResponse();
    }
    return jsonResponse({ success: true });
  }

  return null;
}
