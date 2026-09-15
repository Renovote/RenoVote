import { motion, useScroll, useTransform } from "framer-motion";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { groupTimelineDates } from "@/lib/timelineGrouping";

export interface ShowcaseTimelineEntry {
  title: string;
  date?: string | null;
  dateTime?: string | null;
  isPending?: boolean;
  isFuture?: boolean;
  content: ReactNode;
}

/** Scroll-linked timeline for published showcase milestones. */
export function ShowcaseTimeline({ data }: { data: ShowcaseTimelineEntry[] }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  const [upcomingBounds, setUpcomingBounds] = useState<{ top: number; height: number } | null>(null);
  const { scrollYProgress } = useScroll({ target: containerRef, offset: ["start 15%", "end 55%"] });
  const heightTransform = useTransform(scrollYProgress, [0, 1], [0, height]);
  const opacityTransform = useTransform(scrollYProgress, [0, 0.1], [0, 1]);
  const upcomingSignature = data.map(item => item.isFuture ? "1" : "0").join("");
  const groupedDates = groupTimelineDates(data.map(item => item.dateTime));
  const groups = data.reduce<Array<{ label: string | null; entries: Array<{ item: ShowcaseTimelineEntry; index: number }> }>>((result, item, index) => {
    const label = groupedDates.labels[index] ?? item.date ?? null;
    const current = result[result.length - 1];
    if (current && current.label === label) current.entries.push({ item, index });
    else result.push({ label, entries: [{ item, index }] });
    return result;
  }, []);

  useEffect(() => {
    if (!contentRef.current) return;
    const update = () => {
      const content = contentRef.current;
      if (!content) return;
      const contentRect = content.getBoundingClientRect();
      setHeight(contentRect.height);

      const futureEntries = Array.from(content.querySelectorAll<HTMLElement>('article[data-future="true"]'));
      if (!futureEntries.length) {
        setUpcomingBounds(null);
        return;
      }

      const entryRects = futureEntries.map(entry => entry.getBoundingClientRect());
      const top = Math.min(...entryRects.map(rect => rect.top)) - contentRect.top;
      const bottom = Math.max(...entryRects.map(rect => rect.bottom)) - contentRect.top;
      setUpcomingBounds({ top, height: bottom - top });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(contentRef.current);
    return () => observer.disconnect();
  }, [data.length, upcomingSignature]);

  return (
    <div ref={containerRef} className="showcase-timeline relative" style={{ position: "relative" }}>
      <div ref={contentRef} className="relative mx-auto max-w-5xl pb-8">
        {groups.map((group, groupIndex) => (
          <section className="showcase-timeline-group" key={`${group.label ?? "undated"}-${groupIndex}`}>
            {group.label && <time className="showcase-timeline-date" dateTime={group.entries[0].item.dateTime ?? undefined}>{group.label}</time>}
            <div className="showcase-timeline-group-entries">
              {group.entries.map(({ item, index }) => (
                <article
                  key={`${item.title}-${index}`}
                  className="relative pb-12 last:pb-0"
                  data-pending={item.isPending || undefined}
                  data-future={item.isFuture || undefined}
                >
                  <div className="showcase-timeline-marker" aria-hidden="true" />
                  <div className="showcase-timeline-content min-w-0 pt-1">
                    <h3 className="mb-4 text-xl font-semibold text-foreground">{item.title}</h3>
                    {item.content}
                  </div>
                </article>
              ))}
            </div>
          </section>
        ))}
        {upcomingBounds && (
          <div className="showcase-timeline-upcoming" style={upcomingBounds} aria-hidden="true">
            <div className="showcase-timeline-upcoming-pattern">
              {Array.from({ length: Math.max(3, Math.ceil(upcomingBounds.height / 112) + 2) }, (_, rowIndex) => (
                <div className="showcase-timeline-upcoming-band" key={rowIndex}>
                  {Array.from({ length: 8 }, (_, wordIndex) => <span key={wordIndex}>Upcoming</span>)}
                </div>
              ))}
            </div>
          </div>
        )}
        <div className="showcase-timeline-track" style={{ height }} aria-hidden="true">
          <motion.div style={{ height: heightTransform, opacity: opacityTransform }} className="showcase-timeline-progress" />
          <motion.div style={{ top: heightTransform, opacity: opacityTransform }} className="showcase-timeline-scroll-dot" />
        </div>
      </div>
    </div>
  );
}
