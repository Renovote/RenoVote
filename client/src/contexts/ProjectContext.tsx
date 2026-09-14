import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Project } from "@contracts/models";
import { useAuth } from "@/hooks/useAuth";
import { useAddress } from "@/contexts/AddressContext";
import { apiRequest } from "@/lib/queryClient";
import { isTestModeEnabled } from "@/lib/testMode";

interface ProjectContextValue {
  projects: Project[] | undefined;
  isLoading: boolean;
  currentProjectId: string | null;
  currentProject: Project | undefined;
  setCurrentProjectId: (projectId: string | null) => void;
  refetchProjects: () => void;
  setDefaultProject: (projectId: string) => Promise<void>;
  isTestMode: boolean;
}

const ProjectContext = createContext<ProjectContextValue | undefined>(undefined);

function getStorageKey(addressId: string | null): string {
  return addressId ? `selected-project:${addressId}` : "selected-project:global";
}

function isBrowser(): boolean {
  return typeof window !== "undefined";
}

function getBrowserStorage(): Storage | undefined {
  if (!isBrowser()) return undefined;
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

export function ProjectProvider({ children }: { children: ReactNode }) {
  const { currentAddressId } = useAddress();
  const { user } = useAuth();
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const testMode = isTestModeEnabled();

  const projectsQueryKey = currentAddressId
    ? [`/api/projects?addressId=${currentAddressId}`]
    : ["/api/projects"];

  const {
    data: projectsRaw,
    isLoading,
    refetch,
  } = useQuery<Project[]>({
    queryKey: projectsQueryKey,
    enabled: !!user,
  });

  const projects = useMemo(() => {
    if (!projectsRaw) return projectsRaw;
    return [...projectsRaw].sort((a, b) => {
      if (a.isDefault && !b.isDefault) return -1;
      if (!a.isDefault && b.isDefault) return 1;
      const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return bTime - aTime;
    });
  }, [projectsRaw]);

  useEffect(() => {
    if (!projects) {
      return;
    }

    const key = getStorageKey(currentAddressId ?? null);
    const storage = getBrowserStorage();
    const stored = storage?.getItem(key) ?? null;

    const hasStored = stored && projects.some((project) => project.id === stored);
    const fallback = projects.length > 0 ? projects[0].id : null;
    const nextId = hasStored ? stored : fallback;

    setSelectedProjectId((previous) => {
      if (previous === nextId) {
        return previous;
      }

      if (nextId) {
        storage?.setItem(key, nextId);
        return nextId;
      }

      storage?.removeItem(key);
      return null;
    });
  }, [projects, currentAddressId]);

  const setCurrentProjectId = (projectId: string | null) => {
    const key = getStorageKey(currentAddressId ?? null);

    if (projectId) {
      getBrowserStorage()?.setItem(key, projectId);
      setSelectedProjectId(projectId);
    } else {
      getBrowserStorage()?.removeItem(key);
      setSelectedProjectId(null);
    }
  };

  const currentProject = useMemo(
    () => projects?.find((project) => project.id === selectedProjectId),
    [projects, selectedProjectId],
  );

  const value: ProjectContextValue = {
    projects,
    isLoading,
    currentProjectId: selectedProjectId,
    currentProject,
    setCurrentProjectId,
    refetchProjects: () => {
      void refetch();
    },
    setDefaultProject: async (projectId: string) => {
      if (!projectId) return;
      await apiRequest("POST", `/api/projects/${projectId}/set-default`);
      await refetch();
      setCurrentProjectId(projectId);
    },
    isTestMode: testMode,
  };

  return <ProjectContext.Provider value={value}>{children}</ProjectContext.Provider>;
}

export function useProject(): ProjectContextValue {
  const context = useContext(ProjectContext);
  if (!context) {
    throw new Error("useProject must be used within a ProjectProvider");
  }
  return context;
}
