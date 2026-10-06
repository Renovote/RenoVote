import { describe, expect, it } from "vitest";
import { isAffiliateLink, stripAffiliate } from "../../contracts/affiliate-links";

describe("stripAffiliate", () => {
  it("removes the Amazon Associates tag and link-building extras, keeping the rest", () => {
    expect(stripAffiliate("https://www.amazon.com/dp/B000123456?tag=owner-20&th=1&linkCode=ll1&linkId=abc&ascsubtag=x#reviews")).toBe(
      "https://www.amazon.com/dp/B000123456?th=1#reviews",
    );
    expect(stripAffiliate("https://www.amazon.co.uk/dp/B0?TAG=owner-21")).toBe("https://www.amazon.co.uk/dp/B0");
  });

  it("removes commission parameters on any site but leaves ordinary ones", () => {
    expect(stripAffiliate("https://shop.example/p/9?aff=77&color=red&irclickid=zz&cjevent=1&awc=2")).toBe("https://shop.example/p/9?color=red");
    expect(stripAffiliate("https://shop.example/p/9?utm_source=newsletter&sort=price")).toBe("https://shop.example/p/9?utm_source=newsletter&sort=price");
  });

  it("only treats ?tag as affiliate on Amazon", () => {
    expect(stripAffiliate("https://shop.example/blog?tag=blue")).toBe("https://shop.example/blog?tag=blue");
    expect(isAffiliateLink("https://shop.example/blog?tag=blue")).toBe(false);
    expect(isAffiliateLink("https://www.amazon.com/dp/B0?tag=owner-20")).toBe(true);
  });

  it("replaces a network redirect with the product page it points to", () => {
    expect(stripAffiliate("https://www.awin1.com/cread.php?awinmid=123&awinaffid=456&ued=https%3A%2F%2Fexample.com%2Fproduct")).toBe("https://example.com/product");
    expect(stripAffiliate("https://click.linksynergy.com/deeplink?id=abc&mid=1&murl=https%3A%2F%2Fshop.example%2Fp%2F9")).toBe("https://shop.example/p/9");
  });

  it("strips credit that is still on the product page after unwrapping", () => {
    const wrapped = `https://www.awin1.com/cread.php?awinmid=1&awinaffid=2&ued=${encodeURIComponent("https://www.amazon.com/dp/B0?tag=owner-20&th=1")}`;
    expect(stripAffiliate(wrapped)).toBe("https://www.amazon.com/dp/B0?th=1");
  });

  it("hands back anything it can't or needn't change exactly as given", () => {
    for (const value of ["#", "", "not a url", "mailto:a@b.co", "javascript:alert(1)", "https://example.com/plain", "https://example.com/p?a=1&b=2"]) {
      expect(stripAffiliate(value)).toBe(value);
    }
  });

  it("leaves nothing for the detector to find once stripped", () => {
    for (const link of [
      "https://www.amazon.com/dp/B0?tag=owner-20",
      "https://shop.example/p?aff=1",
      "https://www.awin1.com/cread.php?awinmid=123&awinaffid=456&ued=https%3A%2F%2Fexample.com%2Fproduct",
    ]) {
      expect(isAffiliateLink(link)).toBe(true);
      expect(isAffiliateLink(stripAffiliate(link))).toBe(false);
    }
  });
});
