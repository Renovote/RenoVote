import { useQuery, useMutation } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Users, Mail, Shield, Eye, FileEdit, Trash2, RefreshCw, X, UserPlus } from "lucide-react";
import type { Project, ProjectMemberWithUser, ProjectInvitation, User } from "@contracts/models";
import { CreateProjectDialog } from "@/components/CreateProjectDialog";
import { PageChecklist } from "@/components/PageChecklist";
import { PAGE_CHECKLISTS } from "@/pageChecklistData";

export default function UserManagementPage() {
  const { toast } = useToast();
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"viewer" | "collaborator" | "manager" | "owner">("viewer");
  const [isInviteDialogOpen, setIsInviteDialogOpen] = useState(false);
  const checklist = PAGE_CHECKLISTS.UserManagementPage;

  // Fetch current user
  const { data: currentUser } = useQuery<User>({
    queryKey: ["/api/auth/user"],
  });

  // Fetch projects
  const { data: projects = [] } = useQuery<Project[]>({
    queryKey: ["/api/projects"],
  });

  // Use first project as default
  useEffect(() => {
    if (projects.length > 0 && !selectedProjectId) {
      setSelectedProjectId(projects[0].id);
    }
  }, [projects, selectedProjectId]);

  const selectedProject = projects.find(p => p.id === selectedProjectId);
  const isOwner = selectedProject?.ownerId === currentUser?.id;

  // Fetch members
  const { data: members = [], isLoading: isLoadingMembers } = useQuery<ProjectMemberWithUser[]>({
    queryKey: ["/api/projects", selectedProjectId, "members"],
    enabled: !!selectedProjectId,
  });
  const displayMembers = members ?? [];

  // Fetch invitations
  const { data: invitations = [], isLoading: isLoadingInvitations } = useQuery<ProjectInvitation[]>({
    queryKey: ["/api/projects", selectedProjectId, "invitations"],
    enabled: !!selectedProjectId,
  });

  // Invite member mutation
  const inviteMutation = useMutation({
    mutationFn: async (data: { email: string; role: string }) => {
      return apiRequest("POST", `/api/projects/${selectedProjectId}/invitations`, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", selectedProjectId, "invitations"] });
      toast({ title: "Invitation sent", description: "The user will receive an invitation to join the project" });
      setInviteEmail("");
      setInviteRole("viewer");
      setIsInviteDialogOpen(false);
    },
    onError: (error: any) => {
      toast({ title: "Failed to send invitation", description: error.message, variant: "destructive" });
    },
  });

  // Update role mutation
  const updateRoleMutation = useMutation({
    mutationFn: async ({ userId, role }: { userId: string; role: string }) => {
      return apiRequest("PATCH", `/api/projects/${selectedProjectId}/members/${userId}/role`, { role });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", selectedProjectId, "members"] });
      toast({ title: "Role updated", description: "Member role has been updated successfully" });
    },
    onError: (error: any) => {
      toast({ title: "Failed to update role", description: error.message, variant: "destructive" });
    },
  });

  // Remove member mutation
  const removeMemberMutation = useMutation({
    mutationFn: async (userId: string) => {
      return apiRequest("DELETE", `/api/projects/${selectedProjectId}/members/${userId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", selectedProjectId, "members"] });
      toast({ title: "Member removed", description: "Member has been removed from the project" });
    },
    onError: (error: any) => {
      toast({ title: "Failed to remove member", description: error.message, variant: "destructive" });
    },
  });

  // Cancel invitation mutation
  const cancelInvitationMutation = useMutation({
    mutationFn: async (invitationId: string) => {
      return apiRequest("DELETE", `/api/projects/${selectedProjectId}/invitations/${invitationId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", selectedProjectId, "invitations"] });
      toast({ title: "Invitation canceled", description: "The invitation has been canceled" });
    },
    onError: (error: any) => {
      toast({ title: "Failed to cancel invitation", description: error.message, variant: "destructive" });
    },
  });

  // Resend invitation mutation
  const resendInvitationMutation = useMutation({
    mutationFn: async (invitationId: string) => {
      return apiRequest("POST", `/api/projects/${selectedProjectId}/invitations/${invitationId}/resend`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", selectedProjectId, "invitations"] });
      toast({ title: "Invitation resent", description: "The invitation has been resent" });
    },
    onError: (error: any) => {
      toast({ title: "Failed to resend invitation", description: error.message, variant: "destructive" });
    },
  });

  const handleInvite = () => {
    if (!inviteEmail) {
      toast({ title: "Email required", description: "Please enter an email address", variant: "destructive" });
      return;
    }
    inviteMutation.mutate({ email: inviteEmail, role: inviteRole });
  };

  const getRoleBadgeVariant = (role: string) => {
    switch (role) {
      case "owner": return "default";
      case "manager": return "secondary";
      case "collaborator": return "outline";
      default: return "outline";
    }
  };

  const getRoleIcon = (role: string) => {
    switch (role) {
      case "owner": return <Shield className="w-3 h-3" />;
      case "manager": return <FileEdit className="w-3 h-3" />;
      case "collaborator": return <Users className="w-3 h-3" />;
      default: return <Eye className="w-3 h-3" />;
    }
  };

  const getMemberDisplayName = (member: ProjectMemberWithUser): string => {
    const user = member.user;
    if (user) {
      const nameParts = [user.firstName?.trim(), user.lastName?.trim()].filter(Boolean);
      if (nameParts.length) {
        return nameParts.join(" ");
      }
      if (user.name?.trim()) {
        return user.name.trim();
      }
      if (user.email?.trim()) {
        return user.email.trim();
      }
    }
    return member.userId;
  };

  const getMemberSecondaryText = (member: ProjectMemberWithUser, primary: string): string | undefined => {
    const user = member.user;
    const email = user?.email?.trim();
    if (email && email !== primary) {
      return email;
    }
    const displayName = user?.name?.trim();
    if (displayName && displayName !== primary) {
      return displayName;
    }
    if (member.userId !== primary) {
      return member.userId;
    }
    return undefined;
  };

  const getStatusBadgeVariant = (status: string) => {
    switch (status) {
      case "pending": return "secondary";
      case "accepted": return "default";
      case "declined": return "destructive";
      case "expired": return "outline";
      default: return "outline";
    }
  };

  if (!selectedProjectId || !selectedProject) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-6 p-6">
        <PageChecklist
          intent={checklist.intent}
          items={checklist.todos}
          todoTitle={checklist.title}
          className={checklist.className}
        />
        <Card>
          <CardHeader>
            <CardTitle>No Project Found</CardTitle>
            <CardDescription className="mb-4">Create your first renovation project to get started!</CardDescription>
          </CardHeader>
          <CardContent className="flex justify-center">
            <CreateProjectDialog
              trigger={
                <Button data-testid="button-create-first-project">
                  <UserPlus className="h-4 w-4 mr-2" />
                  Create Your First Project
                </Button>
              }
            />
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 p-6" data-testid="page-user-management">
      <PageChecklist
        intent={checklist.intent}
        items={checklist.todos}
        todoTitle={checklist.title}
        className={checklist.className}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">User Management</h1>
          <p className="text-muted-foreground">Manage project members and invitations for {selectedProject.name}</p>
        </div>
        {isOwner && (
          <Dialog open={isInviteDialogOpen} onOpenChange={setIsInviteDialogOpen}>
            <DialogTrigger asChild>
              <Button data-testid="button-invite-user">
                <UserPlus className="w-4 h-4 mr-2" />
                Invite User
              </Button>
            </DialogTrigger>
            <DialogContent data-testid="dialog-invite-user">
              <DialogHeader>
                <DialogTitle>Invite User to Project</DialogTitle>
                <DialogDescription>
                  Send an invitation to a user by their email address
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4 py-4">
                <div className="space-y-2">
                  <Label htmlFor="invite-email">Email Address</Label>
                  <Input
                    id="invite-email"
                    type="email"
                    placeholder="user@example.com"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    data-testid="input-invite-email"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="invite-role">Role</Label>
                  <Select value={inviteRole} onValueChange={(value: any) => setInviteRole(value)}>
                    <SelectTrigger id="invite-role" data-testid="select-invite-role">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="viewer" data-testid="option-role-viewer">Viewer - Can view project</SelectItem>
                      <SelectItem value="collaborator" data-testid="option-role-collaborator">Collaborator - Can edit project</SelectItem>
                      <SelectItem value="manager" data-testid="option-role-manager">Manager - Can manage tasks and costs</SelectItem>
                      <SelectItem value="owner" data-testid="option-role-owner">Owner - Full control</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setIsInviteDialogOpen(false)} data-testid="button-cancel-invite">
                  Cancel
                </Button>
                <Button onClick={handleInvite} disabled={inviteMutation.isPending} data-testid="button-send-invite">
                  {inviteMutation.isPending ? "Sending..." : "Send Invitation"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )}
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {/* Current Members */}
        <Card data-testid="card-members" className="overflow-hidden">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="w-5 h-5" />
              Current Members
            </CardTitle>
            <CardDescription>
              {displayMembers.length} {displayMembers.length === 1 ? "member" : "members"}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {isLoadingMembers ? (
              <div className="text-sm text-muted-foreground">Loading members...</div>
            ) : displayMembers.length === 0 ? (
              <div className="text-sm text-muted-foreground" data-testid="text-no-members">
                No members yet
              </div>
            ) : (
              <div className="space-y-3 max-h-[420px] overflow-auto pr-1">
                {displayMembers.map((member) => {
                  const primaryName = getMemberDisplayName(member);
                  const secondaryText = getMemberSecondaryText(member, primaryName);
                  const titleText = secondaryText ? `${primaryName} • ${secondaryText}` : primaryName;

                  return (
                    <div
                      key={member.id}
                      className="flex flex-col gap-3 rounded-md border bg-background/60 p-3 shadow-sm sm:flex-row sm:items-center sm:justify-between"
                      data-testid={`member-${member.userId}`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Badge
                          variant={getRoleBadgeVariant(member.role)}
                          className="gap-1 shrink-0"
                          data-testid={`badge-role-${member.userId}`}
                        >
                          {getRoleIcon(member.role)}
                          {member.role}
                        </Badge>
                        <div className="min-w-0 flex flex-col">
                          <span
                            className="font-medium truncate text-sm text-foreground/90 max-w-[240px] md:max-w-[280px]"
                            data-testid={`text-member-id-${member.userId}`}
                            title={titleText}
                          >
                            {primaryName}
                          </span>
                          {secondaryText && (
                            <span
                              className="text-xs text-muted-foreground truncate max-w-[240px] md:max-w-[280px]"
                              title={secondaryText}
                              data-testid={`text-member-secondary-${member.userId}`}
                            >
                              {secondaryText}
                            </span>
                          )}
                        </div>
                      </div>
                      {isOwner && member.userId !== currentUser?.id && (
                        <div className="flex w-full items-center gap-2 sm:w-auto">
                          <Select
                            value={member.role}
                            onValueChange={(role) => updateRoleMutation.mutate({ userId: member.userId, role })}
                            disabled={updateRoleMutation.isPending}
                          >
                            <SelectTrigger className="w-full sm:w-32" data-testid={`select-change-role-${member.userId}`}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="max-h-[220px]">
                              <SelectItem value="viewer">Viewer</SelectItem>
                              <SelectItem value="collaborator">Collaborator</SelectItem>
                              <SelectItem value="manager">Manager</SelectItem>
                              <SelectItem value="owner">Owner</SelectItem>
                            </SelectContent>
                          </Select>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                data-testid={`button-remove-member-${member.userId}`}
                              >
                                <Trash2 className="w-4 h-4 text-destructive" />
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>Remove Member</AlertDialogTitle>
                                <AlertDialogDescription>
                                  Are you sure you want to remove this member from the project? They will lose access immediately.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel data-testid={`button-cancel-remove-${member.userId}`}>Cancel</AlertDialogCancel>
                                <AlertDialogAction
                                  onClick={() => removeMemberMutation.mutate(member.userId)}
                                  data-testid={`button-confirm-remove-${member.userId}`}
                                >
                                  Remove
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Pending Invitations */}
        <Card data-testid="card-invitations" className="overflow-hidden">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Mail className="w-5 h-5" />
              Pending Invitations
            </CardTitle>
            <CardDescription>
              {invitations.filter(i => i.status === 'pending').length} pending
            </CardDescription>
          </CardHeader>
          <CardContent>
            {isLoadingInvitations ? (
              <div className="text-sm text-muted-foreground">Loading invitations...</div>
            ) : invitations.length === 0 ? (
              <div className="text-sm text-muted-foreground" data-testid="text-no-invitations">
                No invitations
              </div>
            ) : (
              <div className="space-y-3 max-h-[420px] overflow-auto pr-1">
                {invitations.map((invitation) => (
                    <div
                    key={invitation.id}
                      className="flex flex-col gap-3 rounded-md border bg-background/60 p-3 shadow-sm sm:flex-row sm:items-center sm:justify-between"
                    data-testid={`invitation-${invitation.id}`}
                  >
                    <div className="flex flex-col gap-1 min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="font-medium truncate text-sm text-foreground/90 max-w-[220px] md:max-w-[260px]"
                          data-testid={`text-invitation-email-${invitation.id}`}
                          title={invitation.email}
                        >
                          {invitation.email}
                        </span>
                        <Badge variant={getStatusBadgeVariant(invitation.status)} data-testid={`badge-status-${invitation.id}`}>
                          {invitation.status}
                        </Badge>
                      </div>
                      <div className="flex items-center gap-2 text-sm text-muted-foreground flex-wrap">
                        <Badge variant={getRoleBadgeVariant(invitation.role)} className="gap-1" data-testid={`badge-invitation-role-${invitation.id}`}>
                          {getRoleIcon(invitation.role)}
                          {invitation.role}
                        </Badge>
                        <span>Expires {new Date(invitation.expiresAt).toLocaleDateString()}</span>
                      </div>
                    </div>
                    {isOwner && invitation.status === 'pending' && (
                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => resendInvitationMutation.mutate(invitation.id)}
                          disabled={resendInvitationMutation.isPending}
                          data-testid={`button-resend-invitation-${invitation.id}`}
                        >
                          <RefreshCw className="w-4 h-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => cancelInvitationMutation.mutate(invitation.id)}
                          disabled={cancelInvitationMutation.isPending}
                          data-testid={`button-cancel-invitation-${invitation.id}`}
                        >
                          <X className="w-4 h-4 text-destructive" />
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
