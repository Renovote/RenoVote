import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Badge } from "@/components/ui/badge";
import { resolveAssetUrl } from "@/lib/assetUrls";
import { cn } from "@/lib/utils";
import { MediaDisplay } from "./MediaDisplay";
import { isVideoUrl } from "@contracts/media";

export interface BeforeAfterPair {
  id: string;
  title: string;
  phaseName?: string;
  beforeUrls: string[];
  afterUrls: string[];
}

export interface GalleryPhoto {
  id: string;
  title: string;
  phaseName?: string;
  type: "Before" | "After" | "Start" | "Progress" | "Finish";
  url: string;
}

const AUTOPLAY_INTERVAL = 5_000;

export function BeforeAfterGallery({ pairs = [], progressPhotos }: { pairs?: BeforeAfterPair[]; progressPhotos?: GalleryPhoto[] }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [containerWidth, setContainerWidth] = useState(() => (
    typeof window === "undefined" ? 320 : Math.max(280, Math.min(1280, window.innerWidth - 32))
  ));
  const [visibleCount, setVisibleCount] = useState(() => (
    typeof window !== "undefined" && window.innerWidth >= 768 ? 5 : 3
  ));
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [focusPaused, setFocusPaused] = useState(false);

  const photos = useMemo<GalleryPhoto[]>(() => progressPhotos ?? pairs.flatMap((pair) => [
    ...pair.beforeUrls.map((url, index) => ({
      id: `${pair.id}-before-${index}`,
      title: pair.title,
      phaseName: pair.phaseName,
      type: "Before" as const,
      url,
    })),
    ...pair.afterUrls.map((url, index) => ({
      id: `${pair.id}-after-${index}`,
      title: pair.title,
      phaseName: pair.phaseName,
      type: "After" as const,
      url,
    })),
  ]), [pairs, progressPhotos]);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === "undefined") return;
    const updateSize = (width: number) => {
      setContainerWidth(width);
      setVisibleCount(width < 768 ? 3 : 5);
    };
    updateSize(container.getBoundingClientRect().width);
    const observer = new ResizeObserver(([entry]) => {
      updateSize(entry.contentRect.width);
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  const selectPhoto = useCallback((nextIndex: number) => {
    if (!photos.length) return;
    if (nextIndex === activeIndex) return;
    setDirection(nextIndex > activeIndex ? 1 : -1);
    setActiveIndex(nextIndex);
  }, [activeIndex, photos.length]);

  const count = Math.min(visibleCount, photos.length);
  const leftBuffer = Math.min(Math.floor(count / 2), Math.max(0, count - 1));
  const visiblePhotos = Array.from({ length: count }, (_, position) => {
    const virtualIndex = activeIndex - leftBuffer + position;
    const photoIndex = ((virtualIndex % photos.length) + photos.length) % photos.length;
    return { photo: photos[photoIndex], virtualIndex, position };
  });
  const narrow = containerWidth < 768;
  const railWidth = narrow ? 44 : 56;
  const gap = narrow ? 8 : 12;
  const activeWidth = Math.max(railWidth, containerWidth - ((count - 1) * railWidth) - ((count - 1) * gap));
  const positionFor = (position: number) => {
    if (position <= leftBuffer) return position * (railWidth + gap);
    return (leftBuffer * (railWidth + gap)) + activeWidth + gap + ((position - leftBuffer - 1) * (railWidth + gap));
  };

  useEffect(() => {
    const mousePaused = hoveredIndex === activeIndex;
    if (mousePaused || focusPaused || isVideoUrl(photos[((activeIndex % photos.length) + photos.length) % photos.length]?.url) || photos.length < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => selectPhoto(activeIndex + 1), AUTOPLAY_INTERVAL);
    return () => window.clearInterval(timer);
  }, [activeIndex, focusPaused, hoveredIndex, photos.length, selectPhoto]);

  if (!photos.length) return null;

  return (
    <section
      ref={containerRef}
      data-showcase-section="before-after"
      className="relative h-[24rem] w-full overflow-hidden sm:h-[30rem]"
      onMouseLeave={() => setHoveredIndex(null)}
      onFocusCapture={() => setFocusPaused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocusPaused(false);
      }}
      aria-label={progressPhotos ? "Renovation progress gallery" : "Before and after renovation gallery"}
    >
          <AnimatePresence initial={false} custom={direction}>
          {visiblePhotos.map(({ photo, virtualIndex, position }) => {
            const active = position === leftBuffer;
            return (
              <motion.div
                key={virtualIndex}
                custom={direction}
                variants={{
                  enter: (enterDirection: 1 | -1) => ({
                    left: enterDirection > 0 ? containerWidth + gap : -railWidth - gap,
                    width: railWidth,
                    opacity: 1,
                  }),
                  visible: {
                    left: positionFor(position),
                    width: active ? activeWidth : railWidth,
                    opacity: 1,
                  },
                  exit: (exitDirection: 1 | -1) => ({
                    left: exitDirection > 0 ? -railWidth - gap : containerWidth + gap,
                    width: railWidth,
                    opacity: 1,
                  }),
                }}
                initial="enter"
                animate="visible"
                exit="exit"
                transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                role="button"
                tabIndex={0}
                onKeyDown={event => { if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); selectPhoto(virtualIndex); } }}
                className="group absolute inset-y-0 overflow-hidden rounded-2xl border text-left shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                onClick={() => selectPhoto(virtualIndex)}
                onMouseEnter={() => setHoveredIndex(virtualIndex)}
                aria-pressed={active}
                aria-label={`${photo.title}, ${photo.type}`}
                data-note-anchor={`photo:${photo.id}`} data-testid={`before-after-${photo.id}`}
              >
                <div className="absolute inset-0">
                    <MediaDisplay
                      url={photo.url}
                      thumbnail={!active}
                      alt={`${photo.title} ${photo.type.toLowerCase()} renovation`}
                      className="absolute inset-0 size-full object-cover transition-transform duration-700 group-hover:scale-[1.02]"
                    />
                    <div className={cn("pointer-events-none absolute inset-0", !isVideoUrl(photo.url) && "bg-gradient-to-t from-black/80 via-black/10 to-black/20")} />
                    <div className={cn(
                      "pointer-events-none absolute flex text-white transition-all duration-500",
                      active
                        ? isVideoUrl(photo.url) ? "inset-x-4 top-4 flex-col items-start gap-2" : "inset-x-4 bottom-4 flex-col items-start gap-2 sm:inset-x-6 sm:bottom-6"
                        : "inset-y-4 left-1/2 -translate-x-1/2 flex-col items-center justify-end gap-3",
                    )}>
                      <Badge
                        variant={photo.type === "After" ? "default" : "secondary"}
                        className={cn(!active && "shrink-0 -rotate-90")}
                      >
                        {photo.type}
                      </Badge>
                      <span className={cn(
                        "font-semibold drop-shadow-sm",
                        active ? "text-lg sm:text-2xl" : "max-h-56 [writing-mode:vertical-rl] rotate-180 truncate text-sm",
                      )}>
                        {photo.title}
                      </span>
                      {active && photo.phaseName && <span className="text-sm text-white/80">{photo.phaseName}</span>}
                    </div>
                </div>
              </motion.div>
            );
          })}
          </AnimatePresence>
    </section>
  );
}
