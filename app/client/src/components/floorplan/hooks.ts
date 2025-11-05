import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAddress } from "@/contexts/AddressContext";
import { getSampleAssetUrl } from "@/lib/sampleAssets";
import type { FloorplanRoom, Project } from "@shared/drizzle-schema";
import type { FloorplanSummary, FloorplanAsset } from "@/types/floorplan";

export interface FloorplanViewModel {
  project?: Project;
  summary?: FloorplanSummary;
  currentAddressName?: string;
  resolvedRooms: FloorplanRoom[];
  floorplanScope: "address" | "project";
  addressId: string | null;
  effectiveFloorplanUrl: string | null;
  addressRoomCount: number;
  projectRoomCount: number;
  isUsingAddressFloorplan: boolean;
  projectOverrideFloorplanUrl: string | null;
  addressDefaultFloorplanUrl: string | null;
  scopeLabel: string;
  scopeDescription: string;
}

export function useFloorplanData(projectId?: string): FloorplanViewModel {
  const { currentAddress } = useAddress();

  const { data: project } = useQuery<Project>({
    queryKey: ["/api/projects", projectId],
    enabled: Boolean(projectId),
  });

  const { data: summary } = useQuery<FloorplanSummary>({
    queryKey: ["/api/projects", projectId, "floorplan-rooms"],
    enabled: Boolean(projectId),
  });

  return useMemo(() => {
    const resolvedRooms = summary?.rooms ?? [];
    const floorplanScope =
      summary?.scope ?? (project?.useAddressFloorplan ? "address" : "project");
    const addressId = summary?.addressId ?? project?.addressId ?? currentAddress?.id ?? null;
    const isUsingAddressFloorplan = project?.useAddressFloorplan ?? false;
    const projectOverrideFloorplanUrl = !isUsingAddressFloorplan
      ? summary?.projectFloorplanUrl ?? project?.floorplanUrl ?? null
      : summary?.projectFloorplanUrl ?? null;
    const addressDefaultFloorplanUrl =
      summary?.addressFloorplanUrl ?? currentAddress?.floorplanUrl ?? null;
    const effectiveFloorplanUrl =
      summary?.effectiveFloorplanUrl ??
      (project?.useAddressFloorplan
        ? currentAddress?.floorplanUrl ?? null
        : project?.floorplanUrl ?? currentAddress?.floorplanUrl ?? null) ??
      getSampleAssetUrl("floorplanBlueprint");
    const scopeLabel = floorplanScope === "address" ? "Address Default" : "Project Override";
    const scopeDescription =
      floorplanScope === "address"
        ? `Viewing the shared floorplan for ${currentAddress?.name ?? "this address"}. Room assignments stay project-specific.`
        : "This project is using its own floorplan image. Room assignments stay project-specific.";

    return {
      project,
      summary,
      currentAddressName: currentAddress?.name,
      resolvedRooms,
      floorplanScope,
      addressId,
      effectiveFloorplanUrl,
      addressRoomCount: summary?.addressRoomCount ?? 0,
      projectRoomCount: summary?.projectRoomCount ?? 0,
      isUsingAddressFloorplan,
      projectOverrideFloorplanUrl,
      addressDefaultFloorplanUrl,
      scopeLabel,
      scopeDescription,
    };
  }, [currentAddress, project, summary]);
}

export function useFloorplanAssets(addressId: string | null) {
  const [refreshToken, setRefreshToken] = useState(0);

  const query = useQuery<FloorplanAsset[]>({
    queryKey: ["/api/addresses", addressId, "floorplans", refreshToken],
    enabled: Boolean(addressId),
    queryFn: async () => {
      if (!addressId) return [];
      const response = await fetch(
        `/api/addresses/${addressId}/floorplans?ts=${Date.now()}`,
        {
          credentials: "include",
          cache: "no-store",
          headers: {
            "Cache-Control": "no-cache",
            Pragma: "no-cache",
          },
        },
      );
      if (!response.ok) {
        throw new Error("Failed to fetch floorplan assets");
      }
      return response.json();
    },
  });

  return {
    ...query,
    refreshAssets: () => setRefreshToken((value) => value + 1),
  };
}
