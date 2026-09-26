import { bootstrapDatabase } from "./sql-bootstrap";

try {
  await bootstrapDatabase({ forceSeed: true });
  process.exit(0);
} catch (error) {
  console.error("Local database reset failed:", error);
  process.exit(1);
}
