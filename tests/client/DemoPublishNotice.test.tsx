import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEMO_PUBLISHED_TOAST, DEMO_PUBLISH_BODY, DEMO_PUBLISH_TITLE, DemoPublishNotice } from "@/components/DemoPublishNotice";

const auth = { features: { demo: false } };
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => auth }));
vi.mock("@/pages/LandingPage", () => ({ default: () => <div data-testid="landing-stub" /> }));
const toast = vi.fn();
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));
vi.mock("@/lib/showcaseCache", () => ({ refreshPublishedShowcase: vi.fn(async () => {}) }));
const apiRequest = vi.fn();
vi.mock("@/lib/queryClient", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/queryClient")>()), apiRequest: (...args: unknown[]) => apiRequest(...args) }));

import { PublishDialog } from "@/components/PublishDialog";
import { PublishPreviewDialog } from "@/components/PublishPreviewDialog";

function wrap(node: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, queryFn: async () => ({ totalChanges: 2 }) } } });
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
}

beforeEach(() => {
  auth.features.demo = false;
  toast.mockReset();
  apiRequest.mockReset().mockResolvedValue(new Response("{}", { status: 200 }));
});

describe("the demo's publish notice", () => {
  it("says the public showcase is fixed and what publishing does instead", () => {
    render(<DemoPublishNotice />);
    expect(screen.getByTestId("demo-publish-notice").textContent).toContain(DEMO_PUBLISH_TITLE);
    expect(DEMO_PUBLISH_TITLE).toMatch(/won't update the public showcase/i);
    expect(DEMO_PUBLISH_BODY).toMatch(/only affects your own copy/i);
  });
});

describe("Publish Changes", () => {
  it("warns a demo visitor before they publish", async () => {
    auth.features.demo = true;
    wrap(<PublishDialog projectId="p1" open onOpenChange={() => {}} />);
    expect(await screen.findByTestId("demo-publish-notice")).toBeTruthy();
  });

  it("says nothing of the kind in a real workspace", async () => {
    wrap(<PublishDialog projectId="p1" open onOpenChange={() => {}} />);
    await screen.findByTestId("dialog-publish");
    expect(screen.queryByTestId("demo-publish-notice")).toBeNull();
  });

  it("does not tell a demo visitor their changes went live on the public showcase", async () => {
    auth.features.demo = true;
    wrap(<PublishDialog projectId="p1" open onOpenChange={() => {}} />);
    await userEvent.click(await screen.findByTestId("button-publish"));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(toast).toHaveBeenCalledWith(DEMO_PUBLISHED_TOAST);
    expect(JSON.stringify(toast.mock.calls)).not.toMatch(/live on the public showcase/i);
  });

  it("still says it in a real workspace", async () => {
    wrap(<PublishDialog projectId="p1" open onOpenChange={() => {}} />);
    await userEvent.click(await screen.findByTestId("button-publish"));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(toast).toHaveBeenCalledWith({ title: "Published successfully", description: "Your changes are now live on the public showcase." });
  });
});

describe("Publish Management", () => {
  async function openIt() {
    wrap(<PublishPreviewDialog projectId="p1" phases={[]} ideas={[]} />);
    await userEvent.click(screen.getByTestId("button-open-publish-preview"));
  }

  it("warns a demo visitor", async () => {
    auth.features.demo = true;
    await openIt();
    expect(await screen.findByTestId("demo-publish-notice")).toBeTruthy();
  });

  it("says nothing of the kind in a real workspace", async () => {
    await openIt();
    await screen.findByText("Publish Management");
    expect(screen.queryByTestId("demo-publish-notice")).toBeNull();
  });
});
