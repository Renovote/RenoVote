import { NotFoundScreen } from "@/components/ErrorScreen";

// Public-facing 404: no echo of the requested path, no status of internal
// systems, nothing about how routes are wired. Just a way back.
export default function NotFound() {
  return <NotFoundScreen />;
}
