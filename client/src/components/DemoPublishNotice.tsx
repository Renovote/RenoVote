import { Info } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

/**
 * What the demo says wherever someone can publish. The public showcase in the
 * demo is one fixed page that nothing a visitor does reaches, so publishing
 * only affects their own copy. Without this the dialog promises that changes
 * "go live on the public showcase", which in the demo they never do.
 */
export const DEMO_PUBLISH_TITLE = "Publishing won't update the public showcase";
export const DEMO_PUBLISH_BODY =
  "This is a demo, so the public showcase is fixed. Publishing here only affects your own copy, and it goes away when your copy resets.";
export const DEMO_PUBLISHED_TOAST = {
  title: "Published to your copy",
  description: "The public showcase is fixed in the demo, so it hasn't changed.",
};

export function DemoPublishNotice() {
  return (
    <Alert data-testid="demo-publish-notice">
      <Info className="h-4 w-4" aria-hidden="true" />
      <AlertTitle>{DEMO_PUBLISH_TITLE}</AlertTitle>
      <AlertDescription>{DEMO_PUBLISH_BODY}</AlertDescription>
    </Alert>
  );
}
