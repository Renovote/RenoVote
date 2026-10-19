import { ShowcaseAppearanceSettings } from "./ShowcaseAppearanceSettings";
import { useState, useEffect } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { Project, ProjectVisibilitySettings } from "@contracts/models";

interface SettingsPanelProps {
  projectId?: string;
  visibilitySettings?: ProjectVisibilitySettings;
}

export function SettingsPanel({ projectId, visibilitySettings }: SettingsPanelProps) {
  const { toast } = useToast();
  const { data: project } = useQuery<Project>({
    queryKey: ["/api/projects", projectId],
    enabled: !!projectId,
  });
  const updateAutoPublish = useMutation({
    mutationFn: async (autoPublish: boolean) => apiRequest("PATCH", `/api/projects/${projectId}`, { autoPublish }),
    onSuccess: (_data, autoPublish) => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
      toast({
        title: autoPublish ? "Auto publish on" : "Auto publish off",
        description: autoPublish ? "Changes now go live automatically." : "Changes go live only when you publish.",
      });
    },
    onError: () => toast({ title: "Error", description: "Failed to update auto publish", variant: "destructive" }),
  });
  // The free plan carries the credit and cannot turn it off.
  const { data: branding } = useQuery<{ renovoteBranding: boolean }>({
    queryKey: ["/api/public/branding"],
    queryFn: async () => (await apiRequest("GET", "/api/public/branding")).json(),
  });
  const creditLocked = branding?.renovoteBranding ?? true;
  const [settings, setSettings] = useState({
    defaultNewItemsPublic: false,
    showPricesPublic: true,
    showProgressPublic: true,
    showDatesPublic: true,
    showPhasesPublic: true,
    showTasksPublic: true,
    showIdeasPublic: true,
    showVendorsPublic: false,
    showCostItemsPublic: false,
    showFloorplanPublic: true,
    showFooterPublic: true,
    heroDisplayMode: "static",
    footerContactEmail: "",
    footerInstagramUrl: "",
    footerPinterestUrl: "",
    showRenovoteCredit: true,
  });

  useEffect(() => {
    if (visibilitySettings) {
      setSettings({
        defaultNewItemsPublic: visibilitySettings.defaultNewItemsPublic,
        showPricesPublic: visibilitySettings.showPricesPublic,
        showProgressPublic: visibilitySettings.showProgressPublic,
        showDatesPublic: visibilitySettings.showDatesPublic,
        showPhasesPublic: visibilitySettings.showPhasesPublic ?? true,
        showTasksPublic: visibilitySettings.showTasksPublic ?? true,
        showIdeasPublic: visibilitySettings.showIdeasPublic ?? true,
        showVendorsPublic: visibilitySettings.showVendorsPublic ?? false,
        showCostItemsPublic: visibilitySettings.showCostItemsPublic ?? false,
        showFloorplanPublic: visibilitySettings.showFloorplanPublic ?? true,
        showFooterPublic: visibilitySettings.showFooterPublic ?? true,
        heroDisplayMode: visibilitySettings.heroDisplayMode === "gallery" ? "gallery" : "static",
        footerContactEmail: visibilitySettings.footerContactEmail ?? "",
        footerInstagramUrl: visibilitySettings.footerInstagramUrl ?? "",
        footerPinterestUrl: visibilitySettings.footerPinterestUrl ?? "",
        showRenovoteCredit: visibilitySettings.showRenovoteCredit ?? true,
      });
    }
  }, [visibilitySettings]);

  const updateSettings = useMutation({
    mutationFn: async (updatedSettings: Partial<ProjectVisibilitySettings>) => {
      if (!projectId) throw new Error("No project selected");
      return apiRequest(
        "PUT",
        `/api/projects/${projectId}/visibility-settings`,
        updatedSettings
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["/api/projects", projectId, "visibility-settings"],
      });
      queryClient.invalidateQueries({
        queryKey: ["/api/projects", projectId, "changes-summary"],
      });
      toast({
        title: "Settings saved",
        description: "Global visibility settings have been updated",
      });
    },
    onError: () => {
      toast({
        title: "Error",
        description: "Failed to save settings",
        variant: "destructive",
      });
    },
  });

  const handleToggle = (key: keyof typeof settings) => {
    const newSettings = { ...settings, [key]: !settings[key] };
    setSettings(newSettings);
    updateSettings.mutate(newSettings);
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h3 className="text-lg font-semibold mb-2">Global Settings</h3>
        <p className="text-sm text-muted-foreground">
          Control what information is visible on your public showcase
        </p>
      </div>

      <Separator />
      <ShowcaseAppearanceSettings project={project} />
      <Separator />

      <div className="flex flex-col gap-3">
        <div>
          <h4 className="text-sm font-medium">Showcase hero</h4>
          <p className="text-sm text-muted-foreground">Choose what visitors see at the top of this project.</p>
        </div>
        <ToggleGroup
          type="single"
          variant="outline"
          value={settings.heroDisplayMode}
          onValueChange={(value) => {
            if (value !== "static" && value !== "gallery") return;
            const next = { ...settings, heroDisplayMode: value };
            setSettings(next);
            updateSettings.mutate(next);
          }}
          className="grid grid-cols-2"
          aria-label="Showcase hero style"
        >
          <ToggleGroupItem value="static" aria-label="Static hero">Static image</ToggleGroupItem>
          <ToggleGroupItem value="gallery" aria-label="Before and after gallery">Gallery</ToggleGroupItem>
        </ToggleGroup>
      </div>

      <Separator />

      <div className="flex items-center justify-between">
        <Label htmlFor="auto-publish" className="flex-1">
          <div>Auto publish</div>
          <div className="text-sm font-normal text-muted-foreground">
            Push changes to the public showcase automatically. Off by default, so nothing goes live until you publish.
          </div>
        </Label>
        <Switch
          id="auto-publish"
          checked={Boolean(project?.autoPublish)}
          disabled={!project || updateAutoPublish.isPending}
          onCheckedChange={(checked) => updateAutoPublish.mutate(checked)}
          data-testid="toggle-auto-publish"
        />
      </div>

      <Separator />

      <div className="space-y-4">
        <h4 className="text-sm font-medium">Public Footer</h4>
        <div className="flex items-center justify-between">
          <Label htmlFor="show-footer" className="flex-1">Show footer on showcase</Label>
          <Switch id="show-footer" checked={settings.showFooterPublic} onCheckedChange={() => handleToggle("showFooterPublic")} />
        </div>
        <div className="flex items-center justify-between">
          <Label htmlFor="show-renovote-credit" className="flex-1">
            <div>Show "Powered by RenoVote"</div>
            <div className="text-sm font-normal text-muted-foreground">
              {creditLocked ? "Included on the free plan." : "A small link to renovote.com on your showcase."}
            </div>
          </Label>
          <Switch id="show-renovote-credit" checked={creditLocked || settings.showRenovoteCredit} disabled={creditLocked} onCheckedChange={() => handleToggle("showRenovoteCredit")} />
        </div>
        <Input aria-label="Footer contact email" placeholder="Contact email" value={settings.footerContactEmail} onChange={(e) => setSettings((s) => ({ ...s, footerContactEmail: e.target.value }))} />
        <Input aria-label="Footer Instagram URL" placeholder="Instagram URL" value={settings.footerInstagramUrl} onChange={(e) => setSettings((s) => ({ ...s, footerInstagramUrl: e.target.value }))} />
        <Input aria-label="Footer Pinterest URL" placeholder="Pinterest URL" value={settings.footerPinterestUrl} onChange={(e) => setSettings((s) => ({ ...s, footerPinterestUrl: e.target.value }))} />
        <Button variant="outline" onClick={() => updateSettings.mutate(settings)}>Save footer</Button>
      </div>

      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <Label htmlFor="default-public" className="flex-1">
            <div>Default New Items to Public</div>
            <div className="text-sm font-normal text-muted-foreground">
              New phases and ideas will be public by default
            </div>
          </Label>
          <Switch
            id="default-public"
            checked={settings.defaultNewItemsPublic}
            onCheckedChange={() => handleToggle("defaultNewItemsPublic")}
            data-testid="toggle-default-public"
          />
        </div>

        <Separator />

        <div className="space-y-4">
          <h4 className="text-sm font-medium">Visibility Controls</h4>

          <div className="flex items-center justify-between">
            <Label htmlFor="show-phases" className="flex-1">Show public phases</Label>
            <Switch id="show-phases" checked={settings.showPhasesPublic} onCheckedChange={() => handleToggle("showPhasesPublic")} />
          </div>

          <div className="flex items-center justify-between">
            <Label htmlFor="show-tasks" className="flex-1">Show public tasks</Label>
            <Switch id="show-tasks" checked={settings.showTasksPublic} onCheckedChange={() => handleToggle("showTasksPublic")} />
          </div>

          <div className="flex items-center justify-between">
            <Label htmlFor="show-ideas" className="flex-1">Show public ideas</Label>
            <Switch id="show-ideas" checked={settings.showIdeasPublic} onCheckedChange={() => handleToggle("showIdeasPublic")} />
          </div>

          <div className="flex items-center justify-between">
            <Label htmlFor="show-vendors" className="flex-1">
              <div>Show public vendors</div>
              <div className="text-sm font-normal text-muted-foreground">Share vendor names and contact details</div>
            </Label>
            <Switch id="show-vendors" checked={settings.showVendorsPublic} onCheckedChange={() => handleToggle("showVendorsPublic")} />
          </div>

          <div className="flex items-center justify-between">
            <Label htmlFor="show-floorplan" className="flex-1">Show public floorplan</Label>
            <Switch id="show-floorplan" checked={settings.showFloorplanPublic} onCheckedChange={() => handleToggle("showFloorplanPublic")} />
          </div>

          <div className="flex items-center justify-between">
            <Label htmlFor="show-cost-items" className="flex-1">
              <div>Show public cost items</div>
              <div className="text-sm font-normal text-muted-foreground">Share the phase and task cost breakdown</div>
            </Label>
            <Switch id="show-cost-items" checked={settings.showCostItemsPublic} onCheckedChange={() => handleToggle("showCostItemsPublic")} />
          </div>

          <Separator />
          
          <div className="flex items-center justify-between">
            <Label htmlFor="show-prices" className="flex-1">
              <div>Show Prices</div>
              <div className="text-sm font-normal text-muted-foreground">
                Display estimated and actual costs
              </div>
            </Label>
            <Switch
              id="show-prices"
              checked={settings.showPricesPublic}
              onCheckedChange={() => handleToggle("showPricesPublic")}
              data-testid="toggle-show-prices-global"
            />
          </div>

          <div className="flex items-center justify-between">
            <Label htmlFor="show-progress" className="flex-1">
              <div>Show Progress</div>
              <div className="text-sm font-normal text-muted-foreground">
                Display progress bars and percentages
              </div>
            </Label>
            <Switch
              id="show-progress"
              checked={settings.showProgressPublic}
              onCheckedChange={() => handleToggle("showProgressPublic")}
              data-testid="toggle-show-progress-global"
            />
          </div>

          <div className="flex items-center justify-between">
            <Label htmlFor="show-dates" className="flex-1">
              <div>Show Dates</div>
              <div className="text-sm font-normal text-muted-foreground">
                Display timeline dates
              </div>
            </Label>
            <Switch
              id="show-dates"
              checked={settings.showDatesPublic}
              onCheckedChange={() => handleToggle("showDatesPublic")}
              data-testid="toggle-show-dates-global"
            />
          </div>
        </div>
      </div>

      <Separator />

      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">
          You can override these settings for individual phases and ideas by clicking the gear icon on each item in the preview.
        </p>
      </div>
    </div>
  );
}
