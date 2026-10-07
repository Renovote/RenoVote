import { useState, useMemo, useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Loader2, LogIn, ArrowRight } from "lucide-react";
import { PageChecklist } from "@/components/PageChecklist";
import { PAGE_CHECKLISTS } from "@/pageChecklistData";

interface AuthPayload {
  email: string;
  password: string;
  rememberMe?: boolean;
}

export default function LoginPage({ embedded = false }: { embedded?: boolean }): JSX.Element {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [location] = useLocation();
  const checklist = PAGE_CHECKLISTS.LoginPage;
  const { features, isLoading: authLoading } = useAuth();

  const { redirectTo, projectId, skipSilentSso } = useMemo(() => {
    const [, search = ""] = location.split("?");
    const params = new URLSearchParams(search);
    return {
      redirectTo: params.get("redirect") ?? "/dashboard",
      projectId: params.get("projectId") ?? undefined,
      // Set only on the way back from a silent attempt that didn't find a
      // session (see errorCallbackURL below) - without this, landing back
      // here would immediately fire the same attempt again: authorize,
      // login_required, back here, authorize, login_required, forever.
      skipSilentSso: params.get("sso") === "skip",
    };
  }, [location]);

  const mutation = useMutation({
    mutationFn: async (payload: AuthPayload) => {
      const res = await apiRequest("POST", "/api/auth/sign-in/email", payload);
      return res.json();
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["/api/session/status"] });
      await queryClient.invalidateQueries({ queryKey: ["/api/auth/user"] });
      await queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
      await queryClient.invalidateQueries({ queryKey: ["/api/addresses"] });

      const params = new URLSearchParams();
      if (projectId) {
        params.set("projectId", projectId);
      }
      const redirectUrl =
        projectId ? `/public-preview?${params.toString()}` : redirectTo;
      window.location.href = redirectUrl;
    },
  });

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const payload: AuthPayload = {
      email,
      password,
      rememberMe: true,
    };

    mutation.mutate(payload);
  };

  // The account this workspace was provisioned for signs in through
  // openstarterkit.dev, not the invitation-only email/password form below -
  // there is no invite for the owner to have received. Better Auth's own
  // genericOAuth client (server/auth.ts) does the actual PKCE dance; this
  // just starts it and hands the browser the authorize URL it returns.
  // features.oauth (from /api/session/status, backed by runtimeConfig.
  // oauthConfigured) hides the button entirely on a selfhost instance or one
  // not fully wired up - clicking it there would have nowhere to go.
  //
  // Better Auth registers the provider as a social provider, so this is its
  // standard social sign-in (POST /api/auth/sign-in/social), not a plugin route.
  //
  // `silent` adds `prompt=none` (RFC-standard OIDC, confirmed supported by
  // @better-auth/oauth-provider's authorize endpoint), passed per request as
  // `additionalParams`, and an
  // `errorCallbackURL` back to this same page: with a live
  // openstarterkit.dev session already open, the whole round trip completes
  // with no visible interruption and the owner lands signed in without
  // touching anything; with no session, the provider redirects straight to
  // `login_required` at that errorCallbackURL instead of its own generic
  // error page, which lands back here looking exactly like a normal page
  // load - not an error a visitor should ever see, since most people
  // reaching this page are invited collaborators who were never going to use
  // this path at all. The visible button below runs the exact same call
  // without `prompt=none`, for anyone the silent attempt didn't sign in.
  const runOAuthSignIn = async (silent: boolean) => {
    const res = await apiRequest("POST", "/api/auth/sign-in/social", {
      provider: "openstarterkit",
      callbackURL: redirectTo,
      ...(silent
        ? { errorCallbackURL: "/login?sso=skip", additionalParams: { prompt: "none" } }
        : {}),
    });
    return (await res.json()) as { url?: string };
  };

  const oauthMutation = useMutation({
    mutationFn: () => runOAuthSignIn(false),
    onSuccess: (data) => {
      if (data.url) window.location.href = data.url;
    },
  });

  // "deciding" covers the gap before useAuth's real features have loaded
  // (its own fallback defaults oauth to false, so firing on that value would
  // sometimes skip a silent attempt it should have made). "checking" is the
  // in-flight window this page will normally just navigate away from
  // entirely; it only ever reaches "done" on the branches that were never
  // going to redirect - oauth unavailable, a just-failed attempt routed back
  // here, or (defensively) the sign-in call itself throwing.
  const [silentSso, setSilentSso] = useState<"deciding" | "checking" | "done">("deciding");
  useEffect(() => {
    if (authLoading) return;
    if (!features.oauth || skipSilentSso) {
      setSilentSso("done");
      return;
    }
    if (silentSso !== "deciding") return;
    setSilentSso("checking");
    runOAuthSignIn(true)
      .then((data) => {
        if (data.url) window.location.href = data.url;
        else setSilentSso("done");
      })
      .catch(() => setSilentSso("done"));
  }, [authLoading, features.oauth, skipSilentSso, silentSso]);

  // "deciding"/"checking" mean either the real answer isn't in yet or a
  // redirect is already on its way - the plain login form (and its
  // eventual "no session, here's the button" state) would just flash for a
  // moment first otherwise, which is exactly the visible interruption this
  // was meant to avoid for the common case (a session already exists).
  if (silentSso !== "done") {
    return (
      <div className={`${embedded ? "flex items-center justify-center px-3 py-6" : "min-h-screen flex items-center justify-center bg-muted/40 px-3 py-10 sm:px-4"}`}>
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Checking your account" />
      </div>
    );
  }

  return (
    <div className={`${embedded ? "flex items-center justify-center px-3 py-6" : "min-h-screen flex items-center justify-center bg-muted/40 px-3 py-10 sm:px-4"}`}>
      <div className="w-full max-w-md space-y-6">
        {!embedded && <PageChecklist
          intent={checklist.intent}
          items={checklist.todos}
          todoTitle={checklist.title}
          className={checklist.className}
        />}
        <Card className="w-full shadow-lg border">
          <CardHeader className="space-y-2">
            <CardTitle className="text-2xl font-semibold text-center">
              Welcome Back
            </CardTitle>
            <CardDescription className="text-center">
              {features.oauth
                ? "Continue with your account, or sign in with the email address that received your project invitation."
                : "Sign in with the email address that received your project invitation."}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {features.oauth && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  className="w-full gap-2"
                  onClick={() => oauthMutation.mutate()}
                  disabled={oauthMutation.isPending}
                >
                  {oauthMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ArrowRight className="h-4 w-4" />
                  )}
                  Continue with your account
                </Button>

                {oauthMutation.isError && (
                  <Alert variant="destructive">
                    <AlertDescription>
                      {(oauthMutation.error as Error)?.message ??
                        "Something went wrong. Please try again."}
                    </AlertDescription>
                  </Alert>
                )}

                <div className="relative">
                  <div className="absolute inset-0 flex items-center">
                    <span className="w-full border-t" />
                  </div>
                  <div className="relative flex justify-center text-xs uppercase">
                    <span className="bg-card px-2 text-muted-foreground">Or continue with an invitation</span>
                  </div>
                </div>
              </>
            )}

            <form className="space-y-4" onSubmit={handleSubmit}>
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                  required
                  disabled={mutation.isPending}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="password">Password</Label>
                <Input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="••••••••"
                  required
                  disabled={mutation.isPending}
                  minLength={8}
                />
              </div>

              {mutation.isError && (
                <Alert variant="destructive">
                  <AlertDescription>
                    {(mutation.error as Error)?.message ??
                      "Something went wrong. Please try again."}
                  </AlertDescription>
                </Alert>
              )}

              <Button
                type="submit"
                className="w-full gap-2"
                disabled={mutation.isPending}
              >
                {mutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <LogIn className="h-4 w-4" />
                )}
                Sign In
              </Button>
            </form>
          </CardContent>

          <CardFooter className="flex flex-col gap-4 text-sm text-muted-foreground">
            <p className="text-center">
              Need access? Ask a project owner to send you an invitation email.
            </p>
            <p className="text-center text-xs text-muted-foreground/80">
              By continuing, you agree to our terms of service and privacy policy.
            </p>
          </CardFooter>
        </Card>
      </div>
    </div>
  );
}
