import { useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import {
  AlertCircle,
  Compass,
  FolderKanban,
  Home,
  LifeBuoy,
  ListTodo,
  LucideIcon,
  MapPinned,
  RefreshCw,
  Send,
} from "lucide-react";
import { motion } from "framer-motion";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@/components/ui/command";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PageChecklist } from "@/components/PageChecklist";
import { PAGE_CHECKLISTS } from "@/pageChecklistData";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";

type QuickLink = {
  label: string;
  description: string;
  path: string;
  icon: LucideIcon;
};

interface HealthPayload {
  status: "ok" | "error";
  timestamp: string;
  message?: string;
  uptimeSeconds?: number;
}

export default function NotFound() {
  const checklist = PAGE_CHECKLISTS.NotFound;
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [commandOpen, setCommandOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [note, setNote] = useState("");
  const [email, setEmail] = useState("");
  const [desiredPath, setDesiredPath] = useState("/dashboard");

  const currentPath = useMemo(() => {
    if (typeof window === "undefined") {
      return "/unknown";
    }
    return window.location.pathname + window.location.search;
  }, []);

  const quickLinks: QuickLink[] = useMemo(
    () => [
      {
        label: "Dashboard",
        description: "High-level overview of your renovation",
        path: "/dashboard",
        icon: Home,
      },
      {
        label: "Projects",
        description: "Browse every project tied to this address",
        path: "/projects",
        icon: FolderKanban,
      },
      {
        label: "Tasks",
        description: "See the punch list that needs attention",
        path: "/tasks",
        icon: ListTodo,
      },
      {
        label: "Ideas",
        description: "Revisit brainstormed concepts and votes",
        path: "/ideas",
        icon: MapPinned,
      },
    ],
    [],
  );

  const healthQuery = useQuery<HealthPayload, Error>({
    queryKey: ["status", "health"],
    queryFn: async () => {
      const response = await fetch("/api/status/health");
      const payload = (await response.json().catch(() => ({}))) as Partial<HealthPayload>;
      if (!response.ok) {
        throw new Error(payload.message ?? "Unable to confirm platform health");
      }
      return {
        status: payload.status ?? "error",
        timestamp: payload.timestamp ?? new Date().toISOString(),
        message: payload.message,
        uptimeSeconds: payload.uptimeSeconds,
      } as HealthPayload;
    },
    retry: false,
    refetchOnWindowFocus: false,
  });

  const reportMutation = useMutation({
    mutationFn: async () => {
      const response = await fetch("/api/navigation-reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          path: currentPath,
          destination: desiredPath,
          note: note.trim() || undefined,
          email: email.trim() || undefined,
        }),
      });

      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload?.message ?? "Failed to submit report");
      }

      return response.json();
    },
    onSuccess: () => {
      toast({
        title: "Thanks for the heads up!",
        description: "Our team will wire this route shortly.",
      });
      setReportOpen(false);
      setNote("");
      setEmail("");
    },
    onError: (error: any) => {
      toast({
        title: "We couldn't capture that",
        description: error?.message ?? "Please try again in a moment.",
        variant: "destructive",
      });
    },
  });

  useEffect(() => {
    const handleKeydown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen(true);
        return;
      }

      if (event.key.toLowerCase() === "d") {
        event.preventDefault();
        setLocation("/dashboard");
      }
    };

    window.addEventListener("keydown", handleKeydown);
    return () => window.removeEventListener("keydown", handleKeydown);
  }, [setLocation]);

  const handleNavigate = (path: string) => {
    setCommandOpen(false);
    setLocation(path);
  };

  const isHealthy = healthQuery.data?.status === "ok";
  const healthStatus = healthQuery.isLoading
    ? "Checking"
    : isHealthy
    ? "Healthy"
    : "Unreachable";
  const healthMessage = isHealthy
    ? "The platform is responding normally, so this is likely just an outdated link."
    : "We can't confirm the platform is healthy right now—hang tight or try again soon.";

  return (
    <div className="min-h-screen w-full flex flex-col items-center bg-gray-50 px-3 py-10 gap-6 sm:px-4">
      <PageChecklist
        intent={checklist.intent}
        items={checklist.todos}
        todoTitle={checklist.title}
        className={checklist.className}
      />
      <div className="w-full max-w-5xl space-y-6">
        <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
          <Card className="overflow-hidden border-0 shadow-xl">
            <CardHeader className="pb-2">
              <div className="flex items-center gap-3">
                <AlertCircle className="h-8 w-8 text-red-500" />
                <div>
                  <CardTitle className="text-3xl">We couldn't find that view</CardTitle>
                  <p className="text-muted-foreground text-sm">
                    {`The requested path "${currentPath}" isn't wired up yet.`}
                  </p>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="relative isolate overflow-hidden rounded-2xl border bg-gradient-to-br from-primary/10 via-background to-background p-6">
                <motion.div
                  aria-hidden
                  className="absolute -top-10 right-0 h-40 w-40 rounded-full bg-primary/10 blur-3xl"
                  animate={{
                    scale: [1, 1.1, 1],
                    opacity: [0.5, 0.7, 0.5],
                    rotate: [0, 6, -6, 0],
                  }}
                  transition={{ duration: 12, repeat: Infinity, ease: "easeInOut" }}
                />
                <motion.div
                  className="relative flex items-center gap-4"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.6 }}
                >
                  <motion.div
                    className="flex h-16 w-16 items-center justify-center rounded-full bg-primary/15 text-primary"
                    animate={{ y: [0, -6, 0] }}
                    transition={{ duration: 3.6, repeat: Infinity, ease: "easeInOut" }}
                  >
                    <Compass className="h-8 w-8" />
                  </motion.div>
                  <div>
                    <p className="text-base font-semibold text-foreground">
                      Let's steer you back to somewhere familiar.
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Use the quick links, tap the command palette, or press <kbd className="mx-1 rounded border px-1 text-xs">D</kbd>
                      to jump to your dashboard.
                    </p>
                  </div>
                </motion.div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      size="lg"
                      onClick={() => handleNavigate("/dashboard")}
                      className="group relative overflow-hidden bg-primary text-primary-foreground shadow-lg transition-all duration-200 hover:-translate-y-0.5 hover:shadow-xl"
                    >
                      <span className="absolute inset-0 bg-gradient-to-r from-primary/80 via-primary to-primary/80 opacity-0 transition-opacity duration-200 group-hover:opacity-100" />
                      <span className="relative flex items-center gap-2">
                        <Home className="h-5 w-5" />
                        Return to dashboard
                      </span>
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Press D to trigger this action</TooltipContent>
                </Tooltip>
                <Button
                  variant="outline"
                  onClick={() => setCommandOpen(true)}
                  className="flex items-center gap-2"
                >
                  <span className="rounded border px-2 py-0.5 text-[11px] font-semibold">⌘K</span>
                  Open command palette
                </Button>
                <Badge variant="secondary" className="flex items-center gap-2">
                  <RefreshCw className="h-3.5 w-3.5" />
                  Lost? Try a quick search with the palette.
                </Badge>
              </div>
            </CardContent>
          </Card>

          <Card className="border-0 shadow-xl">
            <CardHeader>
              <CardTitle className="flex items-center justify-between text-lg">
                Platform health
                <Badge
                  variant={isHealthy ? "secondary" : healthQuery.error ? "destructive" : "outline"}
                  className={cn(
                    "items-center gap-1",
                    isHealthy ? "text-emerald-600" : "text-foreground",
                  )}
                >
                  <span className="inline-flex h-2 w-2 rounded-full bg-current" />
                  {healthStatus}
                </Badge>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-muted-foreground">
                {healthQuery.isLoading ? "Checking services…" : healthMessage}
              </p>
              {healthQuery.error && (
                <p className="text-sm text-destructive">
                  {healthQuery.error.message}
                </p>
              )}
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Last checked</span>
                <span>
                  {healthQuery.data?.timestamp
                    ? new Date(healthQuery.data.timestamp).toLocaleTimeString()
                    : "—"}
                </span>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => healthQuery.refetch()}
                disabled={healthQuery.isFetching}
                className="flex items-center gap-2"
              >
                <RefreshCw className={cn("h-4 w-4", healthQuery.isFetching && "animate-spin")}
                />
                Refresh status
              </Button>
            </CardContent>
          </Card>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="border-0 shadow-xl">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-lg">
                <LifeBuoy className="h-5 w-5 text-primary" /> Quick links
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {quickLinks.map((link) => (
                <button
                  key={link.path}
                  type="button"
                  onClick={() => handleNavigate(link.path)}
                  className="w-full rounded-lg border bg-card px-4 py-3 text-left transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="flex items-center gap-3">
                    <link.icon className="h-5 w-5 text-primary" />
                    <div>
                      <p className="font-medium text-foreground">{link.label}</p>
                      <p className="text-xs text-muted-foreground">{link.description}</p>
                    </div>
                  </div>
                </button>
              ))}
            </CardContent>
          </Card>

          <Card className="border-0 shadow-xl">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-lg">
                <Send className="h-5 w-5 text-primary" /> Report this broken link
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-muted-foreground">
              <p>
                Tell us where you were headed and we'll patch the missing route. We'll include the
                URL automatically.
              </p>
              <div className="flex items-center gap-2 text-xs">
                <Badge variant="secondary">Current URL</Badge>
                <code className="truncate" title={currentPath}>
                  {currentPath}
                </code>
              </div>
              <Button onClick={() => setReportOpen(true)} size="sm" className="gap-2">
                <Send className="h-4 w-4" />
                Share feedback
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>

      <CommandDialog open={commandOpen} onOpenChange={setCommandOpen}>
        <CommandInput placeholder="Type a destination…" />
        <CommandList>
          <CommandEmpty>No matching destinations.</CommandEmpty>
          <CommandGroup heading="Suggested">
            {quickLinks.map((link) => (
              <CommandItem key={link.path} onSelect={() => handleNavigate(link.path)}>
                <link.icon className="mr-2 h-4 w-4" />
                {link.label}
                <CommandShortcut>{link.path}</CommandShortcut>
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </CommandDialog>

      <Dialog open={reportOpen} onOpenChange={setReportOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Report a missing route</DialogTitle>
            <DialogDescription>
              Share a few details and we'll let the product team know what to wire up.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              reportMutation.mutate();
            }}
          >
            <div className="space-y-2">
              <label className="text-sm font-medium text-foreground" htmlFor="desired-path">
                Where were you trying to go?
              </label>
              <Input
                id="desired-path"
                value={desiredPath}
                onChange={(event) => setDesiredPath(event.target.value)}
                placeholder="e.g. /projects/alpha"
                autoFocus
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium text-foreground" htmlFor="report-note">
                Anything else we should know? <span className="text-muted-foreground">(optional)</span>
              </label>
              <Textarea
                id="report-note"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Context, reproduction steps, or expectations"
                rows={4}
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium text-foreground" htmlFor="report-email">
                Email for follow-up <span className="text-muted-foreground">(optional)</span>
              </label>
              <Input
                id="report-email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setReportOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={reportMutation.isPending} className="gap-2">
                {reportMutation.isPending && (
                  <RefreshCw className="h-4 w-4 animate-spin" aria-hidden />
                )}
                Send report
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
