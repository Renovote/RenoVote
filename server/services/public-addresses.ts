import type { PublicAddress } from "../../contracts/public-addresses";
import { projectPublicItems, projectPublicProject, publicBoolean } from "./public-projection";

export interface PublicAddressRow {
  id: string;
  addressId: string | null;
  addressName: string;
  street?: string;
  city: string;
  state: string | null;
  zipCode?: string | null;
  country?: string;
  addressIsPublic: boolean;
  showNamePublic?: boolean;
  showStreetPublic?: boolean;
  showCityPublic?: boolean;
  showStatePublic?: boolean;
  showZipCodePublic?: boolean;
  showCountryPublic?: boolean;
  name: string;
  description: string | null;
  isPublic: boolean;
  isLatestPublished: boolean;
  ideas: unknown;
  tasks: unknown;
  phases: unknown;
  visibilitySettings: unknown;
  ideaOverrides: unknown;
  taskOverrides: unknown;
  phaseOverrides: unknown;
  projectSnapshot?: unknown;
}

export function groupPublicAddresses(rows: PublicAddressRow[]): PublicAddress[] {
  const groups = new Map<string, PublicAddress>();
  for (const row of rows) {
    if (!row.isPublic || !row.isLatestPublished || !row.addressId || !row.addressIsPublic) continue;
    const group = groups.get(row.addressId) ?? {
      id: row.addressId,
      name: row.showNamePublic === undefined || publicBoolean(row.showNamePublic) ? row.addressName : null,
      street: publicBoolean(row.showStreetPublic) ? row.street ?? null : null,
      city: row.showCityPublic === undefined || publicBoolean(row.showCityPublic) ? row.city : null,
      state: row.showStatePublic === undefined || publicBoolean(row.showStatePublic) ? row.state : null,
      zipCode: publicBoolean(row.showZipCodePublic) ? row.zipCode ?? null : null,
      country: publicBoolean(row.showCountryPublic) ? row.country ?? null : null,
      projects: [],
    };
    if (group.projects.some(project => project.id === row.id)) continue;
    const publishedProject = projectPublicProject(row.projectSnapshot) ?? { id: row.id, name: row.name, description: row.description };
    const phases = projectPublicItems("phase", row.phases, row.visibilitySettings, row.phaseOverrides);
    const tasks = projectPublicItems("task", row.tasks, row.visibilitySettings, row.taskOverrides);
    const ideas = projectPublicItems("idea", row.ideas, row.visibilitySettings, row.ideaOverrides);
    const imageUrl = ideas
      .flatMap(idea => {
        if (Array.isArray(idea.imageUrls)) return idea.imageUrls;
        if (typeof idea.imageUrls === "string") {
          try { const parsed = JSON.parse(idea.imageUrls); return Array.isArray(parsed) ? parsed : [idea.imageUrls]; } catch { return [idea.imageUrls]; }
        }
        return [];
      })
      .find(url => typeof url === "string" && url.trim()) ?? null;
    const highlights = [
      phases.length ? { key: "phases", label: phases.length === 1 ? "Phase" : "Phases", value: String(phases.length) } : null,
      tasks.length ? { key: "tasks", label: tasks.length === 1 ? "Task" : "Tasks", value: String(tasks.length) } : null,
      ideas.length ? { key: "ideas", label: ideas.length === 1 ? "Idea" : "Ideas", value: String(ideas.length) } : null,
    ].filter((highlight): highlight is NonNullable<typeof highlight> => highlight !== null);
    group.projects.push({ id: publishedProject.id, name: publishedProject.name, description: publishedProject.description, imageUrl, highlights });
    groups.set(row.addressId, group);
  }
  return [...groups.values()];
}
