import { bootstrapDatabase } from "../server/sql-bootstrap";

bootstrapDatabase()
  .then(() => {
    console.log("Database schema applied.");
    process.exit(0);
  })
  .catch((error) => {
    console.error("Failed to apply schema:", error);
    process.exit(1);
  });
