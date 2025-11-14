import type { Project, Address, ProjectMember, AddressMembership } from "@shared/drizzle-schema";

export const PREDEFINED_ROLES = ["owner", "manager", "collaborator", "viewer"] as const;

export type PredefinedRole = (typeof PREDEFINED_ROLES)[number];

export type Permission =
  | "address.members.view"
  | "address.members.manage"
  | "address.members.invite"
  | "project.members.view"
  | "project.members.manage"
  | "project.members.invite";

const ROLE_PERMISSIONS: Record<PredefinedRole, ReadonlySet<Permission>> = {
  owner: new Set([
    "address.members.view",
    "address.members.manage",
    "address.members.invite",
    "project.members.view",
    "project.members.manage",
    "project.members.invite",
  ]),
  manager: new Set([
    "address.members.view",
    "address.members.manage",
    "address.members.invite",
    "project.members.view",
    "project.members.manage",
    "project.members.invite",
  ]),
  collaborator: new Set(["address.members.view", "project.members.view"]),
  viewer: new Set(["address.members.view", "project.members.view"]),
};

export function getRolePermissions(role: PredefinedRole): ReadonlySet<Permission> {
  return ROLE_PERMISSIONS[role];
}

export function roleHasPermission(role: PredefinedRole, permission: Permission): boolean {
  return getRolePermissions(role).has(permission);
}

export function isPredefinedRole(role: unknown): role is PredefinedRole {
  return typeof role === "string" && (PREDEFINED_ROLES as readonly string[]).includes(role);
}

export function assertPredefinedRole(role: unknown): asserts role is PredefinedRole {
  if (!isPredefinedRole(role)) {
    throw new Error(`Unsupported role: ${role}`);
  }
}

export function buildAddressScope(addressId: string): string {
  return `address:${addressId}`;
}

export function buildProjectScope(projectId: string): string {
  return `project:${projectId}`;
}

export type ScopeDescriptor =
  | { kind: "address"; addressId: string }
  | { kind: "project"; projectId: string };

export function parseScope(scope: string): ScopeDescriptor | null {
  const normalized = scope.trim();
  if (!normalized.length) {
    return null;
  }

  if (normalized.startsWith("address:")) {
    const addressId = normalized.slice("address:".length);
    return addressId ? { kind: "address", addressId } : null;
  }

  if (normalized.startsWith("project:")) {
    const projectId = normalized.slice("project:".length);
    return projectId ? { kind: "project", projectId } : null;
  }

  return null;
}

export function resolveAddressRole(
  address: Address | undefined,
  membership: AddressMembership | undefined,
  userId: string,
): PredefinedRole | null {
  if (address?.userId === userId) {
    return "owner";
  }
  if (membership) {
    return membership.role as PredefinedRole;
  }
  return null;
}

export function resolveProjectRole(
  project: Project | undefined,
  membership: ProjectMember | undefined,
  userId: string,
): PredefinedRole | null {
  if (project?.ownerId === userId) {
    return "owner";
  }
  if (membership) {
    return membership.role as PredefinedRole;
  }
  return null;
}

export function canManageOwnerAssignments(role: PredefinedRole): boolean {
  return role === "owner";
}
