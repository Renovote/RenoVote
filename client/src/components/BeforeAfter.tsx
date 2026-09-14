import { useState } from "react";

/** A native range keeps the comparison usable with touch, keyboard, and screen readers. */
export function BeforeAfter({
  before,
  after,
  beforeAlt,
  afterAlt,
}: {
  before: string;
  after: string;
  beforeAlt: string;
  afterAlt: string;
}) {
  const [position, setPosition] = useState(50);
  return (
    <figure className="comparison">
      <div className="comparison-images">
        <img src={after} alt={`After: ${afterAlt}`} />
        <img
          src={before}
          alt={`Before: ${beforeAlt}`}
          style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
        />
        <span className="comparison-label before">Before</span>
        <span className="comparison-label after">After</span>
        <div
          className="comparison-divider"
          style={{ left: `${position}%` }}
          aria-hidden="true"
        >
          <span>↔</span>
        </div>
        <input
          type="range"
          min="0"
          max="100"
          value={position}
          onChange={(event) => setPosition(Number(event.target.value))}
          aria-label="Before and after reveal"
          aria-valuetext={`${position}% before photo visible`}
        />
      </div>
      <figcaption>
        Drag to compare · Use arrow keys for a closer look
      </figcaption>
    </figure>
  );
}
