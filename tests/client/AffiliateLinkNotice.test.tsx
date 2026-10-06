import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AffiliateLinkNotice } from "../../client/src/components/AffiliateLinkNotice";

afterEach(cleanup);
const affiliate = "https://www.amazon.com/dp/B0?tag=owner-20";

describe("affiliate link notice in the item editor", () => {
  it("tells free-plan owners the tracking is removed publicly but their saved link isn't changed", () => {
    render(<AffiliateLinkNotice url={affiliate} control="renovote" />);
    const text = screen.getByTestId("affiliate-link-notice").textContent ?? "";
    expect(text).toMatch(/your affiliate tracking is removed from product links on your public showcase/i);
    expect(text).toMatch(/plain product link, or a RenoVote partner link/i);
    expect(text).toMatch(/saved link isn't changed/i);
    expect(text).toMatch(/upgrading brings your own affiliate links back/i);
  });

  it("tells paid owners visitors will be told they may earn commissions", () => {
    render(<AffiliateLinkNotice url={affiliate} control="creator" />);
    expect(screen.getByTestId("affiliate-link-notice").textContent).toMatch(/may earn commissions/i);
  });

  it("tells free-plan owners about every product link, not only affiliate ones, because any product may get a RenoVote partner link", () => {
    render(<AffiliateLinkNotice url="https://shop.example/p/9?utm_source=x" control="renovote" />);
    const text = screen.getByTestId("affiliate-link-notice").textContent ?? "";
    expect(text).toMatch(/may be sent to a RenoVote partner link for this product/i);
    expect(text).toMatch(/saved link isn't changed/i);
    expect(text).not.toMatch(/affiliate tracking is removed/i); // nothing of theirs is being removed
  });

  it("says nothing about ordinary links on paid plans", () => {
    render(<AffiliateLinkNotice url="https://shop.example/p/9?utm_source=x" control="creator" />);
    expect(screen.queryByTestId("affiliate-link-notice")).toBeNull();
  });

  it("says nothing for empty or non-web fields, or before the plan is known", () => {
    const { rerender } = render(<AffiliateLinkNotice url="" control="renovote" />);
    expect(screen.queryByTestId("affiliate-link-notice")).toBeNull();
    rerender(<AffiliateLinkNotice url="#" control="renovote" />);
    expect(screen.queryByTestId("affiliate-link-notice")).toBeNull();
    rerender(<AffiliateLinkNotice url="not a link" control="renovote" />);
    expect(screen.queryByTestId("affiliate-link-notice")).toBeNull();
    rerender(<AffiliateLinkNotice url={affiliate} control={undefined} />);
    expect(screen.queryByTestId("affiliate-link-notice")).toBeNull();
  });
});
