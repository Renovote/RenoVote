import type { DatabaseProvider } from "../config/runtime";

/** Provider-neutral lifecycle contract. Repositories use Drizzle, not a vendor client. */
export interface DatabaseAdapter {
  readonly provider: DatabaseProvider;
  healthCheck(): Promise<void>;
}
