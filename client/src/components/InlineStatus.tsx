import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function InlineStatus({ label, value, options, disabled, onChange, testId }: {
  label: string; value: string; options: { value: string; label: string }[];
  disabled?: boolean; onChange: (value: string) => void; testId?: string;
}) {
  const [open, setOpen] = useState(false);
  if (!open) return <button type="button" className="project-inline-value inline-choice" aria-label={`Change ${label.toLowerCase()}`} disabled={disabled} onClick={() => setOpen(true)} data-testid={testId}>
    <Badge variant={value === "approved" || value === "completed" ? "default" : "secondary"}>{options.find(option => option.value === value)?.label ?? value}</Badge>
  </button>;
  return <Select open onOpenChange={setOpen} value={value} onValueChange={value => { onChange(value); setOpen(false); }}>
    <SelectTrigger aria-label={label} className="h-8 w-auto px-2 py-1 text-sm"><SelectValue /></SelectTrigger>
    <SelectContent>{options.map(option => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
  </Select>;
}
