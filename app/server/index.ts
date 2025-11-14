import "./config/objectStorage";
import express, { type Request, Response, NextFunction } from "express";
import { registerRoutes } from "./routes";
import { setupVite, serveStatic, log } from "./vite";
import { bootstrapDatabase } from "./sql-bootstrap";

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

const TRUTHY_VALUES = new Set(["1", "true", "yes", "on"]);

const envTestMode = TRUTHY_VALUES.has((process.env.TEST_MODE ?? "").toLowerCase());
let runtimeTestMode = envTestMode;

function hasUrlTestFlag(req: Request): boolean {
  try {
    const host = req.get("host") ?? "localhost";
    const url = new URL(`${req.protocol}://${host}${req.originalUrl}`);
    const value = url.searchParams.get("testMode") ?? url.searchParams.get("test");
    if (value === null) {
      return false;
    }
    if (value === "") {
      return true;
    }
    return TRUTHY_VALUES.has(value.toLowerCase());
  } catch {
    return false;
  }
}

app.use((req, res, next) => {
  if (hasUrlTestFlag(req)) {
    runtimeTestMode = true;
  }
  if (runtimeTestMode) {
    res.setHeader("X-RenoVote-Test-Mode", "1");
  }
  next();
});

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;
  let capturedJsonResponse: Record<string, any> | undefined = undefined;

  const originalResJson = res.json;
  res.json = function (bodyJson, ...args) {
    capturedJsonResponse = bodyJson;
    return originalResJson.apply(res, [bodyJson, ...args]);
  };

  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      let logLine = `${req.method} ${path} ${res.statusCode} in ${duration}ms`;
      if (capturedJsonResponse) {
        logLine += ` :: ${JSON.stringify(capturedJsonResponse)}`;
      }

      if (logLine.length > 80) {
        logLine = logLine.slice(0, 79) + "…";
      }

      log(logLine);
    }
  });

  next();
});

(async () => {
  if (runtimeTestMode) {
    log("TEST_MODE enabled: skipping database bootstrap");
  } else {
    await bootstrapDatabase();
  }
  const server = await registerRoutes(app);

  if (runtimeTestMode) {
    log("TEST_MODE enabled: serving fixture data only");
  }

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const status = err.status || err.statusCode || 500;
    const message = err.message || "Internal Server Error";

    res.status(status).json({ message });
    throw err;
  });

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  if (app.get("env") === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  // ALWAYS serve the app on the port specified in the environment variable PORT
  // Other ports are firewalled. Default to 5000 if not specified.
  // this serves both the API and the client.
  // It is the only port that is not firewalled.
  const port = parseInt(process.env.PORT || '5000', 10);
  server.listen({
    port,
    host: "0.0.0.0",
    reusePort: true,
  }, () => {
    log(`serving on http://localhost:${port}`);
  });
})();
