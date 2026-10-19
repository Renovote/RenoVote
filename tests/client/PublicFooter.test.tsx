import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PublicFooter } from "@/components/PublicFooter";

describe("PublicFooter credit", () => {
  it("links back to renovote.com when the credit is on", () => {
    render(<PublicFooter showRenovoteCredit />);
    expect(screen.getByRole("link", { name: "RenoVote" }).getAttribute("href")).toBe("https://renovote.com");
  });

  it("keeps the credit when only the footer is hidden", () => {
    render(<PublicFooter showRenovoteCredit settings={{ showFooterPublic: false }} />);
    expect(screen.getByRole("link", { name: "RenoVote" })).toBeTruthy();
    expect(screen.queryByText("Public projects")).toBeNull();
  });

  it("shows nothing at all when the footer is hidden and the credit is off", () => {
    const { container } = render(<PublicFooter showRenovoteCredit={false} settings={{ showFooterPublic: false }} />);
    expect(container.innerHTML).toBe("");
  });

  it("shows no credit when it is off", () => {
    render(<PublicFooter showRenovoteCredit={false} />);
    expect(screen.queryByRole("link", { name: "RenoVote" })).toBeNull();
    expect(screen.queryByText(/Powered by/)).toBeNull();
  });
});
