import { cleanup, render } from "@testing-library/react";
import { Router } from "wouter";
import { afterEach, describe, expect, it } from "vitest";
import { RenoVoteBrand } from "../../client/src/components/RenoVoteBrand";

afterEach(cleanup);

describe("brand logo", () => {
  it("is bundled with the app instead of fetched from a /brand/ path the server may not serve", () => {
    const { container } = render(
      <Router>
        <RenoVoteBrand />
      </Router>,
    );
    const sources = [...container.querySelectorAll("img")].map((img) => img.getAttribute("src") ?? "");
    expect(sources).toHaveLength(2);
    for (const source of sources) {
      expect(source).not.toBe("");
      expect(source).not.toMatch(/^\/brand\//);
    }
  });
});
