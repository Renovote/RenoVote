import { Hono } from "hono";
import { storage } from "../../storage";
import { insertCategorySchema } from "@database/schema";
import { requireAuth, type AuthVariables } from "../middleware/auth";
import { canAccessProject } from "../../services/project-access";

const categoriesRoutes = new Hono<{ Variables: AuthVariables }>();

async function readJsonBody(c: import("hono").Context): Promise<any> {
  try {
    return await c.req.json();
  } catch {
    return {};
  }
}

const denied = (c: import("hono").Context) => c.json({ message: "Category access denied" }, 403);
const MAX_CATEGORIES_PER_PROJECT = 100;

// GET and POST sit under /api/projects/:projectId, so the app-wide project
// middleware already requires read access for GET and write access for POST.
categoriesRoutes.get("/api/projects/:projectId/categories", requireAuth, async (c) => {
  try {
    return c.json(await storage.getCategoriesByProjectId(c.req.param("projectId")));
  } catch (error) {
    console.error("Error fetching categories:", error);
    return c.json({ message: "Failed to fetch categories" }, 500);
  }
});

categoriesRoutes.post("/api/projects/:projectId/categories", requireAuth, async (c) => {
  try {
    const projectId = c.req.param("projectId");
    const body = await readJsonBody(c);
    const parsed = insertCategorySchema.safeParse({
      name: body.name,
      sortOrder: Number.isInteger(body.sortOrder) ? body.sortOrder : 0,
      projectId,
      createdById: c.get("user")!.claims.sub,
    });
    if (!parsed.success) return c.json({ message: "A category needs a name of 1 to 100 characters" }, 400);
    const existing = await storage.getCategoriesByProjectId(projectId);
    if (existing.length >= MAX_CATEGORIES_PER_PROJECT) {
      return c.json({ message: `A project can have up to ${MAX_CATEGORIES_PER_PROJECT} categories` }, 409);
    }
    if (existing.some((category) => category.name.toLowerCase() === parsed.data.name.toLowerCase())) {
      return c.json({ message: "That category already exists" }, 409);
    }
    return c.json(await storage.createCategory(parsed.data), 201);
  } catch (error) {
    console.error("Error creating category:", error);
    return c.json({ message: "Failed to create category" }, 400);
  }
});

categoriesRoutes.patch("/api/categories/:id", requireAuth, async (c) => {
  try {
    const category = await storage.getCategory(c.req.param("id"));
    if (!category) return c.json({ message: "Category not found" }, 404);
    if (!(await canAccessProject(category.projectId, c.get("user")!.claims.sub, true))) return denied(c);
    const body = await readJsonBody(c);
    const updates: { name?: string; sortOrder?: number } = {};
    if (body.name !== undefined) {
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (!name || name.length > 100) return c.json({ message: "A category needs a name of 1 to 100 characters" }, 400);
      const siblings = await storage.getCategoriesByProjectId(category.projectId);
      if (siblings.some((other) => other.id !== category.id && other.name.toLowerCase() === name.toLowerCase())) {
        return c.json({ message: "That category already exists" }, 409);
      }
      updates.name = name;
    }
    if (body.sortOrder !== undefined) {
      if (!Number.isInteger(body.sortOrder)) return c.json({ message: "sortOrder must be a whole number" }, 400);
      updates.sortOrder = body.sortOrder;
    }
    return c.json(await storage.updateCategory(category.id, updates));
  } catch (error) {
    console.error("Error updating category:", error);
    return c.json({ message: "Failed to update category" }, 400);
  }
});

// Deleting a category only removes the grouping; the ideas in it are untouched.
categoriesRoutes.delete("/api/categories/:id", requireAuth, async (c) => {
  try {
    const category = await storage.getCategory(c.req.param("id"));
    if (!category) return c.json({ message: "Category not found" }, 404);
    if (!(await canAccessProject(category.projectId, c.get("user")!.claims.sub, true))) return denied(c);
    await storage.deleteCategory(category.id);
    return c.json({ success: true });
  } catch (error) {
    console.error("Error deleting category:", error);
    return c.json({ message: "Failed to delete category" }, 400);
  }
});

export default categoriesRoutes;
