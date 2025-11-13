import { useMemo, useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { TransformWrapper, TransformComponent } from "react-zoom-pan-pinch";
import { ZoomIn, ZoomOut, Maximize2 } from "lucide-react";
import type { FloorplanRoom } from "@shared/drizzle-schema";

type DrawingToolHandle =
  | {
      controlPanel: ReactNode;
      overlay: ReactNode;
    }
  | null;

interface FloorplanCanvasProps {
  floorplanUrl: string | null;
  rooms: FloorplanRoom[];
  selectedRoom: FloorplanRoom | null;
  drawingTool: DrawingToolHandle;
  redrawingTool: DrawingToolHandle;
  currentZoom: number;
  onZoomChange: (zoom: number) => void;
  imageRef: React.RefObject<HTMLDivElement>;
  svgRef: React.RefObject<SVGSVGElement>;
  onRoomPolygonClick: (
    event: React.MouseEvent<SVGPolygonElement | SVGCircleElement, MouseEvent>,
    room: FloorplanRoom,
  ) => void;
  className?: string;
}

interface Point {
  x: number;
  y: number;
}

export function FloorplanCanvas({
  floorplanUrl,
  rooms,
  selectedRoom,
  drawingTool,
  redrawingTool,
  currentZoom,
  onZoomChange,
  imageRef,
  svgRef,
  onRoomPolygonClick,
  className,
}: FloorplanCanvasProps) {
  const resolvedImage = useMemo(() => floorplanUrl ?? "", [floorplanUrl]);
  const aspectRatio = useImageAspectRatio(resolvedImage);
  const containerHeight = useResponsiveContainerHeight(imageRef, aspectRatio);
  const showPlaceholder = !resolvedImage;

  return (
    <div className={cn("flex h-full flex-col gap-4", className)}>
      {drawingTool?.controlPanel}
      {redrawingTool?.controlPanel}

      <TransformWrapper
        initialScale={1}
        minScale={0.5}
        maxScale={4}
        wheel={{
          wheelDisabled: false,
          touchPadDisabled: false,
          step: 0.15,
          activationKeys: ["Control", "Meta"],
        }}
        pinch={{ disabled: false, step: 8 }}
        panning={{
          disabled: currentZoom <= 1,
          velocityDisabled: false,
          lockAxisX: false,
          lockAxisY: false,
        }}
        doubleClick={{ disabled: false, mode: "zoomIn" }}
        alignmentAnimation={{ disabled: false, sizeX: 0, sizeY: 0 }}
        velocityAnimation={{ disabled: false, sensitivity: 1, animationTime: 400 }}
        limitToBounds
        centerOnInit={false}
        disablePadding={false}
        onTransformed={(_, state) => onZoomChange(state.scale)}
      >
        {({ zoomIn, zoomOut, resetTransform, centerView }) => (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="icon" onClick={() => zoomOut()} data-testid="button-zoom-out">
                <ZoomOut className="h-4 w-4" />
              </Button>
              <span className="min-w-[3rem] text-center font-mono text-sm">
                {Math.round(currentZoom * 100)}%
              </span>
              <Button variant="outline" size="icon" onClick={() => zoomIn()} data-testid="button-zoom-in">
                <ZoomIn className="h-4 w-4" />
              </Button>
              <Button
                variant="outline"
                size="icon"
                onClick={() => {
                  resetTransform();
                  centerView();
                }}
                data-testid="button-reset-zoom"
              >
                <Maximize2 className="h-4 w-4" />
              </Button>
              <span className="ml-2 hidden text-xs text-muted-foreground sm:inline">
                {currentZoom > 1 ? "Drag to pan" : "Ctrl+scroll to zoom"}
              </span>
            </div>

            <div
              ref={imageRef}
              className="relative w-full flex-1 touch-none overflow-hidden rounded-xl bg-muted"
              style={{
                width: "100%",
                height: containerHeight,
                minHeight: 320,
                maxHeight: "100%",
                cursor: currentZoom > 1 ? "grab" : "default",
              }}
            >
              <TransformComponent
                wrapperClass="h-full w-full"
                contentClass="h-full w-full"
                wrapperStyle={{ cursor: currentZoom > 1 ? "grab" : "default" }}
              >
                <svg
                  ref={svgRef}
                  viewBox="0 0 100 100"
                  preserveAspectRatio="xMidYMid meet"
                  className="h-full w-full"
                >
                  <image
                    href={resolvedImage}
                    x="0"
                    y="0"
                    width="100"
                    height="100"
                    preserveAspectRatio="none"
                  />

                  {rooms.map((room) => {
                    const polygon = room.polygon as Point[] | null;
                    if (!polygon || polygon.length < 3) {
                      return (
                        <g key={room.id}>
                          <circle
                            cx={Number(room.x)}
                            cy={Number(room.y)}
                            r="1.5"
                            fill={room.color || "#3b82f6"}
                            stroke="white"
                            strokeWidth="0.3"
                            className="hover-elevate cursor-pointer"
                            onClick={(event) => onRoomPolygonClick(event, room)}
                            data-testid={`marker-room-${room.id}`}
                          />
                          <text
                            x={Number(room.x)}
                            y={Number(room.y) - 2}
                            textAnchor="middle"
                            className="pointer-events-none text-xs font-semibold"
                            fontSize="2"
                          >
                            {room.name}
                          </text>
                        </g>
                      );
                    }

                    return (
                      <g key={room.id}>
                        <polygon
                          points={polygon.map((point) => `${point.x},${point.y}`).join(" ")}
                          fill={room.color || "#3b82f6"}
                          fillOpacity={selectedRoom?.id === room.id ? 0.45 : 0.3}
                          stroke={room.color || "#3b82f6"}
                          strokeWidth="0.5"
                          className="cursor-pointer transition-all hover:fill-opacity-50"
                          onClick={(event) => onRoomPolygonClick(event, room)}
                          data-testid={`polygon-room-${room.id}`}
                        />
                        <text
                          x={Number(room.x)}
                          y={Number(room.y)}
                          textAnchor="middle"
                          dominantBaseline="middle"
                          className="pointer-events-none font-semibold"
                          fontSize="2.5"
                        >
                          {room.name}
                        </text>
                      </g>
                    );
                  })}
                </svg>

                {drawingTool?.overlay}
                {redrawingTool?.overlay}
              </TransformComponent>
              {showPlaceholder && (
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-background/60 p-6 text-center">
                  <h3 className="text-sm font-semibold text-foreground">Upload a floorplan to get started</h3>
                  <p className="max-w-xs text-xs text-muted-foreground">
                    Add an image or PDF, then draw rooms directly on top to label your floorplan.
                  </p>
                </div>
              )}
            </div>
          </>
        )}
      </TransformWrapper>
    </div>
  );
}

function useImageAspectRatio(src: string | null): number {
  const [ratio, setRatio] = useState(1);

  useEffect(() => {
    if (!src) {
      setRatio(1);
      return;
    }

    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (!cancelled && img.naturalWidth > 0 && img.naturalHeight > 0) {
        setRatio(img.naturalWidth / img.naturalHeight);
      }
    };
    img.onerror = () => {
      if (!cancelled) {
        setRatio(1);
      }
    };
    img.src = src;
    return () => {
      cancelled = true;
    };
  }, [src]);

  return ratio;
}

function useResponsiveContainerHeight(
  ref: React.RefObject<HTMLDivElement>,
  ratio: number,
): number {
  const [height, setHeight] = useState(480);

  useEffect(() => {
    if (typeof window === "undefined" || !ref.current || typeof ResizeObserver === "undefined") {
      return;
    }

    const MIN_HEIGHT = 320;
    const observer = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width;
      const viewportLimit = Math.max(MIN_HEIGHT, window.innerHeight - 220);
      const desired = ratio > 0 ? width / ratio : width;
      const clamped = Math.max(MIN_HEIGHT, Math.min(desired, viewportLimit));
      setHeight(clamped);
    });

    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref, ratio]);

  return height;
}
