import { useMemo, useState } from "react";
import { useLocation } from "wouter";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Loader2, ShieldCheck } from "lucide-react";
import { PageChecklist } from "@/components/PageChecklist";
import { PAGE_CHECKLISTS } from "@/pageChecklistData";

interface InvitationDetailsResponse {
  email: string;
  role: string;
  projectId: string;
  projectName: string;
  expiresAt: string;
  invitedBy: string | null;
}

interface InvitationSignupPayload {
  name: string;
  password: string;
  rememberMe?: boolean;
}

export default function AcceptInvitationPage(): JSX.Element {
  const [location] = useLocation();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const checklist = PAGE_CHECKLISTS.AcceptInvitationPage;

  const token = useMemo(() => {
    const [, search = ""] = location.split("?");
    const querySource = search || window.location.search.replace(/^\?/, "");
    const params = new URLSearchParams(querySource);
    return params.get("token") ?? "";
  }, [location]);

  const invitationQuery = useQuery<InvitationDetailsResponse>({
    queryKey: ["/api/public/invitations", token],
    retry: false,
    enabled: token.length > 0,
    queryFn: async () => {
      const res = await apiRequest("GET", `/api/public/invitations/${token}`);
      return res.json();
    },
  });

  const signupMutation = useMutation({
    mutationFn: async (payload: InvitationSignupPayload) => {
      const res = await apiRequest(
        "POST",
        `/api/public/invitations/${token}/signup`,
        payload,
      );
      return res.json();
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["/api/session/status"] }),
        queryClient.invalidateQueries({ queryKey: ["/api/auth/user"] }),
      ]);
      window.location.href = "/dashboard";
    },
  });

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    signupMutation.mutate({
      name: name.trim(),
      password,
      rememberMe: true,
    });
  };

  if (!token) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted/40 px-3 py-10 sm:px-4">
        <div className="w-full max-w-lg space-y-6">
          <PageChecklist
            intent={checklist.intent}
            items={checklist.todos}
            todoTitle={checklist.title}
            className={checklist.className}
          />
          <Card className="w-full shadow-lg border">
            <CardHeader>
              <CardTitle className="text-2xl font-semibold text-center">
                Invitation Required
              </CardTitle>
              <CardDescription className="text-center">
                Your invitation link is missing a token. Please use the full link from your email.
              </CardDescription>
            </CardHeader>
          </Card>
        </div>
      </div>
    );
  }

  const invitation = invitationQuery.data;
  const showForm = !invitationQuery.isLoading && !invitationQuery.isError && invitation;

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/40 px-3 py-10 sm:px-4">
      <div className="w-full max-w-lg space-y-6">
        <PageChecklist
          intent={checklist.intent}
          items={checklist.todos}
          todoTitle={checklist.title}
          className={checklist.className}
        />
        <Card className="w-full shadow-lg border">
          <CardHeader className="space-y-2">
            <div className="flex items-center justify-center">
              <ShieldCheck className="h-10 w-10 text-primary" />
            </div>
            <CardTitle className="text-2xl font-semibold text-center">
              Accept Project Invitation
            </CardTitle>
            <CardDescription className="text-center">
              Create your RenoVote account to join the project workspace.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {invitationQuery.isLoading && (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            )}

            {invitationQuery.isError && (
              <Alert variant="destructive">
                <AlertDescription>
                  {(invitationQuery.error as Error)?.message ??
                    "We could not verify this invitation. Please ask the project owner to resend it."}
                </AlertDescription>
              </Alert>
            )}

            {showForm && (
              <div className="space-y-4">
                <div className="rounded-md border bg-muted/40 p-4 space-y-2">
                  <div className="text-sm text-muted-foreground">
                    You&apos;re joining <span className="font-medium text-foreground">{invitation.projectName}</span> as a{" "}
                    <span className="font-medium text-foreground">{invitation.role}</span>.
                  </div>
                  <div className="text-sm text-muted-foreground">
                    Invitation for <span className="font-medium text-foreground">{invitation.email}</span>
                    {invitation.invitedBy ? (
                      <> from <span className="font-medium text-foreground">{invitation.invitedBy}</span>.</>
                    ) : "."}
                  </div>
                </div>

                <form className="space-y-4" onSubmit={handleSubmit}>
                  <div className="space-y-2">
                    <Label>Email</Label>
                    <Input value={invitation.email} disabled />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="name">Full name</Label>
                    <Input
                      id="name"
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      placeholder="Jane Doe"
                      required
                      disabled={signupMutation.isPending}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="password">Create password</Label>
                    <Input
                      id="password"
                      type="password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder="••••••••"
                      required
                      minLength={8}
                      disabled={signupMutation.isPending}
                    />
                  </div>

                  {signupMutation.isError && (
                    <Alert variant="destructive">
                      <AlertDescription>
                        {(signupMutation.error as Error)?.message ??
                          "We couldn't complete your signup. Please try again."}
                      </AlertDescription>
                    </Alert>
                  )}

                  <Button
                    type="submit"
                    className="w-full gap-2"
                    disabled={signupMutation.isPending}
                  >
                    {signupMutation.isPending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      "Join project"
                    )}
                  </Button>
                </form>
              </div>
            )}
          </CardContent>

          <CardFooter className="flex flex-col gap-2 text-sm text-muted-foreground">
            <p className="text-center">
              Already have an account?{" "}
              <Button
                variant="ghost"
                className="p-0 h-auto text-primary hover:text-primary/80"
                onClick={() => (window.location.href = "/login")}
              >
                Sign in instead.
              </Button>
            </p>
          </CardFooter>
        </Card>
      </div>
    </div>
  );
}
