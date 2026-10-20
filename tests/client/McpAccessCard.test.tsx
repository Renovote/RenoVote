import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const server = vi.hoisted(() => ({
  features: { mcpAccess: true } as Record<string, unknown>,
  tokens: [] as Array<Record<string, unknown>>,
}));
const apiRequest = vi.hoisted(() => vi.fn());

vi.mock("../../client/src/lib/queryClient", async () => {
  const { QueryClient } = await import("@tanstack/react-query");
  return {
    queryClient: new QueryClient({ defaultOptions: { queries: { retry: false } } }),
    apiRequest,
    getQueryFn: () => async ({ queryKey }: { queryKey: readonly string[] }) => {
      if (queryKey[0] === "/api/entitlements/features") return server.features;
      if (queryKey[0] === "/api/mcp-tokens") return { tokens: server.tokens };
      return null;
    },
  };
});

import { McpAccessCard } from "../../client/src/components/profile/McpAccessCard";
import { queryClient } from "../../client/src/lib/queryClient";

const token = (overrides: Record<string, unknown> = {}) => ({
  id: "t1", name: "Laptop", role: "read_only", prefix: "rvmcp_AbCd", createdAt: "2026-10-01T00:00:00Z",
  expiresAt: "2027-01-01T00:00:00Z", lastUsedAt: null, revokedAt: null, ...overrides,
});

function renderCard(billingUrl?: string) {
  return render(
    <QueryClientProvider client={queryClient}>
      <McpAccessCard billingUrl={billingUrl} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  queryClient.clear();
  apiRequest.mockReset();
  server.features = { mcpAccess: true };
  server.tokens = [];
});

afterEach(() => {
  cleanup();
});

describe("McpAccessCard", () => {
  it("on a plan without MCP access, explains it and points to the plans", async () => {
    server.features = { mcpAccess: false };
    renderCard("https://billing.example.test");
    expect(await screen.findByTestId("card-mcp-access-locked")).toBeInTheDocument();
    expect(screen.getByTestId("link-upgrade-mcp")).toHaveAttribute("href", "https://billing.example.test");
    expect(screen.queryByTestId("button-create-mcp-token")).not.toBeInTheDocument();
  });

  it("shows the server address and an empty state", async () => {
    renderCard();
    expect(await screen.findByTestId("text-no-mcp-tokens")).toBeInTheDocument();
    expect(screen.getByTestId("input-mcp-url")).toHaveValue(`${window.location.origin}/mcp`);
  });

  it("lists active tokens with their access level, never a secret, and hides revoked ones", async () => {
    server.tokens = [token(), token({ id: "t2", name: "Old", revokedAt: "2026-10-02T00:00:00Z" }), token({ id: "t3", name: "Builder", role: "contributor" })];
    renderCard();
    expect(await screen.findByTestId("row-mcp-token-t1")).toHaveTextContent("Laptop");
    expect(screen.getByTestId("row-mcp-token-t1")).toHaveTextContent("Read only");
    expect(screen.getByTestId("row-mcp-token-t3")).toHaveTextContent("Contributor");
    expect(screen.queryByTestId("row-mcp-token-t2")).not.toBeInTheDocument();
  });

  it("creates a token and shows the secret and setup command once", async () => {
    apiRequest.mockResolvedValue({ json: async () => ({ secret: "rvmcp_secretvalue" }) });
    renderCard();
    fireEvent.click(await screen.findByTestId("button-create-mcp-token"));
    const name = await screen.findByTestId("input-mcp-token-name");
    expect(screen.getByTestId("button-submit-mcp-token")).toBeDisabled();
    await userEvent.type(name, "Claude Code");
    fireEvent.click(screen.getByTestId("button-submit-mcp-token"));

    await waitFor(() => expect(apiRequest).toHaveBeenCalledWith("POST", "/api/mcp-tokens", { name: "Claude Code", role: "read_only", expiresInDays: 90 }));
    expect(await screen.findByTestId("input-mcp-secret")).toHaveValue("rvmcp_secretvalue");
    expect(screen.getByTestId("text-mcp-setup")).toHaveValue(
      `claude mcp add --transport http renovote ${window.location.origin}/mcp --header "Authorization: Bearer rvmcp_secretvalue"`,
    );

    fireEvent.click(screen.getByTestId("button-mcp-done"));
    await waitFor(() => expect(screen.queryByTestId("input-mcp-secret")).not.toBeInTheDocument());
  });

  it("asks before revoking, then revokes", async () => {
    server.tokens = [token()];
    apiRequest.mockResolvedValue({ json: async () => ({ success: true }) });
    renderCard();
    fireEvent.click(await screen.findByTestId("button-revoke-mcp-token-t1"));
    expect(apiRequest).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByTestId("button-confirm-revoke-mcp-token"));
    await waitFor(() => expect(apiRequest).toHaveBeenCalledWith("DELETE", "/api/mcp-tokens/t1"));
  });
});
