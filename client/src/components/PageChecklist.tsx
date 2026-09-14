import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { TodoItem, TodoList } from "@/components/TodoList";
import { cn } from "@/lib/utils";

export interface PageChecklistProps {
  /**
   * Short description describing the page's primary purpose.
   */
  intent: string;
  /**
   * Items describing gaps, bugs, or enhancements that still need to be addressed for this page.
   */
  items: TodoItem[];
  /**
   * Optional title rendered above the todo list. Defaults to "Page TODOs".
   */
  todoTitle?: string;
  /**
   * Optional className overrides applied to the root wrapper.
   */
  className?: string;
}

export function PageChecklist({ intent, items, todoTitle = "Page TODOs", className }: PageChecklistProps) {
  // Contributor notes are opt-in; they should never precede a user's project.
  if (!import.meta.env.DEV || new URLSearchParams(window.location.search).get('devNotes') !== '1') return null;
  return (
    <div className={cn("space-y-4", className)} data-testid="page-checklist">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-lg font-semibold">Page intent</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">{intent}</p>
        </CardContent>
      </Card>
      <TodoList title={todoTitle} initialItems={items} emptyStateMessage="Everything accounted for!" />
    </div>
  );
}
