import { useAuth } from "@/hooks/useAuth";
import { DemoPublishNotice } from "@/components/DemoPublishNotice";
import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Eye, Globe, Lock, DollarSign, Calendar, TrendingUp } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { Phase, Idea, ProjectVisibilitySettings } from "@contracts/models";

interface PublishPreviewDialogProps {
  projectId: string | undefined;
  phases: Phase[] | undefined;
  ideas: Idea[] | undefined;
}

export function PublishPreviewDialog({ projectId, phases, ideas }: PublishPreviewDialogProps) {
  const [open, setOpen] = useState(false);
  const { toast } = useToast();
  const { features } = useAuth();

  const { data: visibilitySettings, refetch: refetchSettings } = useQuery<ProjectVisibilitySettings>({
    queryKey: ["/api/projects", projectId, "visibility-settings"],
    enabled: !!projectId && open,
  });

  const [previewSettings, setPreviewSettings] = useState({
    showPrices: true,
    showProgress: true,
    showDates: true,
    showFooter: true,
    footerContactEmail: "",
    footerInstagramUrl: "",
    footerPinterestUrl: "",
  });

  useEffect(() => {
    if (open && visibilitySettings) {
      setPreviewSettings({
        showPrices: visibilitySettings.showPricesPublic,
        showProgress: visibilitySettings.showProgressPublic,
        showDates: visibilitySettings.showDatesPublic,
        showFooter: visibilitySettings.showFooterPublic ?? true,
        footerContactEmail: visibilitySettings.footerContactEmail ?? "",
        footerInstagramUrl: visibilitySettings.footerInstagramUrl ?? "",
        footerPinterestUrl: visibilitySettings.footerPinterestUrl ?? "",
      });
    }
  }, [open, visibilitySettings]);

  const updateVisibilitySettings = useMutation({
    mutationFn: async (settings: Partial<ProjectVisibilitySettings>) => {
      if (!projectId) throw new Error("No project selected");
      const response = await apiRequest("PUT", `/api/projects/${projectId}/visibility-settings`, settings);
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "visibility-settings"] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "changes-summary"] });
      refetchSettings();
      toast({ title: "Settings saved successfully" });
    },
    onError: () => {
      toast({ title: "Failed to save settings", variant: "destructive" });
    },
  });

  const publishPhase = useMutation({
    mutationFn: async (phaseId: string) => {
      const response = await apiRequest("PATCH", `/api/phases/${phaseId}/visibility`, { isPublic: true });
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "phases"] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "changes-summary"] });
      toast({ title: "Phase published successfully" });
    },
  });

  const publishIdea = useMutation({
    mutationFn: async (ideaId: string) => {
      const response = await apiRequest("PATCH", `/api/ideas/${ideaId}/visibility`, { isPublic: true });
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "ideas"] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "changes-summary"] });
      toast({ title: "Idea published successfully" });
    },
  });

  const handleSaveSettings = () => {
    updateVisibilitySettings.mutate({
      showPricesPublic: previewSettings.showPrices,
      showProgressPublic: previewSettings.showProgress,
      showDatesPublic: previewSettings.showDates,
      showFooterPublic: previewSettings.showFooter,
      footerContactEmail: previewSettings.footerContactEmail || null,
      footerInstagramUrl: previewSettings.footerInstagramUrl || null,
      footerPinterestUrl: previewSettings.footerPinterestUrl || null,
    });
  };

  const publicPhases = phases?.filter(p => p.isPublic) || [];
  const privatePhases = phases?.filter(p => !p.isPublic) || [];
  const publicIdeas = ideas?.filter(i => i.isPublic) || [];
  const privateIdeas = ideas?.filter(i => !i.isPublic) || [];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="lg" data-testid="button-open-publish-preview">
          <Eye className="h-4 w-4 mr-2" />
          Preview & Publish
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-6xl max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle>Publish Management</DialogTitle>
          <DialogDescription>
            Preview how your public showcase will look and control what gets published
          </DialogDescription>
        </DialogHeader>
        {features.demo && <DemoPublishNotice />}

        <Tabs defaultValue="preview" className="flex-1 flex flex-col overflow-hidden">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="preview" data-testid="tab-preview">Live Preview</TabsTrigger>
            <TabsTrigger value="pending" data-testid="tab-pending">Pending Changes</TabsTrigger>
          </TabsList>

          <TabsContent value="preview" className="flex-1 overflow-hidden flex flex-col mt-4">
            <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden lg:flex-row lg:gap-6">
              <div className="w-full shrink-0 space-y-4 lg:w-64">
                <div>
                  <h3 className="font-semibold mb-3">Visibility Controls</h3>
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="space-y-0.5">
                        <Label htmlFor="preview-prices" className="text-sm">Show Prices</Label>
                        <p className="text-xs text-muted-foreground">Cost information</p>
                      </div>
                      <Switch
                        id="preview-prices"
                        checked={previewSettings.showPrices}
                        onCheckedChange={(checked) => setPreviewSettings(prev => ({ ...prev, showPrices: checked }))}
                        data-testid="preview-switch-prices"
                      />
                    </div>
                    <div className="flex items-center justify-between">
                      <div className="space-y-0.5"><Label htmlFor="preview-footer" className="text-sm">Show public footer</Label><p className="text-xs text-muted-foreground">Contact and sitemap</p></div>
                      <Switch id="preview-footer" checked={previewSettings.showFooter} onCheckedChange={(checked) => setPreviewSettings(prev => ({ ...prev, showFooter: checked }))} />
                    </div>
                    <Input aria-label="Showcase contact email" placeholder="Contact email" value={previewSettings.footerContactEmail} onChange={(e) => setPreviewSettings(prev => ({ ...prev, footerContactEmail: e.target.value }))} />
                    <Input aria-label="Showcase Instagram URL" placeholder="Instagram URL" value={previewSettings.footerInstagramUrl} onChange={(e) => setPreviewSettings(prev => ({ ...prev, footerInstagramUrl: e.target.value }))} />
                    <Input aria-label="Showcase Pinterest URL" placeholder="Pinterest URL" value={previewSettings.footerPinterestUrl} onChange={(e) => setPreviewSettings(prev => ({ ...prev, footerPinterestUrl: e.target.value }))} />

                    <div className="flex items-center justify-between">
                      <div className="space-y-0.5">
                        <Label htmlFor="preview-progress" className="text-sm">Show Progress</Label>
                        <p className="text-xs text-muted-foreground">Completion %</p>
                      </div>
                      <Switch
                        id="preview-progress"
                        checked={previewSettings.showProgress}
                        onCheckedChange={(checked) => setPreviewSettings(prev => ({ ...prev, showProgress: checked }))}
                        data-testid="preview-switch-progress"
                      />
                    </div>

                    <div className="flex items-center justify-between">
                      <div className="space-y-0.5">
                        <Label htmlFor="preview-dates" className="text-sm">Show Dates</Label>
                        <p className="text-xs text-muted-foreground">Timeline info</p>
                      </div>
                      <Switch
                        id="preview-dates"
                        checked={previewSettings.showDates}
                        onCheckedChange={(checked) => setPreviewSettings(prev => ({ ...prev, showDates: checked }))}
                        data-testid="preview-switch-dates"
                      />
                    </div>
                  </div>
                </div>

                <Button 
                  onClick={handleSaveSettings}
                  disabled={updateVisibilitySettings.isPending}
                  className="w-full"
                  data-testid="button-save-visibility"
                >
                  {updateVisibilitySettings.isPending ? "Saving..." : "Save Settings"}
                </Button>
              </div>

              <div className="flex-1 overflow-hidden">
                <div className="mb-2 flex items-center gap-2">
                  <Globe className="h-4 w-4 text-muted-foreground" />
                  <h3 className="font-semibold">Public Showcase Preview</h3>
                </div>
                
                <ScrollArea className="h-[calc(90vh-250px)] pr-4">
                  <div className="space-y-4">
                    {publicPhases.length > 0 && (
                      <div>
                        <h4 className="text-sm font-medium mb-2 text-muted-foreground">Public Phases</h4>
                        <div className="space-y-2">
                          {publicPhases.map(phase => (
                            <Card key={phase.id} className="overflow-hidden" data-testid={`preview-phase-${phase.id}`}>
                              <CardHeader className="pb-3">
                                <div className="flex items-start justify-between">
                                  <CardTitle className="text-base">{phase.name}</CardTitle>
                                  <Badge variant="secondary" className="ml-2">
                                    <Globe className="h-3 w-3 mr-1" />
                                    Public
                                  </Badge>
                                </div>
                              </CardHeader>
                              <CardContent className="space-y-2">
                                {phase.description && (
                                  <p className="text-sm text-muted-foreground">{phase.description}</p>
                                )}
                                <div className="flex gap-3 text-sm">
                                  {previewSettings.showPrices && (
                                    <div className="flex items-center gap-1">
                                      <DollarSign className="h-3 w-3" />
                                      <span>${Number(phase.estimatedCost).toLocaleString()}</span>
                                    </div>
                                  )}
                                  {previewSettings.showProgress && (
                                    <div className="flex items-center gap-1">
                                      <TrendingUp className="h-3 w-3" />
                                      <span>{phase.progress}%</span>
                                    </div>
                                  )}
                                  {previewSettings.showDates && phase.startDate && (
                                    <div className="flex items-center gap-1">
                                      <Calendar className="h-3 w-3" />
                                      <span>{new Date(phase.startDate).toLocaleDateString()}</span>
                                    </div>
                                  )}
                                </div>
                              </CardContent>
                            </Card>
                          ))}
                        </div>
                      </div>
                    )}

                    {publicIdeas.length > 0 && (
                      <div>
                        <h4 className="text-sm font-medium mb-2 text-muted-foreground">Public Ideas</h4>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {publicIdeas.map(idea => (
                            <Card key={idea.id} className="overflow-hidden" data-testid={`preview-idea-${idea.id}`}>
                              <CardContent className="p-3">
                                <div className="flex items-start justify-between mb-2">
                                  <h5 className="font-medium text-sm">{idea.title}</h5>
                                  <Badge variant="secondary" className="text-xs">
                                    <Globe className="h-2 w-2 mr-1" />
                                    Public
                                  </Badge>
                                </div>
                                {idea.description && (
                                  <p className="text-xs text-muted-foreground line-clamp-2 mb-2">{idea.description}</p>
                                )}
                                {previewSettings.showPrices && idea.actualCost && (
                                  <div className="flex items-center gap-1 text-xs">
                                    <DollarSign className="h-3 w-3" />
                                    <span>${Number(idea.actualCost).toLocaleString()}</span>
                                  </div>
                                )}
                              </CardContent>
                            </Card>
                          ))}
                        </div>
                      </div>
                    )}

                    {publicPhases.length === 0 && publicIdeas.length === 0 && (
                      <div className="text-center py-12 text-muted-foreground">
                        <Globe className="h-12 w-12 mx-auto mb-3 opacity-50" />
                        <p>No public content yet. Publish items from the Pending Changes tab.</p>
                      </div>
                    )}
                  </div>
                </ScrollArea>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="pending" className="flex-1 overflow-hidden mt-4">
            <ScrollArea className="h-[calc(90vh-200px)]">
              <div className="space-y-6 pr-4">
                {privatePhases.length > 0 && (
                  <div>
                    <h3 className="font-semibold mb-3 flex items-center gap-2">
                      <Lock className="h-4 w-4" />
                      Private Phases ({privatePhases.length})
                    </h3>
                    <div className="space-y-2">
                      {privatePhases.map(phase => (
                        <div 
                          key={phase.id} 
                          className="flex items-center justify-between p-3 border rounded-md"
                          data-testid={`pending-phase-${phase.id}`}
                        >
                          <div className="flex-1">
                            <p className="font-medium">{phase.name}</p>
                            <p className="text-sm text-muted-foreground">{phase.description}</p>
                          </div>
                          <Button
                            size="sm"
                            onClick={() => publishPhase.mutate(phase.id)}
                            disabled={publishPhase.isPending}
                            data-testid={`button-publish-phase-${phase.id}`}
                          >
                            <Globe className="h-3 w-3 mr-1" />
                            {publishPhase.isPending ? "Publishing..." : "Publish"}
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {privateIdeas.length > 0 && (
                  <div>
                    <h3 className="font-semibold mb-3 flex items-center gap-2">
                      <Lock className="h-4 w-4" />
                      Private Ideas ({privateIdeas.length})
                    </h3>
                    <div className="space-y-2">
                      {privateIdeas.map(idea => (
                        <div 
                          key={idea.id} 
                          className="flex items-center justify-between p-3 border rounded-md"
                          data-testid={`pending-idea-${idea.id}`}
                        >
                          <div className="flex-1">
                            <p className="font-medium">{idea.title}</p>
                            <p className="text-sm text-muted-foreground">{idea.description}</p>
                          </div>
                          <Button
                            size="sm"
                            onClick={() => publishIdea.mutate(idea.id)}
                            disabled={publishIdea.isPending}
                            data-testid={`button-publish-idea-${idea.id}`}
                          >
                            <Globe className="h-3 w-3 mr-1" />
                            {publishIdea.isPending ? "Publishing..." : "Publish"}
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {privatePhases.length === 0 && privateIdeas.length === 0 && (
                  <div className="text-center py-12 text-muted-foreground">
                    <Lock className="h-12 w-12 mx-auto mb-3 opacity-50" />
                    <p>No pending changes. All items are published!</p>
                  </div>
                )}
              </div>
            </ScrollArea>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
