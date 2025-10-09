import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { connections } from "../server/db";

async function ensureSchema() {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const schemaPath = path.resolve(__dirname, "./schema.sql");
  const sqlText = await readFile(schemaPath, "utf-8");

  const statements = sqlText
    .split(/;\s*\n/)
    .map((stmt) => stmt.trim())
    .filter((stmt) => stmt.length > 0);

  if (connections.libsql) {
    for (const statement of statements) {
      await connections.libsql.execute(statement);
    }
  } else if (connections.pgPool) {
    for (const statement of statements) {
      await connections.pgPool.query(statement);
    }
  } else {
    throw new Error("No database connection available for migrations.");
  }
}

async function main() {
  const maxAttempts = 10;
  const delayMs = 1000;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await ensureSchema();
      console.log("Database schema ensured.");
      process.exit(0);
    } catch (error) {
      if (attempt === maxAttempts) {
        console.error("Failed to apply schema after multiple attempts:", error);
        process.exit(1);
      }
      console.warn(
        `Schema apply attempt ${attempt} failed. Retrying in ${delayMs}ms...`,
        (error as Error).message,
      );
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

main().catch((error) => {
  console.error("Unexpected error running migrations:", error);
  process.exit(1);
});
