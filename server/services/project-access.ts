import { storage } from "../storage";
import { resolveAddressRole, resolveProjectRole, type PredefinedRole } from "../rbac";

export async function canAccessProject(
  projectId: string,
  userId: string,
  write = false,
  options: { allowWhenArchived?: boolean } = {},
) {
  const project = await storage.getProject(projectId);
  if (!project) return false;
  // An archived project can still be viewed (the data isn't gone), but never
  // written to — this is the central choke point for every route that reads
  // its write permission from here (the /api/projects/:projectId/* app-wide
  // middleware, plus the direct call sites in tasks/ideas/vendors/floorplan
  // routes), so archiving denies interaction everywhere those funnel through
  // without needing a separate isArchived check at each one. The one
  // deliberate exception is unarchiving itself (allowWhenArchived): without
  // it, an archived project could never be unarchived, since that action is
  // itself a "write" against an already-archived project.
  if (write && project.isArchived && !options.allowWhenArchived) return false;
  const [member, address, addressMember] = await Promise.all([
    storage.getProjectMember(projectId, userId), storage.getAddress(project.addressId),
    storage.getAddressMembership(project.addressId, userId),
  ]);
  const roles = [resolveProjectRole(project, member, userId), resolveAddressRole(address, addressMember, userId)];
  return roles.some(role => role && (!write || ["owner", "manager", "collaborator"].includes(role)));
}

const ROLE_RANK: Record<string, number> = { viewer: 1, collaborator: 2, manager: 3, owner: 4 };

/** The highest role the user holds on a project, from the project itself or its address. */
export async function projectRoleFor(projectId: string, userId: string): Promise<PredefinedRole | null> {
  const project = await storage.getProject(projectId);
  if (!project) return null;
  const [member, address, addressMember] = await Promise.all([
    storage.getProjectMember(projectId, userId), storage.getAddress(project.addressId),
    storage.getAddressMembership(project.addressId, userId),
  ]);
  const roles = [resolveProjectRole(project, member, userId), resolveAddressRole(address, addressMember, userId)]
    .filter((role): role is PredefinedRole => Boolean(role));
  return roles.sort((a, b) => (ROLE_RANK[b] ?? 0) - (ROLE_RANK[a] ?? 0))[0] ?? null;
}

/** For actions that end, hide or restore a whole project: not something a collaborator may do. */
export async function hasProjectRole(projectId: string, userId: string, minimum: "manager" | "owner") {
  const role = await projectRoleFor(projectId, userId);
  return role !== null && (ROLE_RANK[role] ?? 0) >= ROLE_RANK[minimum];
}

/** Read access to an address: a role on it, or access to any project at it. */
export async function canAccessAddress(addressId: string, userId: string) {
  const [address, membership] = await Promise.all([storage.getAddress(addressId), storage.getAddressMembership(addressId, userId)]);
  if (resolveAddressRole(address, membership, userId)) return true;
  const projects = await storage.getProjectsByAddressId(addressId);
  return (await Promise.all(projects.map((project) => canAccessProject(project.id, userId)))).some(Boolean);
}
