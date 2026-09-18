import { render, screen, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { FeaturedItem } from "../../contracts/models";
import { FeaturedItemCard } from "../../client/src/components/FeaturedItemCard";

afterEach(cleanup);

describe("featured product links", () => {
  const item = { id: "demo-product", name: "Demo product", sourceUrl: "#" } as FeaturedItem;

  it.each([false, true])("prevents navigation for placeholder links (compact=%s)", (compact) => {
    render(<FeaturedItemCard item={item} compact={compact} />);
    const link = screen.getByRole("link");
    expect(link.getAttribute("href")).toBe("#");
    expect(link.getAttribute("target")).toBeNull();
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    link.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
  });

  it("preserves normal external product navigation", () => {
    render(<FeaturedItemCard item={{ ...item, sourceUrl: "https://example.com/product" }} />);
    expect(screen.getByRole("link").getAttribute("target")).toBe("_blank");
    expect(screen.getByRole("link").getAttribute("href")).toBe("https://example.com/product");
  });

  it("discloses RenoVote demo affiliate placeholders without navigating", () => {
    render(<FeaturedItemCard item={{ ...item, renovoteAffiliate: true }} />);
    expect(screen.getByText(/RenoVote may earn commissions/i)).toBeInTheDocument();
    const link = screen.getByRole("link");
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    link.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
  });
});
