import { useState, useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { ProjectVisibilitySettings } from "@contracts/models";

interface SettingsPanelProps {
  projectId?: string;
  visibilitySettings?: ProjectVisibilitySettings;
}

export function SettingsPanel({ projectId, visibilitySettings }: SettingsPanelProps) {
  const { toast } = useToast();
  const [settings, setSettings] = useState({
    defaultNewItemsPublic: false,
    showPricesPublic: true,
    showProgressPublic: true,
    showDatesPublic: true,
    showFooterPublic: true,
    footerContactEmail: "",
    footerInstagramUrl: "",
    footerPinterestUrl: "",
  });

  useEffect(() => {
    if (visibilitySettings) {
      setSettings({
        defaultNewItemsPublic: visibilitySettings.defaultNewItemsPublic,
        showPricesPublic: visibilitySettings.showPricesPublic,
        showProgressPublic: visibilitySettings.showProgressPublic,
        showDatesPublic: visibilitySettings.showDatesPublic,
        showFooterPublic: visibilitySettings.showFooterPublic ?? true,
        footerContactEmail: visibilitySettings.footerContactEmail ?? "",
        footerInstagramUrl: visibilitySettings.footerInstagramUrl ?? "",
        footerPinterestUrl: visibilitySettings.footerPinterestUrl ?? "",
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
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold mb-2">Global Settings</h3>
        <p className="text-sm text-muted-foreground">
          Control what information is visible on your public showcase
        </p>
      </div>

      <Separator />

      <div className="space-y-4">
        <h4 className="text-sm font-medium">Public Footer</h4>
        <div className="flex items-center justify-between">
          <Label htmlFor="show-footer" className="flex-1">Show footer on showcase</Label>
          <Switch id="show-footer" checked={settings.showFooterPublic} onCheckedChange={() => handleToggle("showFooterPublic")} />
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
