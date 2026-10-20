import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildManifest } from "../server/mcp/manifest";

// Writes docs/mcp-tool-manifest.json from the MCP tool definitions. Run after changing server/mcp/tools.ts.
const out = path.join(fileURLToPath(new URL("../", import.meta.url)), "docs", "mcp-tool-manifest.json");
writeFileSync(out, `${JSON.stringify(buildManifest(), null, 2)}\n`);
console.log(`wrote ${out}`);
