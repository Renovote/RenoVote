import { render } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { expect, test, vi } from "vitest";
import { queryClient } from "@/lib/queryClient";
import { PhaseCard } from "@/components/PhaseCard";
import type { Phase } from "@contracts/models";

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "u", preferredCurrency: "USD" }, isAuthenticated: true }) }));

// SQLite-backed APIs return boolean flags as 0/1, so `flag && <Badge />` used to print a literal "0".
const phase = (isArchived: unknown) => ({ id: "ph", projectId: "p", name: "Demo", isPublic: false, isArchived }) as unknown as Phase;
const renderPhase = (isArchived: unknown) => render(<QueryClientProvider client={queryClient}><PhaseCard phase={phase(isArchived)} /></QueryClientProvider>);

test("phase card renders no stray 0 for a numeric 0 archive flag", () => {
  const { queryByText, queryByTestId } = renderPhase(0);
  expect(queryByTestId("badge-archived-phase")).not.toBeInTheDocument();
  expect(queryByText("0")).not.toBeInTheDocument();
});

test("phase card shows the archived badge for a numeric 1 archive flag", () => {
  expect(renderPhase(1).getByTestId("badge-archived-phase")).toHaveTextContent("Archived");
});
