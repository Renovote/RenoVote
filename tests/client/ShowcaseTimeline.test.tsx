import { render } from "@testing-library/react";
import { expect, test } from "vitest";
import { ShowcaseTimeline } from "../../client/src/components/ShowcaseTimeline";

test("keeps pending and future timeline states independent", () => {
  const { container } = render(
    <ShowcaseTimeline
      data={[
        { title: "Pending today", isPending: true, content: <p>Pending work</p> },
        { title: "Scheduled work", isFuture: true, content: <p>Future work</p> },
        { title: "Scheduled pending work", isPending: true, isFuture: true, content: <p>Both states</p> },
      ]}
    />,
  );

  const entries = container.querySelectorAll(".showcase-timeline article");
  expect(entries).toHaveLength(3);
  expect(entries[0]).toHaveAttribute("data-pending", "true");
  expect(entries[0]).not.toHaveAttribute("data-future");
  expect(entries[1]).toHaveAttribute("data-future", "true");
  expect(entries[1]).not.toHaveAttribute("data-pending");
  expect(entries[2]).toHaveAttribute("data-pending", "true");
  expect(entries[2]).toHaveAttribute("data-future", "true");
  expect(container.querySelectorAll(".showcase-timeline-upcoming")).toHaveLength(1);
  expect(container.querySelectorAll(".showcase-timeline-upcoming-band").length).toBeGreaterThan(1);
  expect(container.querySelector(".showcase-timeline-upcoming-band span")).toHaveTextContent("Upcoming");
});
