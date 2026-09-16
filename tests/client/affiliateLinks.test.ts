import { describe, expect, it } from "vitest";
import { isAffiliateLink } from "../../client/src/lib/affiliateLinks";

describe("affiliate link detection", () => {
  it("detects Amazon affiliate tags without altering the link", () => {
    const url = "https://www.amazon.com/dp/B000123456?tag=owner-20";
    expect(isAffiliateLink(url)).toBe(true);
    expect(url).toContain("tag=owner-20");
  });
  it("detects affiliate network wrappers", () => {
    expect(isAffiliateLink("https://www.awin1.com/cread.php?awinmid=123&awinaffid=456&ued=https%3A%2F%2Fexample.com%2Fproduct")).toBe(true);
  });
  it("does not mistake ordinary analytics for an affiliate link", () => {
    expect(isAffiliateLink("https://example.com/product?utm_source=newsletter")).toBe(false);
    expect(isAffiliateLink("invalid")).toBe(false);
  });
});
