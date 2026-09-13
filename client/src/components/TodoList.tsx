import { useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export type TodoItem = {
  id: string;
  label: string;
  completed: boolean;
};

export type TodoListProps = {
  /**
   * Optional heading rendered above the todo list.
   */
  title?: string;
  /**
   * Initial set of todo items. Useful when the list is persisted elsewhere.
   */
  initialItems?: TodoItem[];
  /**
   * Callback fired whenever the todo items change.
   */
  onItemsChange?: (items: TodoItem[]) => void;
  /**
   * Placeholder text displayed in the add-item input.
   */
  placeholder?: string;
  /**
   * Text rendered when the todo list is empty.
   */
  emptyStateMessage?: string;
};

export function TodoList({
  title = "To-do",
  initialItems = [],
  onItemsChange: _onItemsChange,
  placeholder: _placeholder = "Add a task...",
  emptyStateMessage = "Nothing to do yet!",
}: TodoListProps) {
  const items = initialItems;
  const completedCount = useMemo(() => items.filter((item) => item.completed).length, [items]);

  return (
    <Card>
      {title ? (
        <CardHeader className="pb-0">
          <CardTitle className="text-lg font-semibold">{title}</CardTitle>
          <p className="text-sm text-muted-foreground">
            {completedCount} of {items.length} completed
          </p>
        </CardHeader>
      ) : null}

      <CardContent className={cn("space-y-3", title ? "pt-4" : undefined)}>
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{emptyStateMessage}</p>
        ) : (
          items.map((item) => (
            <div
              key={item.id}
              className="flex items-center gap-3 rounded-lg border border-dashed border-border bg-background px-3 py-2"
            >
              <span
                className={cn(
                  "flex-1 text-sm",
                  item.completed ? "text-muted-foreground line-through" : "text-foreground"
                )}
              >
                {item.label}
              </span>
              {item.completed ? (
                <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">done</span>
              ) : null}
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}

export default TodoList;
