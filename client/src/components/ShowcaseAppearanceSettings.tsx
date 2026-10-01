import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import type { Project } from "@contracts/models";
import type { ShowcaseTheme } from "@contracts/showcase";
import { useShowcaseFeatures } from "@/hooks/useShowcaseFeatures";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

const defaultTheme: ShowcaseTheme = { palette: "forest", font: "editorial" };
export function ShowcaseAppearanceSettings({ project }: { project?: Project }) {
  const { data: features, isLoading } = useShowcaseFeatures();
  const [theme, setTheme] = useState<ShowcaseTheme>(project?.showcaseCopy?.theme ?? defaultTheme);
  const { toast } = useToast();
  useEffect(() => { setTheme(project?.showcaseCopy?.theme ?? defaultTheme); }, [project?.id, project?.showcaseCopy?.theme]);
  const save = useMutation({
    mutationFn: (value: ShowcaseTheme | null) => apiRequest("PATCH", `/api/projects/${project?.id}`, { showcaseCopy: { theme: value } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["/api/projects", project?.id] });
      toast({ title: "Showcase appearance saved", description: project?.autoPublish ? "Your changes are live." : "Publish when you're ready to share your new look." });
    },
    onError: (error: Error) => toast({ title: "Could not save appearance", description: error.message, variant: "destructive" }),
  });
  if (isLoading || !features) return null;
  if (!features.showcasePersonalization) return <div className="flex flex-col gap-2"><h4 className="font-medium">Make it yours</h4><p className="text-sm text-muted-foreground">Showcase fonts, color palettes, and post-it notes are included with Plus and higher plans. Your stories are available on every plan.</p><Button variant="outline" size="sm" asChild><a href="/billing">View plan</a></Button></div>;
  return <div className="flex flex-col gap-4">
    <div><h4 className="font-medium">Make it yours</h4><p className="text-sm text-muted-foreground">A little personality for this project's showcase. Pick a palette and a font pairing; your workspace stays familiar.</p></div>
    <FieldGroup className="gap-4">
      <Field><FieldLabel>Color palette</FieldLabel>
        <ToggleGroup type="single" variant="outline" value={theme.palette} aria-label="Showcase color palette" className="flex-wrap justify-start" disabled={save.isPending} onValueChange={value => value && setTheme({ ...theme, palette: value as ShowcaseTheme["palette"] })}>
          <ToggleGroupItem value="forest">Forest</ToggleGroupItem><ToggleGroupItem value="clay">Clay</ToggleGroupItem><ToggleGroupItem value="ocean">Ocean</ToggleGroupItem><ToggleGroupItem value="plum">Plum</ToggleGroupItem>
        </ToggleGroup>
      </Field>
      <Field><FieldLabel>Font pairing</FieldLabel>
        <ToggleGroup type="single" variant="outline" value={theme.font} aria-label="Showcase font pairing" className="flex-wrap justify-start" disabled={save.isPending} onValueChange={value => value && setTheme({ ...theme, font: value as ShowcaseTheme["font"] })}>
          <ToggleGroupItem value="editorial">Editorial</ToggleGroupItem><ToggleGroupItem value="modern">Modern</ToggleGroupItem><ToggleGroupItem value="classic">Classic</ToggleGroupItem>
        </ToggleGroup>
      </Field>
    </FieldGroup>
    <div className="showcase-personalized showcase-theme-sample rounded-lg border bg-background p-5 text-foreground" data-showcase-palette={theme.palette} data-showcase-font={theme.font} aria-label="Appearance preview">
      <p className="text-xs uppercase tracking-widest text-primary">A home in the making</p>
      <h3 className="mt-2 text-2xl">The details make it yours.</h3>
      <p className="mt-3 text-sm leading-relaxed">Warm memories, thoughtful choices, and a story worth sharing.</p>
      <span className="mt-4 inline-block rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground">Your showcase</span>
    </div>
    <div className="flex flex-wrap gap-2"><Button disabled={!project || save.isPending} onClick={() => save.mutate(theme)}>Save appearance</Button><Button variant="outline" disabled={!project || save.isPending} onClick={() => { setTheme(defaultTheme); save.mutate(null); }}>Reset appearance</Button></div>
    <p className="text-xs text-muted-foreground">Add post-it notes from Edit showcase. Fonts and colors follow the same save and publish flow as your stories.</p>
  </div>;
}
