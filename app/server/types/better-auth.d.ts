declare module "better-auth/adapters/drizzle" {
  import type { Adapter, BetterAuthOptions } from "better-auth";
  import type { DBAdapterDebugLogOption } from "@better-auth/core/db/adapter";

  interface DrizzleAdapterConfig {
    schema?: Record<string, any>;
    provider: "pg" | "mysql" | "sqlite";
    usePlural?: boolean;
    debugLogs?: DBAdapterDebugLogOption;
    camelCase?: boolean;
    transaction?: boolean;
  }

  type DB = Record<string, any>;

  export function drizzleAdapter(
    db: DB,
    config: DrizzleAdapterConfig,
  ): (options: BetterAuthOptions) => Adapter;

  export type { DrizzleAdapterConfig, DB };
}

declare module "better-auth/node" {
  import type { Auth } from "better-auth";
  import type { IncomingHttpHeaders } from "node:http";

  export function toNodeHandler(auth: Auth): (req: any, res: any) => void;
  export function fromNodeHeaders(
    headers: IncomingHttpHeaders | Record<string, string | string[] | undefined>,
  ): Headers;
}
