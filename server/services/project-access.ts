import { storage } from "../storage";
import { resolveAddressRole, resolveProjectRole } from "../rbac";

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
