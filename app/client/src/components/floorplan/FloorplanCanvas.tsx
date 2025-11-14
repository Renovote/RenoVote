import { useMemo, useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Node,
  type NodeProps,
  type ReactFlowInstance,
  type Viewport,
} from "reactflow";
import "reactflow/dist/style.css";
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

interface FloorplanNodeData {
  image: string;
  rooms: FloorplanRoom[];
  selectedRoom: FloorplanRoom | null;
  onRoomPolygonClick: (
    event: React.MouseEvent<SVGPolygonElement | SVGCircleElement, MouseEvent>,
    room: FloorplanRoom,
  ) => void;
  svgRef: React.RefObject<SVGSVGElement>;
}

const FLOORPLAN_NODE_WIDTH = 100;

const nodeTypes = {
  floorplan: FloorplanNode,
};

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

  const [flowInstance, setFlowInstance] = useState<ReactFlowInstance | null>(null);

  const floorplanHeight = useMemo(() => {
    if (aspectRatio <= 0) return FLOORPLAN_NODE_WIDTH;
    return FLOORPLAN_NODE_WIDTH / aspectRatio;
  }, [aspectRatio]);

  const flowNodes = useMemo<Node<FloorplanNodeData>[]>(
    () => [
      {
        id: "floorplan",
        type: "floorplan",
        position: { x: 0, y: 0 },
        data: {
          image: resolvedImage,
          rooms,
          selectedRoom,
          onRoomPolygonClick,
          svgRef,
        },
        draggable: false,
        selectable: false,
        focusable: false,
        style: {
          width: FLOORPLAN_NODE_WIDTH,
          height: floorplanHeight,
        },
      },
    ],
    [floorplanHeight, onRoomPolygonClick, resolvedImage, rooms, selectedRoom, svgRef],
  );

  useEffect(() => {
    if (!flowInstance) return;
    flowInstance.fitView({ padding: 0.1, includeHiddenNodes: true });
  }, [flowInstance, aspectRatio, resolvedImage]);

  const handleMove = (_: MouseEvent | TouchEvent, viewport: Viewport) => {
    onZoomChange(viewport.zoom);
  };

  return (
    <ReactFlowProvider>
      <div className={cn("flex h-full flex-col gap-4", className)}>
        {drawingTool?.controlPanel}
        {redrawingTool?.controlPanel}

        <ZoomControls currentZoom={currentZoom} />

        <div
          ref={imageRef}
          className="relative w-full flex-1 overflow-hidden rounded-xl bg-muted"
          style={{
            width: "100%",
            height: containerHeight,
            minHeight: 320,
            cursor: currentZoom > 1 ? "grab" : "default",
          }}
        >
          <ReactFlow
            nodes={flowNodes}
            edges={[]}
            nodeTypes={nodeTypes}
            className={currentZoom > 1 ? "cursor-grab" : "cursor-default"}
            style={{ width: "100%", height: "100%" }}
            fitView
            fitViewOptions={{ padding: 0.1, includeHiddenNodes: true }}
            minZoom={0.5}
            maxZoom={4}
            panOnDrag={currentZoom > 1}
            zoomOnScroll={false}
            zoomOnPinch
            zoomOnDoubleClick
            panOnScroll={false}
            proOptions={{ hideAttribution: true }}
            nodesDraggable={false}
            nodesConnectable={false}
            elementsSelectable={false}
            onMove={handleMove}
            onInit={(instance) => {
              setFlowInstance(instance);
              onZoomChange(instance.getZoom());
            }}
          />

          {drawingTool?.overlay}
          {redrawingTool?.overlay}

          {showPlaceholder && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-background/60 p-6 text-center">
              <h3 className="text-sm font-semibold text-foreground">Upload a floorplan to get started</h3>
              <p className="max-w-xs text-xs text-muted-foreground">
                Add an image or PDF, then draw rooms directly on top to label your floorplan.
              </p>
            </div>
          )}
        </div>
      </div>
    </ReactFlowProvider>
  );
}

function FloorplanNode({ data }: NodeProps<FloorplanNodeData>) {
  const { image, rooms, selectedRoom, onRoomPolygonClick, svgRef } = data;

  return (
    <div className="h-full w-full">
      <svg
        ref={svgRef}
        viewBox="0 0 100 100"
        preserveAspectRatio="xMidYMid meet"
        className="h-full w-full"
      >
        {image && (
          <image href={image} x="0" y="0" width="100" height="100" preserveAspectRatio="none" />
        )}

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
    </div>
  );
}

function ZoomControls({ currentZoom }: { currentZoom: number }) {
  const { zoomIn, zoomOut, fitView } = useReactFlow();

  const zoomPercentage = Math.round(currentZoom * 100);

  const handleReset = () => {
    fitView({ padding: 0.1, includeHiddenNodes: true });
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="outline" size="icon" onClick={() => zoomOut()} data-testid="button-zoom-out">
        <ZoomOut className="h-4 w-4" />
      </Button>
      <span className="min-w-[3rem] text-center font-mono text-sm">{zoomPercentage}%</span>
      <Button variant="outline" size="icon" onClick={() => zoomIn()} data-testid="button-zoom-in">
        <ZoomIn className="h-4 w-4" />
      </Button>
      <Button variant="outline" size="icon" onClick={handleReset} data-testid="button-reset-zoom">
        <Maximize2 className="h-4 w-4" />
      </Button>
      <span className="ml-2 hidden text-xs text-muted-foreground sm:inline">
        {currentZoom > 1 ? "Drag to pan" : "Use controls to zoom"}
      </span>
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
      const desired = ratio > 0 ? width / ratio : width;
      const nextHeight = Math.max(MIN_HEIGHT, desired);
      setHeight(nextHeight);
    });

    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref, ratio]);

  return height;
}
