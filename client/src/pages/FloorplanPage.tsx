import { FloorplanViewer } from "@/components/FloorplanViewer";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import type { Project } from "@shared/schema";
import { useLocation } from "wouter";

export default function FloorplanPage() {
  const { user } = useAuth();
  const [, navigate] = useLocation();

  const { data: projects } = useQuery<Project[]>({
    queryKey: ["/api/projects"],
    enabled: !!user,
  });

  const currentProject = projects?.[0];

  const handleRoomClick = (room: string) => {
    navigate(`/ideas?room=${encodeURIComponent(room)}`);
  };

  return (
    <div className="p-6 bg-background space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Interactive Floorplan</h1>
        <p className="text-muted-foreground">Click room markers to filter ideas by room</p>
      </div>
      <FloorplanViewer projectId={currentProject?.id} onRoomClick={handleRoomClick} />
    </div>
  );
}
