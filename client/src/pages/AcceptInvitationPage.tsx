import { useEffect, useMemo, useState } from "react";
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
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Loader2, ShieldCheck, TimerReset } from "lucide-react";
import { PageChecklist } from "@/components/PageChecklist";
import { PAGE_CHECKLISTS } from "@/pageChecklistData";
import { cn } from "@/lib/utils";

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
  const [confirmPassword, setConfirmPassword] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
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

  const resendMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/public/invitations/${token}/resend`);
      return res.json();
    },
    onSuccess: () => {
      invitationQuery.refetch();
    },
  });

  const expiresAt = invitationQuery.data?.expiresAt
    ? new Date(invitationQuery.data.expiresAt)
    : null;
  const [countdown, setCountdown] = useState<string>("");

  useEffect(() => {
    if (!expiresAt) {
      setCountdown("");
      return;
    }

    const updateCountdown = () => {
      const delta = expiresAt.getTime() - Date.now();
      if (delta <= 0) {
        setCountdown("Expired");
        return;
      }

      const seconds = Math.floor(delta / 1000);
      const days = Math.floor(seconds / 86400);
      const hours = Math.floor((seconds % 86400) / 3600);
      const minutes = Math.floor((seconds % 3600) / 60);
      const remainingSeconds = seconds % 60;

      const parts: string[] = [];
      if (days) parts.push(`${days}d`);
      if (hours || days) parts.push(`${hours}h`);
      if (minutes || hours || days) parts.push(`${minutes}m`);
      parts.push(`${remainingSeconds}s`);
      setCountdown(parts.join(" "));
    };

    updateCountdown();
    const interval = window.setInterval(updateCountdown, 1000);
    return () => window.clearInterval(interval);
  }, [expiresAt?.getTime?.()]);

  const invitationExpired = Boolean(expiresAt && expiresAt.getTime() < Date.now());

  const passwordStrength = useMemo(() => {
    let score = 0;
    if (password.length >= 8) score += 1;
    if (/[A-Z]/.test(password)) score += 1;
    if (/[0-9]/.test(password)) score += 1;
    if (/[^A-Za-z0-9]/.test(password)) score += 1;

    const labels = ["Very Weak", "Weak", "Fair", "Strong", "Excellent"];
    const label = labels[score] ?? labels[0];
    const value = (score / 4) * 100;
    const tone: "destructive" | "warning" | "default" | "success" =
      score <= 1 ? "destructive" : score === 2 ? "warning" : score === 3 ? "default" : "success";

    return { score, label, value, tone };
  }, [password]);

  const progressSteps = useMemo(() => {
    const invitationLoaded = Boolean(invitationQuery.data);
    const passwordReady = password.length >= 8 && password === confirmPassword;
    const formReady = invitationLoaded && passwordReady && name.trim().length > 1;

    return [
      {
        id: "verify",
        label: "Verify invitation",
        status: invitationQuery.isError
          ? "error"
          : invitationQuery.isLoading
          ? "loading"
          : invitationLoaded
          ? "complete"
          : "pending",
      },
      {
        id: "account",
        label: "Create account",
        status: invitationLoaded ? (formReady ? "active" : "pending") : "disabled",
      },
    ];
  }, [confirmPassword, invitationQuery.data, invitationQuery.isError, invitationQuery.isLoading, name, password]);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    if (invitationExpired) {
      setFormError("This invitation has expired. Request a fresh link.");
      return;
    }

    if (password !== confirmPassword) {
      setFormError("Passwords do not match yet.");
      return;
    }

    if (passwordStrength.score < 2) {
      setFormError("Choose a stronger password to protect your workspace.");
      return;
    }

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
        {showForm && invitation ? (
          <Card className="border-primary/30 shadow-lg bg-background/95 backdrop-blur">
            <CardHeader className="pb-3">
              <CardTitle className="text-lg font-semibold">Project overview</CardTitle>
              <CardDescription>Confirm the details of the workspace you&apos;re about to join.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center gap-3">
                <Avatar className="h-12 w-12 border border-primary/20 shadow-sm">
                  <AvatarFallback className="bg-primary/10 text-primary font-semibold">
                    {invitation.projectName
                      .split(" ")
                      .map((part) => part[0])
                      .join("")
                      .slice(0, 2)
                      .toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <div>
                  <p className="text-sm text-muted-foreground">Joining project</p>
                  <p className="text-base font-semibold text-foreground">{invitation.projectName}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                <div className="rounded-md border border-dashed border-border/60 p-3">
                  <p className="text-muted-foreground">Role</p>
                  <p className="font-medium text-foreground">{invitation.role}</p>
                </div>
                <div className="rounded-md border border-dashed border-border/60 p-3">
                  <p className="text-muted-foreground">Invited by</p>
                  <p className="font-medium text-foreground">{invitation.invitedBy ?? "RenoVote"}</p>
                </div>
              </div>

              <div className="rounded-md border border-primary/20 bg-primary/5 px-4 py-3 flex items-center gap-2">
                <TimerReset className="h-5 w-5 text-primary" />
                <div className="flex-1">
                  <p className="text-xs uppercase tracking-wide text-muted-foreground">Invitation expires in</p>
                  <p className={cn("font-semibold leading-none", invitationExpired ? "text-destructive" : "text-primary")}
                    data-testid="invitation-countdown"
                  >
                    {countdown || "Calculating…"}
                  </p>
                </div>
                <Badge variant={invitationExpired ? "destructive" : "secondary"} className="animate-pulse">
                  {invitationExpired ? "Expired" : "Active"}
                </Badge>
              </div>
            </CardContent>
          </Card>
        ) : null}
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
            <div className="rounded-lg border bg-muted/30 p-4 space-y-3">
              <p className="text-sm font-medium text-foreground">Onboarding progress</p>
              <div className="space-y-2">
                {progressSteps.map((step) => (
                  <div key={step.id} className="flex items-center gap-3">
                    <div
                      className={cn(
                        "h-2 w-2 rounded-full",
                        step.status === "complete"
                          ? "bg-emerald-500"
                          : step.status === "active"
                          ? "bg-primary"
                          : step.status === "error"
                          ? "bg-destructive"
                          : step.status === "loading"
                          ? "bg-muted-foreground animate-pulse"
                          : step.status === "disabled"
                          ? "bg-border/70"
                          : "bg-border",
                      )}
                    />
                    <span className="text-sm text-muted-foreground flex-1">{step.label}</span>
                    {step.status === "complete" ? <Badge variant="outline">Done</Badge> : null}
                  </div>
                ))}
              </div>
            </div>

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
                      disabled={signupMutation.isPending || invitationExpired}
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
                      disabled={signupMutation.isPending || invitationExpired}
                    />
                    <div className="space-y-1">
                      <Progress value={passwordStrength.value} className="h-2" />
                      <p
                        className={cn(
                          "text-xs font-medium",
                          passwordStrength.tone === "destructive"
                            ? "text-destructive"
                            : passwordStrength.tone === "warning"
                            ? "text-amber-600"
                            : passwordStrength.tone === "success"
                            ? "text-emerald-600"
                            : "text-muted-foreground",
                        )}
                      >
                        Password strength: {passwordStrength.label}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="confirmPassword">Confirm password</Label>
                    <Input
                      id="confirmPassword"
                      type="password"
                      value={confirmPassword}
                      onChange={(event) => setConfirmPassword(event.target.value)}
                      placeholder="Repeat your password"
                      required
                      minLength={8}
                      disabled={signupMutation.isPending || invitationExpired}
                    />
                    {confirmPassword.length > 0 && confirmPassword !== password ? (
                      <p className="text-xs text-destructive">Passwords do not match yet.</p>
                    ) : null}
                  </div>

                  <Separator />
                  {formError ? <p className="text-sm text-destructive">{formError}</p> : null}

                  {signupMutation.isError ? (
                    <Alert variant="destructive">
                      <AlertDescription>
                        {(signupMutation.error as Error)?.message ??
                          "We couldn't complete your signup. Please try again."}
                      </AlertDescription>
                    </Alert>
                  ) : null}

                  <Button
                    type="submit"
                    className="w-full gap-2"
                    disabled={signupMutation.isPending || invitationExpired}
                  >
                    {signupMutation.isPending ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" /> Joining…
                      </>
                    ) : (
                      "Join project"
                    )}
                  </Button>

                  {invitationExpired ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full"
                      onClick={() => resendMutation.mutate()}
                      disabled={resendMutation.isPending}
                      data-testid="button-resend-invitation"
                    >
                      {resendMutation.isPending ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Resending…
                        </>
                      ) : (
                        "Request a new invitation"
                      )}
                    </Button>
                  ) : null}
                  {resendMutation.isError ? (
                    <p className="text-xs text-destructive">Unable to resend invitation. Please try again shortly.</p>
                  ) : null}
                  {resendMutation.isSuccess ? (
                    <p className="text-xs text-emerald-600">A fresh invitation link is on its way to your inbox.</p>
                  ) : null}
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
