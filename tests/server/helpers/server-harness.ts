import { serve } from "@hono/node-server";
import type { ServerType } from "@hono/node-server";
import type { AddressInfo } from "node:net";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Boots the real Hono app against a throwaway SQLite database with the demo
 * seed, and gives tests a cookie-aware request helper. Each suite passes a
 * unique name so parallel files never share a database.
 */
export async function startServerHarness(name: string) {
  const testDir = fileURLToPath(new URL("..", import.meta.url));
  const tmpDir = path.join(testDir, `.tmp-${name}`);
  const dbPath = path.join(tmpDir, `${name}.db`);
  const baseUrlEnv = "http://127.0.0.1:4000";

  process.env.NODE_ENV = process.env.NODE_ENV ?? "test";
  process.env.DEPLOYMENT_MODE = "selfhost";
  process.env.DATA_DIR = tmpDir;
  process.env.DATABASE_URL = `file:${dbPath}`;
  process.env.BASE_URL = baseUrlEnv;
  process.env.BETTER_AUTH_URL = process.env.BETTER_AUTH_URL ?? baseUrlEnv;
  process.env.AUTH_DEV_AUTOLOGIN = "false";
  process.env.DB_FORCE_RESEED = "false";
  process.env.SEED_DEMO_PASSWORD = "demo1234";

  await mkdir(tmpDir, { recursive: true });
  await rm(dbPath, { force: true });

  const [bootstrap, { createApp }] = await Promise.all([
    import("../../../server/sql-bootstrap"),
    import("../../../server/http/app"),
  ]);
  await bootstrap.bootstrapDatabase();

  let server: ServerType | undefined;
  let baseUrl = "";
  await new Promise<void>((resolve) => {
    server = serve({ fetch: createApp().fetch, port: 0, hostname: "127.0.0.1" }, (address) => {
      baseUrl = `http://127.0.0.1:${(address as AddressInfo).port}`;
      resolve();
    });
  });

  const cookies = new Map<string, string>();

  async function request<T = any>(method: string, url: string, body?: unknown): Promise<{ response: Response; json?: T }> {
    const headers: Record<string, string> = { Origin: baseUrlEnv };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (cookies.size) headers.Cookie = [...cookies].map(([key, value]) => `${key}=${value}`).join("; ");
    const response = await fetch(`${baseUrl}${url}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      redirect: "manual",
    });
    const setCookies = (response.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie?.() ?? [];
    for (const header of setCookies) {
      const [pair] = header.split(";");
      const index = pair.indexOf("=");
      if (index === -1) continue;
      const key = pair.slice(0, index).trim();
      const value = pair.slice(index + 1).trim();
      if (value === "" || /max-age=0/i.test(header)) cookies.delete(key);
      else cookies.set(key, value);
    }
    const json = (response.headers.get("Content-Type") ?? "").includes("application/json")
      ? ((await response.json()) as T)
      : undefined;
    return { response, json };
  }

  async function signInAsDemo() {
    cookies.clear();
    const result = await request("POST", "/api/auth/sign-in/email", {
      email: "demo@example.com",
      password: "demo1234",
      rememberMe: false,
    });
    if (result.response.status !== 200) throw new Error(`Demo sign-in failed with ${result.response.status}`);
  }

  function signOut() {
    cookies.clear();
  }

  async function close() {
    if (server) {
      await new Promise<void>((resolve, reject) => server!.close((error) => (error ? reject(error) : resolve())));
    }
    const { connections } = await import("../../../server/db");
    if (connections.libsql) await connections.libsql.close();
    if (connections.pgPool) await connections.pgPool.end();
    await rm(tmpDir, { recursive: true, force: true });
  }

  const { storage } = await import("../../../server/storage");
  const { db } = await import("../../../server/db");
  const ownerId = process.env.DEFAULT_USER_ID ?? "demo-user";
  const [project] = await storage.getProjectsByOwnerId(ownerId);
  if (!project) throw new Error("The demo seed did not create a project.");

  /** Runs raw SQL against the throwaway SQLite database, for building legacy tables in migration tests. */
  async function rawSql(statement: string, args: unknown[] = []) {
    const { connections } = await import("../../../server/db");
    return connections.libsql!.execute({ sql: statement, args: args as never });
  }

  return { request, signInAsDemo, signOut, rawSql, close, storage, db, ownerId, project, bootstrap };
}
