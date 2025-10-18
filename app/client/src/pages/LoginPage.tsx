import { useState, useMemo } from "react";
import { useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Loader2, LogIn, UserPlus } from "lucide-react";

type AuthMode = "sign-in" | "sign-up";

interface AuthPayload {
  email: string;
  password: string;
  name?: string;
  rememberMe?: boolean;
}

export default function LoginPage(): JSX.Element {
  const [mode, setMode] = useState<AuthMode>("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [location] = useLocation();

  const { redirectTo, projectId } = useMemo(() => {
    const [, search = ""] = location.split("?");
    const params = new URLSearchParams(search);
    return {
      redirectTo: params.get("redirect") ?? "/dashboard",
      projectId: params.get("projectId") ?? undefined,
    };
  }, [location]);

  const mutation = useMutation({
    mutationFn: async (payload: AuthPayload) => {
      const endpoint =
        mode === "sign-in"
          ? "/api/auth/sign-in/email"
          : "/api/auth/sign-up/email";
      const res = await apiRequest("POST", endpoint, payload);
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
        mode === "sign-in" && projectId
          ? `/public-preview?${params.toString()}`
          : redirectTo;
      window.location.href = redirectUrl;
    },
  });

  const toggleMode = () => {
    setMode((prev) => (prev === "sign-in" ? "sign-up" : "sign-in"));
    mutation.reset();
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const payload: AuthPayload = {
      email,
      password,
      rememberMe: true,
    };

    if (mode === "sign-up") {
      payload.name = name || email.split("@")[0];
    }

    mutation.mutate(payload);
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/40 px-4">
      <Card className="w-full max-w-md shadow-lg border">
        <CardHeader className="space-y-2">
          <CardTitle className="text-2xl font-semibold text-center">
            {mode === "sign-in" ? "Welcome Back" : "Create an Account"}
          </CardTitle>
          <CardDescription className="text-center">
            {mode === "sign-in"
              ? "Sign in with your email and password to continue."
              : "Fill in your details to create a new workspace account."}
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form className="space-y-4" onSubmit={handleSubmit}>
            {mode === "sign-up" && (
              <div className="space-y-2">
                <Label htmlFor="name">Name</Label>
                <Input
                  id="name"
                  autoComplete="name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Jane Doe"
                  required
                  disabled={mutation.isPending}
                />
              </div>
            )}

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
                autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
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
              ) : mode === "sign-in" ? (
                <LogIn className="h-4 w-4" />
              ) : (
                <UserPlus className="h-4 w-4" />
              )}
              {mode === "sign-in" ? "Sign In" : "Sign Up"}
            </Button>
          </form>
        </CardContent>

        <CardFooter className="flex flex-col gap-4 text-sm text-muted-foreground">
          {mode === "sign-in" ? (
            <p className="text-center">
              Need an account?{" "}
              <button
                type="button"
                className="font-semibold text-primary hover:underline"
                onClick={toggleMode}
              >
                Create one now.
              </button>
            </p>
          ) : (
            <p className="text-center">
              Already have an account?{" "}
              <button
                type="button"
                className="font-semibold text-primary hover:underline"
                onClick={toggleMode}
              >
                Sign in instead.
              </button>
            </p>
          )}
          <p className="text-center text-xs text-muted-foreground/80">
            By continuing, you agree to our terms of service and privacy policy.
          </p>
        </CardFooter>
      </Card>
    </div>
  );
}
