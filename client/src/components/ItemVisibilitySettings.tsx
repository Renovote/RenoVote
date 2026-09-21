import { useState, useEffect, useRef } from "react";
import { useMutation } from "@tanstack/react-query";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type {
  Phase,
  Idea,
  Task,
  PhaseVisibilityOverride,
  IdeaVisibilityOverride,
  TaskVisibilityOverride,
} from "@contracts/models";

interface ItemVisibilitySettingsProps {
  open: boolean;
  onClose: () => void;
  type: "phase" | "task" | "idea";
  item: Phase | Task | Idea;
  override: PhaseVisibilityOverride | TaskVisibilityOverride | IdeaVisibilityOverride | null;
  projectId?: string;
  inline?: boolean;
  /** Always-visible inline placement with no heading, disclaimer copy, or close button. */
  compact?: boolean;
}

export function ItemVisibilitySettings({
  open,
  onClose,
  type,
  item,
  override,
  projectId,
  inline = false,
  compact = false,
}: ItemVisibilitySettingsProps) {
  const { toast } = useToast();
  const [isPublic, setIsPublic] = useState(item.isPublic);
  const [overrideSettings, setOverrideSettings] = useState<{
    showPrice: boolean | null;
    showProgress: boolean | null;
    showDates: boolean | null;
  }>({
    showPrice: null,
    showProgress: null,
    showDates: null,
  });

  useEffect(() => {
    setIsPublic(item.isPublic);
    if (override) {
      // SQLite has no native boolean type, so a legacy row can surface as 0/1
      // here instead of false/true; normalize before it round-trips back out.
      const toBoolOrNull = (value: unknown): boolean | null => value == null ? null : Boolean(value);
      setOverrideSettings({
        showPrice: toBoolOrNull((override as PhaseVisibilityOverride).showPrice),
        showProgress: type !== "idea" ? toBoolOrNull((override as PhaseVisibilityOverride | TaskVisibilityOverride).showProgress) : null,
        showDates: toBoolOrNull((override as PhaseVisibilityOverride | TaskVisibilityOverride | IdeaVisibilityOverride).showDates),
      });
    } else {
      setOverrideSettings({
        showPrice: null,
        showProgress: null,
        showDates: null,
      });
    }
  }, [item, override]);

  const toggleVisibility = useMutation({
    mutationFn: async () => {
      const endpoint = `/api/${type === "phase" ? "phases" : type === "task" ? "tasks" : "ideas"}/${item.id}/visibility`;
      return apiRequest("PATCH", endpoint, { isPublic: !isPublic });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["/api/projects", projectId, `${type}s`],
      });
      setIsPublic(!isPublic);
      toast({
        title: "Visibility updated",
        description: `${type[0].toUpperCase()}${type.slice(1)} is now ${!isPublic ? "public" : "private"}`,
      });
    },
  });

  const updateOverride = useMutation({
    mutationFn: async (settings: Partial<PhaseVisibilityOverride | TaskVisibilityOverride | IdeaVisibilityOverride>) => {
      const endpoint = `/api/${type === "phase" ? "phases" : type === "task" ? "tasks" : "ideas"}/${item.id}/visibility-override`;
      return apiRequest("PUT", endpoint, settings);
    },
    onSuccess: () => {
      // Invalidate all relevant queries to refresh the preview
      queryClient.invalidateQueries({
        queryKey: [`/api/${type}s`, item.id, "visibility-override"],
      });
      queryClient.invalidateQueries({
        queryKey: ["/api/projects", projectId, `${type}s`],
      });
      // Invalidate batch override queries used in preview mode
      queryClient.invalidateQueries({
        queryKey: ["/api/projects", projectId, `${type}-visibility-overrides`],
      });
      toast({
        title: "Override saved",
        description: "Visibility override has been updated",
      });
    },
  });

  const deleteOverride = useMutation({
    mutationFn: async () => {
      const endpoint = `/api/${type === "phase" ? "phases" : type === "task" ? "tasks" : "ideas"}/${item.id}/visibility-override`;
      return apiRequest("DELETE", endpoint, {});
    },
    onSuccess: () => {
      setOverrideSettings({
        showPrice: null,
        showProgress: null,
        showDates: null,
      });
      // Invalidate all relevant queries to refresh the preview
      queryClient.invalidateQueries({
        queryKey: [`/api/${type}s`, item.id, "visibility-override"],
      });
      queryClient.invalidateQueries({
        queryKey: ["/api/projects", projectId, `${type}s`],
      });
      // Invalidate batch override queries used in preview mode
      queryClient.invalidateQueries({
        queryKey: ["/api/projects", projectId, `${type}-visibility-overrides`],
      });
      toast({
        title: "Override removed",
        description: "Using global visibility settings",
      });
    },
  });

  const handleOverrideToggle = (key: "showPrice" | "showProgress" | "showDates", value: boolean | null) => {
    const newSettings = { ...overrideSettings, [key]: value };
    setOverrideSettings(newSettings);
    
    // Check if all overrides are null
    const hasAnyOverride = Object.values(newSettings).some((v) => v !== null);
    
    if (!hasAnyOverride) {
      deleteOverride.mutate();
    } else {
      updateOverride.mutate(newSettings);
    }
  };

  const getOverrideOptions = (current: boolean | null) => {
    return [
      { label: "Use Global", value: null },
      { label: "Show", value: true },
      { label: "Hide", value: false },
    ];
  };

  const title = type === "idea" ? (item as Idea).title : (item as Phase | Task).name;

  const overrideFields = [
    { key: "showPrice" as const, label: "Price", testId: "price" },
    ...(type !== "idea" ? [{ key: "showProgress" as const, label: "Progress", testId: "progress" }] : []),
    { key: "showDates" as const, label: "Dates", testId: "dates" },
  ];

  // Turning the item private makes per-field overrides moot, so untoggle them
  // together rather than leaving stale Show/Hide state behind.
  const wasPublicRef = useRef(item.isPublic);
  useEffect(() => {
    if (wasPublicRef.current && !item.isPublic) {
      const cleared = { showPrice: false, showProgress: type !== "idea" ? false : null, showDates: false };
      setOverrideSettings(cleared);
      updateOverride.mutate(cleared);
    }
    wasPublicRef.current = item.isPublic;
  }, [item.isPublic]);

  if (compact) {
    if (!item.isPublic) return null;
    return (
      <section aria-label="Sharing overrides" className="ml-3 flex flex-col gap-1.5 border-l pl-3">
        {overrideFields.map(field => (
          <label key={field.key} className="flex items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">Show {field.label.toLowerCase()}</span>
            <Switch
              checked={overrideSettings[field.key] !== false}
              onCheckedChange={checked => handleOverrideToggle(field.key, checked)}
              className="scale-90"
              data-testid={`toggle-${field.testId}`}
            />
          </label>
        ))}
      </section>
    );
  }

  const content = <>
        {inline ? <h3 className="font-semibold">Sharing settings</h3> : <SheetHeader>
          <SheetTitle>Edit Visibility</SheetTitle>
          <SheetDescription>{title}</SheetDescription>
        </SheetHeader>}

        <div className="mt-6 space-y-6">
          {!inline && <div className="flex items-center justify-between">
            <Label htmlFor="is-public" className="flex-1">
              <div>Public Visibility</div>
              <div className="text-sm font-normal text-muted-foreground">
                Make this item visible on the public showcase
              </div>
            </Label>
            <Switch
              id="is-public"
              checked={isPublic}
              onCheckedChange={() => toggleVisibility.mutate()}
              data-testid={`toggle-public-${item.id}`}
            />
          </div>}

          <Separator />

          <div className="space-y-4">
            <div>
              <h4 className="text-sm font-medium mb-2">Visibility Overrides</h4>
              <p className="text-sm text-muted-foreground mb-4">
                Override global settings for just this item
              </p>
            </div>

            <div className="space-y-3">
              {overrideFields.map(field => (
                <div key={field.key}>
                  <Label className="text-sm">{field.label}</Label>
                  <div className="flex gap-1 mt-2">
                    {getOverrideOptions(overrideSettings[field.key]).map((opt) => (
                      <Button
                        key={opt.label}
                        variant={overrideSettings[field.key] === opt.value ? "default" : "outline"}
                        size="sm"
                        onClick={() => handleOverrideToggle(field.key, opt.value)}
                        className="flex-1"
                        data-testid={`button-${field.testId}-${opt.label.toLowerCase().replace(" ", "-")}`}
                      >
                        {opt.label}
                      </Button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-4">
            <p className="text-xs text-muted-foreground">
              Overrides apply only to this item. Use "Use Global" to follow the project's default visibility settings.
            </p>
          </div>
        </div>
  </>;
  if (inline) return open ? <section className="px-4 pb-4 sm:px-6 sm:pb-6" aria-label="Sharing settings">{content}<Button variant="ghost" size="sm" onClick={onClose}>Close sharing settings</Button></section> : null;
  return <Sheet open={open} onOpenChange={(isOpen) => !isOpen && onClose()}><SheetContent className="w-[min(24rem,100vw)]">{content}</SheetContent></Sheet>;
}
