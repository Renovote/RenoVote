import { useEffect, useRef, useState } from "react";
import type { FeaturedItem } from "@contracts/models";
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious, type CarouselApi } from "@/components/ui/carousel";
import { FeaturedItemCard } from "@/components/FeaturedItemCard";
import { motion, useAnimationControls, useReducedMotion } from "framer-motion";

interface FeaturedItemsCarouselProps {
  id: string;
  label: string;
  items: FeaturedItem[];
  contextFor: (item: FeaturedItem) => string | undefined;
  showPriceFor: (item: FeaturedItem) => boolean;
}

export function FeaturedItemsCarousel({ id, label, items, contextFor, showPriceFor }: FeaturedItemsCarouselProps) {
  const [api, setApi] = useState<CarouselApi>();
  const [paused, setPaused] = useState(false);
  const intervalMs = useRef(3000 + Math.floor(Math.random() * 2001));
  const motionControls = useAnimationControls();
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (!api || paused || items.length <= 1) return;
    const timer = window.setInterval(() => {
      const returningToStart = !api.canScrollNext();
      if (returningToStart) api.scrollTo(0);
      else api.scrollNext();

      if (!reduceMotion) {
        motionControls.stop();
        motionControls.set({ x: 0, scale: 1 });
        void motionControls.start({
          x: returningToStart ? 14 : -5,
          scale: returningToStart ? 0.992 : 0.997,
          transition: { duration: 0.12, ease: "easeOut" },
        }).then(() => motionControls.start({
          x: 0,
          scale: 1,
          transition: { type: "spring", stiffness: 260, damping: 14, mass: 0.55 },
        }));
      }
    }, intervalMs.current);
    return () => window.clearInterval(timer);
  }, [api, items.length, motionControls, paused, reduceMotion]);

  return (
    <section className="flex flex-col gap-4" aria-labelledby={`featured-group-${id}`}>
      <div>
        <h3 id={`featured-group-${id}`} className="text-xl font-semibold">{label}</h3>
        <p className="text-sm text-muted-foreground">{items.length} featured {items.length === 1 ? "item" : "items"}</p>
      </div>
      <motion.div animate={motionControls} className="min-w-0 origin-center" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocusCapture={() => setPaused(true)} onBlurCapture={() => setPaused(false)}>
        <Carousel setApi={setApi} opts={{ align: "start", loop: false, duration: 35 }} className="w-full min-w-0 px-10">
          <CarouselContent>
            {items.map((item) => (
              <CarouselItem data-note-anchor={`featured:${item.id}`} key={item.id} className="sm:basis-1/2 lg:basis-1/3">
                <FeaturedItemCard item={item} contextLabel={contextFor(item)} showPrice={showPriceFor(item)} />
              </CarouselItem>
            ))}
          </CarouselContent>
          {items.length > 3 && <><CarouselPrevious className="left-0" /><CarouselNext className="right-0" /></>}
        </Carousel>
      </motion.div>
    </section>
  );
}
