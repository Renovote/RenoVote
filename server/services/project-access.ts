import { storage } from "../storage";
import { resolveAddressRole, resolveProjectRole } from "../rbac";

export async function canAccessProject(projectId: string, userId: string, write = false) {
  const project = await storage.getProject(projectId);
  if (!project) return false;
  const [member, address, addressMember] = await Promise.all([
    storage.getProjectMember(projectId, userId), storage.getAddress(project.addressId),
    storage.getAddressMembership(project.addressId, userId),
  ]);
  const roles = [resolveProjectRole(project, member, userId), resolveAddressRole(address, addressMember, userId)];
  return roles.some(role => role && (!write || ["owner", "manager", "collaborator"].includes(role)));
}
