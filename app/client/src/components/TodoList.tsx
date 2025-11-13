import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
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

const createItem = (label: string): TodoItem => ({
  id: typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
  label,
  completed: false,
});

export function TodoList({
  title = "To-do",
  initialItems = [],
  onItemsChange,
  placeholder = "Add a task...",
  emptyStateMessage = "Nothing to do yet!",
}: TodoListProps) {
  const [items, setItems] = useState<TodoItem[]>(() => initialItems);
  const [draftLabel, setDraftLabel] = useState("");

  useEffect(() => {
    setItems(initialItems);
  }, [initialItems]);

  const completedCount = useMemo(() => items.filter((item) => item.completed).length, [items]);

  const updateItems = useCallback(
    (nextItems: TodoItem[]) => {
      setItems(nextItems);
      onItemsChange?.(nextItems);
    },
    [onItemsChange]
  );

  const handleAddItem = useCallback(
    (event?: FormEvent<HTMLFormElement>) => {
      event?.preventDefault();

      const label = draftLabel.trim();
      if (!label) {
        return;
      }

      const nextItems = [...items, createItem(label)];
      updateItems(nextItems);
      setDraftLabel("");
    },
    [draftLabel, items, updateItems]
  );

  const handleToggleItem = useCallback(
    (id: string, checked: boolean) => {
      const nextItems = items.map((item) =>
        item.id === id
          ? {
              ...item,
              completed: checked,
            }
          : item
      );

      updateItems(nextItems);
    },
    [items, updateItems]
  );

  const handleRemoveItem = useCallback(
    (id: string) => {
      const nextItems = items.filter((item) => item.id !== id);
      updateItems(nextItems);
    },
    [items, updateItems]
  );

  return (
    <Card className="space-y-4">
      {title ? (
        <CardHeader className="pb-0">
          <CardTitle className="text-lg font-semibold">{title}</CardTitle>
          <p className="text-sm text-muted-foreground">
            {completedCount} of {items.length} completed
          </p>
        </CardHeader>
      ) : null}

      <CardContent className={cn("space-y-4", title ? "pt-4" : undefined)}>
        <form onSubmit={handleAddItem} className="flex w-full items-center gap-2">
          <Input
            value={draftLabel}
            onChange={(event) => setDraftLabel(event.target.value)}
            placeholder={placeholder}
            aria-label="Add a todo item"
          />
          <Button type="submit" disabled={!draftLabel.trim()}>
            <Plus className="mr-2 h-4 w-4" />
            Add
          </Button>
        </form>

        <div className="space-y-3">
          {items.length === 0 ? (
            <p className="text-sm text-muted-foreground">{emptyStateMessage}</p>
          ) : (
            items.map((item) => (
              <div
                key={item.id}
                className="flex items-center gap-3 rounded-lg border border-dashed border-border bg-background px-3 py-2"
              >
                <Checkbox
                  checked={item.completed}
                  onCheckedChange={(checked) => handleToggleItem(item.id, Boolean(checked))}
                  aria-label={item.completed ? `Mark ${item.label} as incomplete` : `Mark ${item.label} as complete`}
                />
                <span
                  className={cn(
                    "flex-1 text-sm",
                    item.completed ? "text-muted-foreground line-through" : "text-foreground"
                  )}
                >
                  {item.label}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-muted-foreground hover:text-destructive"
                  onClick={() => handleRemoveItem(item.id)}
                  aria-label={`Remove ${item.label}`}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export default TodoList;
