import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Tags } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { Category } from "@contracts/models";

interface IdeaCategoryPickerProps {
  ideaId: string;
  projectId: string;
  categoryIds: string[];
}

/** Assign an idea to any number of project categories, or create a new one on the spot. */
export function IdeaCategoryPicker({ ideaId, projectId, categoryIds }: IdeaCategoryPickerProps) {
  const { toast } = useToast();
  const [newName, setNewName] = useState("");
  const { data: categories = [] } = useQuery<Category[]>({
    queryKey: ["/api/projects", projectId, "categories"],
    enabled: !!projectId,
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "ideas"] });
    queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "categories"] });
  };
  const onError = () => toast({ variant: "destructive", title: "Couldn't update categories", description: "Please try again." });

  const assign = useMutation({
    mutationFn: async (next: string[]) => apiRequest("PUT", `/api/ideas/${ideaId}/categories`, { categoryIds: next }),
    onSuccess: refresh,
    onError,
  });

  const create = useMutation({
    mutationFn: async (name: string) => {
      const response = await apiRequest("POST", `/api/projects/${projectId}/categories`, { name });
      const created = (await response.json()) as Category;
      await apiRequest("PUT", `/api/ideas/${ideaId}/categories`, { categoryIds: [...categoryIds, created.id] });
    },
    onSuccess: () => {
      setNewName("");
      refresh();
    },
    onError,
  });

  const toggle = (id: string, checked: boolean) =>
    assign.mutate(checked ? [...new Set([...categoryIds, id])] : categoryIds.filter((existing) => existing !== id));
  const busy = assign.isPending || create.isPending;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className="h-8 gap-1 px-2" data-testid={`button-categories-${ideaId}`}>
          <Tags className="h-4 w-4" aria-hidden="true" />
          {categoryIds.length > 0 ? `Categories (${categoryIds.length})` : "Categories"}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-3" align="start">
        {categories.length === 0 ? (
          <p className="mb-2 text-sm text-muted-foreground">No categories yet. Add one to group ideas.</p>
        ) : (
          <ul className="mb-2 max-h-48 space-y-1 overflow-y-auto" aria-label="Categories">
            {categories.map((category) => (
              <li key={category.id}>
                <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                  <Checkbox
                    checked={categoryIds.includes(category.id)}
                    disabled={busy}
                    onCheckedChange={(checked) => toggle(category.id, checked === true)}
                  />
                  {category.name}
                </label>
              </li>
            ))}
          </ul>
        )}
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (newName.trim()) create.mutate(newName.trim());
          }}
        >
          <Input
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
            placeholder="New category"
            aria-label="New category name"
            maxLength={100}
            className="h-11"
          />
          <Button type="submit" className="h-11" disabled={busy || !newName.trim()}>Add</Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
