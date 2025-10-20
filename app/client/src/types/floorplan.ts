import type { FloorplanRoom } from "@shared/drizzle-schema";

export interface FloorplanSummary {
  scope: "address" | "project";
  rooms: FloorplanRoom[];
  useAddressFloorplan: boolean;
  addressId: string;
  projectId: string;
  addressFloorplanUrl: string | null;
  projectFloorplanUrl: string | null;
  effectiveFloorplanUrl: string | null;
  addressRoomCount: number;
  projectRoomCount: number;
}

export interface FloorplanAsset {
  id: string;
  addressId: string;
  projectId: string | null;
  uploadedBy: string | null;
  label: string | null;
  url: string;
  createdAt: string | null;
}
