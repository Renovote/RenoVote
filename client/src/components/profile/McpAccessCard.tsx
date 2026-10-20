import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Check, Copy, KeyRound, Lock, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, getQueryFn, queryClient } from "@/lib/queryClient";

type McpRole = "read_only" | "contributor";

interface McpToken {
  id: string;
  name: string;
  role: McpRole;
  prefix: string;
  createdAt: string | null;
  expiresAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

const ROLE_LABELS: Record<McpRole, string> = { read_only: "Read only", contributor: "Contributor" };
const ROLE_HELP: Record<McpRole, string> = {
  read_only: "Can look at your projects, ideas, tasks, budget and decisions. Cannot change anything.",
  contributor: "Can do what you can do in the app: add, edit and remove things, invite people, change email wording and delete. The AI is told to ask you before a permanent delete. Choose Read only if unsure.",
};
const EXPIRY_OPTIONS = [
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "365", label: "1 year" },
  { value: "never", label: "Never expires" },
];

const TOKENS_KEY = ["/api/mcp-tokens"];

function formatDate(value: string | null, empty: string): string {
  if (!value) return empty;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? empty : date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

function useCopy() {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      window.setTimeout(() => setCopied((current) => (current === key ? null : current)), 2000);
    } catch {
      setCopied(null);
    }
  };
  return { copied, copy };
}

function CopyButton({ id, text, label, copied, onCopy }: { id: string; text: string; label: string; copied: string | null; onCopy: (id: string, text: string) => void }) {
  const done = copied === id;
  return (
    <Button type="button" variant="outline" size="sm" onClick={() => onCopy(id, text)} data-testid={`button-copy-${id}`}>
      {done ? <Check className="mr-1.5 h-4 w-4" aria-hidden /> : <Copy className="mr-1.5 h-4 w-4" aria-hidden />}
      {done ? "Copied" : label}
    </Button>
  );
}

/** Pro and self-hosted only. On other plans the card explains what it is and where to upgrade. */
export function McpAccessCard({ billingUrl }: { billingUrl?: string }) {
  const { toast } = useToast();
  const { copied, copy } = useCopy();
  const mcpUrl = `${window.location.origin}/mcp`;

  const { data: features } = useQuery<{ mcpAccess?: boolean }>({
    queryKey: ["/api/entitlements/features"],
    queryFn: getQueryFn<{ mcpAccess?: boolean }>({ on401: "returnNull" }) as never,
  });
  const allowed = features?.mcpAccess === true;

  const { data, isLoading } = useQuery<{ tokens: McpToken[] }>({
    queryKey: TOKENS_KEY,
    enabled: allowed,
    queryFn: getQueryFn<{ tokens: McpToken[] }>({ on401: "returnNull" }) as never,
  });

  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [role, setRole] = useState<McpRole>("read_only");
  const [expiry, setExpiry] = useState("90");
  const [secret, setSecret] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<McpToken | null>(null);

  const createMutation = useMutation({
    mutationFn: async () => {
      const response = await apiRequest("POST", "/api/mcp-tokens", { name: name.trim(), role, expiresInDays: expiry === "never" ? null : Number(expiry) });
      return (await response.json()) as { secret: string };
    },
    onSuccess: (result) => {
      setSecret(result.secret);
      queryClient.invalidateQueries({ queryKey: TOKENS_KEY });
    },
    onError: (error: Error) => toast({ title: "Couldn't create the token", description: error.message, variant: "destructive" }),
  });

  const revokeMutation = useMutation({
    mutationFn: async (token: McpToken) => apiRequest("DELETE", `/api/mcp-tokens/${token.id}`),
    onSuccess: () => {
      setRevoking(null);
      queryClient.invalidateQueries({ queryKey: TOKENS_KEY });
      toast({ title: "Token revoked", description: "Anything using it can no longer connect." });
    },
    onError: (error: Error) => toast({ title: "Couldn't revoke the token", description: error.message, variant: "destructive" }),
  });

  const closeCreate = () => {
    setCreating(false);
    setSecret(null);
    setName("");
    setRole("read_only");
    setExpiry("90");
  };

  if (features && !allowed) {
    return (
      <Card data-testid="card-mcp-access-locked">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Lock className="h-5 w-5 text-muted-foreground" aria-hidden />
            AI access (MCP)
          </CardTitle>
          <CardDescription>Connect Claude Code or another AI client to your workspace with a secure token. Included with Pro.</CardDescription>
        </CardHeader>
        <CardContent>
          {billingUrl ? (
            <Button asChild data-testid="link-upgrade-mcp">
              <a href={billingUrl}>See plans</a>
            </Button>
          ) : (
            <p className="text-sm text-muted-foreground">Upgrade your plan to turn this on.</p>
          )}
        </CardContent>
      </Card>
    );
  }

  const tokens = data?.tokens ?? [];
  const active = tokens.filter((token) => !token.revokedAt);
  const setupLine = (value: string) => `claude mcp add --transport http renovote ${mcpUrl} --header "Authorization: Bearer ${value}"`;

  return (
    <Card data-testid="card-mcp-access">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5">
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-muted-foreground" aria-hidden />
              AI access (MCP)
            </CardTitle>
            <CardDescription>
              Let Claude Code or another AI client work in your projects. A token acts as you, and can never do more than you can.
            </CardDescription>
          </div>
          <Button onClick={() => setCreating(true)} data-testid="button-create-mcp-token">
            Create token
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="space-y-2">
          <Label htmlFor="mcp-url">Server address</Label>
          <div className="flex flex-wrap items-center gap-2">
            <Input id="mcp-url" readOnly value={mcpUrl} className="max-w-md font-mono text-sm" data-testid="input-mcp-url" onFocus={(event) => event.currentTarget.select()} />
            <CopyButton id="url" text={mcpUrl} label="Copy" copied={copied} onCopy={copy} />
          </div>
        </div>

        {isLoading ? (
          <Skeleton className="h-20 w-full" />
        ) : active.length === 0 ? (
          <p className="text-sm text-muted-foreground" data-testid="text-no-mcp-tokens">
            No tokens yet. Create one to connect an AI client.
          </p>
        ) : (
          <ul className="divide-y rounded-md border" data-testid="list-mcp-tokens">
            {active.map((token) => (
              <li key={token.id} className="flex flex-wrap items-center justify-between gap-3 p-3" data-testid={`row-mcp-token-${token.id}`}>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{token.name}</span>
                    <Badge variant={token.role === "contributor" ? "default" : "secondary"}>{ROLE_LABELS[token.role]}</Badge>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    <span className="font-mono">{token.prefix}…</span> · Last used {formatDate(token.lastUsedAt, "never")} · {token.expiresAt ? `Expires ${formatDate(token.expiresAt, "")}` : "Never expires"}
                  </p>
                </div>
                <Button variant="ghost" size="sm" onClick={() => setRevoking(token)} data-testid={`button-revoke-mcp-token-${token.id}`}>
                  <Trash2 className="mr-1.5 h-4 w-4" aria-hidden />
                  Revoke
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>

      <Dialog open={creating} onOpenChange={(open) => (open ? setCreating(true) : closeCreate())}>
        <DialogContent className="sm:max-w-lg" data-testid="dialog-create-mcp-token">
          {secret ? (
            <>
              <DialogHeader>
                <DialogTitle>Copy your token now</DialogTitle>
                <DialogDescription>This is the only time it is shown. Store it somewhere safe; if you lose it, revoke it and make a new one.</DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="mcp-secret">Token</Label>
                  <div className="flex items-center gap-2">
                    <Input id="mcp-secret" readOnly value={secret} className="font-mono text-sm" data-testid="input-mcp-secret" onFocus={(event) => event.currentTarget.select()} />
                    <CopyButton id="secret" text={secret} label="Copy" copied={copied} onCopy={copy} />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="mcp-setup">Add it to Claude Code</Label>
                  <textarea
                    id="mcp-setup"
                    readOnly
                    rows={3}
                    value={setupLine(secret)}
                    className="w-full resize-none rounded-md border bg-muted p-2 font-mono text-xs"
                    data-testid="text-mcp-setup"
                    onFocus={(event) => event.currentTarget.select()}
                  />
                  <CopyButton id="setup" text={setupLine(secret)} label="Copy command" copied={copied} onCopy={copy} />
                </div>
                <Button className="w-full" onClick={closeCreate} data-testid="button-mcp-done">
                  Done
                </Button>
              </div>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>Create a token</DialogTitle>
                <DialogDescription>Choose what the AI client may do. You can revoke the token at any time.</DialogDescription>
              </DialogHeader>
              <form
                className="space-y-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (name.trim()) createMutation.mutate();
                }}
              >
                <div className="space-y-2">
                  <Label htmlFor="mcp-token-name">Name</Label>
                  <Input id="mcp-token-name" value={name} maxLength={100} placeholder="Claude Code on my laptop" onChange={(event) => setName(event.target.value)} data-testid="input-mcp-token-name" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="mcp-token-role">Access</Label>
                  <Select value={role} onValueChange={(value) => setRole(value as McpRole)}>
                    <SelectTrigger id="mcp-token-role" data-testid="select-mcp-token-role">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="read_only">{ROLE_LABELS.read_only}</SelectItem>
                      <SelectItem value="contributor">{ROLE_LABELS.contributor}</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-sm text-muted-foreground" data-testid="text-mcp-role-help">{ROLE_HELP[role]}</p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="mcp-token-expiry">Expires</Label>
                  <Select value={expiry} onValueChange={setExpiry}>
                    <SelectTrigger id="mcp-token-expiry" data-testid="select-mcp-token-expiry">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {EXPIRY_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={closeCreate}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={!name.trim() || createMutation.isPending} data-testid="button-submit-mcp-token">
                    {createMutation.isPending ? "Creating…" : "Create token"}
                  </Button>
                </div>
              </form>
            </>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(revoking)} onOpenChange={(open) => !open && setRevoking(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke “{revoking?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>Anything using this token stops working straight away. This can't be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={() => revoking && revokeMutation.mutate(revoking)} data-testid="button-confirm-revoke-mcp-token">
              Revoke
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
