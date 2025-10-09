import { useState, useEffect } from "react";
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
  PhaseVisibilityOverride,
  IdeaVisibilityOverride,
} from "@shared/drizzle-schema";

interface ItemVisibilitySettingsProps {
  open: boolean;
  onClose: () => void;
  type: "phase" | "idea";
  item: Phase | Idea;
  override: PhaseVisibilityOverride | IdeaVisibilityOverride | null;
  projectId?: string;
}

export function ItemVisibilitySettings({
  open,
  onClose,
  type,
  item,
  override,
  projectId,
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
      setOverrideSettings({
        showPrice: (override as PhaseVisibilityOverride).showPrice ?? null,
        showProgress: (override as PhaseVisibilityOverride).showProgress ?? null,
        showDates: override.showDates ?? null,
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
      const endpoint = type === "phase" ? `/api/phases/${item.id}/visibility` : `/api/ideas/${item.id}/visibility`;
      return apiRequest("PATCH", endpoint, {});
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["/api/projects", projectId, type === "phase" ? "phases" : "ideas"],
      });
      setIsPublic(!isPublic);
      toast({
        title: "Visibility updated",
        description: `${type === "phase" ? "Phase" : "Idea"} is now ${!isPublic ? "public" : "private"}`,
      });
    },
  });

  const updateOverride = useMutation({
    mutationFn: async (settings: Partial<PhaseVisibilityOverride | IdeaVisibilityOverride>) => {
      const endpoint =
        type === "phase"
          ? `/api/phases/${item.id}/visibility-override`
          : `/api/ideas/${item.id}/visibility-override`;
      return apiRequest("PUT", endpoint, settings);
    },
    onSuccess: () => {
      // Invalidate all relevant queries to refresh the preview
      queryClient.invalidateQueries({
        queryKey: [type === "phase" ? "/api/phases" : "/api/ideas", item.id, "visibility-override"],
      });
      queryClient.invalidateQueries({
        queryKey: ["/api/projects", projectId, type === "phase" ? "phases" : "ideas"],
      });
      queryClient.invalidateQueries({
        queryKey: [type === "phase" ? "/api/projects/default/phases" : "/api/projects/default/ideas"],
      });
      // Invalidate batch override queries used in preview mode
      queryClient.invalidateQueries({
        queryKey: ["/api/projects", projectId, type === "phase" ? "phase-visibility-overrides" : "idea-visibility-overrides"],
      });
      toast({
        title: "Override saved",
        description: "Visibility override has been updated",
      });
    },
  });

  const deleteOverride = useMutation({
    mutationFn: async () => {
      const endpoint =
        type === "phase"
          ? `/api/phases/${item.id}/visibility-override`
          : `/api/ideas/${item.id}/visibility-override`;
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
        queryKey: [type === "phase" ? "/api/phases" : "/api/ideas", item.id, "visibility-override"],
      });
      queryClient.invalidateQueries({
        queryKey: ["/api/projects", projectId, type === "phase" ? "phases" : "ideas"],
      });
      queryClient.invalidateQueries({
        queryKey: [type === "phase" ? "/api/projects/default/phases" : "/api/projects/default/ideas"],
      });
      // Invalidate batch override queries used in preview mode
      queryClient.invalidateQueries({
        queryKey: ["/api/projects", projectId, type === "phase" ? "phase-visibility-overrides" : "idea-visibility-overrides"],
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

  const title = type === "phase" ? (item as Phase).name : (item as Idea).title;

  return (
    <Sheet open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <SheetContent className="w-96">
        <SheetHeader>
          <SheetTitle>Edit Visibility</SheetTitle>
          <SheetDescription>{title}</SheetDescription>
        </SheetHeader>

        <div className="mt-6 space-y-6">
          <div className="flex items-center justify-between">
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
          </div>

          <Separator />

          <div className="space-y-4">
            <div>
              <h4 className="text-sm font-medium mb-2">Visibility Overrides</h4>
              <p className="text-sm text-muted-foreground mb-4">
                Override global settings for just this item
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <Label className="text-sm">Price</Label>
                <div className="flex gap-1 mt-2">
                  {getOverrideOptions(overrideSettings.showPrice).map((opt) => (
                    <Button
                      key={opt.label}
                      variant={overrideSettings.showPrice === opt.value ? "default" : "outline"}
                      size="sm"
                      onClick={() => handleOverrideToggle("showPrice", opt.value)}
                      className="flex-1"
                      data-testid={`button-price-${opt.label.toLowerCase().replace(" ", "-")}`}
                    >
                      {opt.label}
                    </Button>
                  ))}
                </div>
              </div>

              {type === "phase" && (
                <div>
                  <Label className="text-sm">Progress</Label>
                  <div className="flex gap-1 mt-2">
                    {getOverrideOptions(overrideSettings.showProgress).map((opt) => (
                      <Button
                        key={opt.label}
                        variant={overrideSettings.showProgress === opt.value ? "default" : "outline"}
                        size="sm"
                        onClick={() => handleOverrideToggle("showProgress", opt.value)}
                        className="flex-1"
                        data-testid={`button-progress-${opt.label.toLowerCase().replace(" ", "-")}`}
                      >
                        {opt.label}
                      </Button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <Label className="text-sm">Dates</Label>
                <div className="flex gap-1 mt-2">
                  {getOverrideOptions(overrideSettings.showDates).map((opt) => (
                    <Button
                      key={opt.label}
                      variant={overrideSettings.showDates === opt.value ? "default" : "outline"}
                      size="sm"
                      onClick={() => handleOverrideToggle("showDates", opt.value)}
                      className="flex-1"
                      data-testid={`button-dates-${opt.label.toLowerCase().replace(" ", "-")}`}
                    >
                      {opt.label}
                    </Button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="pt-4">
            <p className="text-xs text-muted-foreground">
              Overrides apply only to this item. Use "Use Global" to follow the project's default visibility settings.
            </p>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
