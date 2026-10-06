import { useEffect, useRef, type ReactNode } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface ErrorScreenProps {
  /** Short label above the title, e.g. "404". */
  code?: string;
  title: string;
  description: string;
  actions?: ReactNode;
  /** Shown only when someone can actually look it up (see hasErrorReporter). */
  reference?: string;
  /** True when the screen replaces the whole page; false when it sits inside the app shell. */
  fullPage?: boolean;
}

/**
 * The one layout every error screen shares: plain wording, a way forward, and an
 * optional support reference. Nothing technical ever goes in `description`.
 * The heading takes focus on arrival, so keyboard and screen-reader users land
 * on the message instead of wherever the failed page left them.
 */
export function ErrorScreen({ code, title, description, actions, reference, fullPage = false }: ErrorScreenProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, []);

  const Wrapper = fullPage ? "main" : "section";
  return (
    <Wrapper
      aria-labelledby="error-screen-title"
      data-testid="error-screen"
      className={cn(
        "flex flex-col items-center justify-center gap-6 px-6 py-12 text-center",
        fullPage ? "min-h-screen bg-background" : "min-h-[60vh]",
      )}
    >
      {code && <p className="text-sm uppercase tracking-[0.14em] text-muted-foreground">{code}</p>}
      <div className="space-y-2">
        <h1 id="error-screen-title" ref={heading} tabIndex={-1} className="font-serif text-3xl text-foreground outline-none sm:text-4xl">
          {title}
        </h1>
        <p className="mx-auto max-w-md text-muted-foreground">{description}</p>
      </div>
      {actions && <div className="flex flex-wrap justify-center gap-3">{actions}</div>}
      {reference && (
        <p className="text-xs text-muted-foreground">
          If this keeps happening, contact support and quote reference{" "}
          <code className="select-all rounded bg-muted px-1.5 py-0.5 font-mono text-foreground">{reference}</code>.
        </p>
      )}
    </Wrapper>
  );
}

export function NotFoundScreen({ fullPage = false }: { fullPage?: boolean }) {
  const [, setLocation] = useLocation();
  return (
    <ErrorScreen
      fullPage={fullPage}
      code="404"
      title="We couldn't find that page"
      description="The link may be out of date, or the page may have moved."
      actions={<Button onClick={() => setLocation("/")}>Go to the home page</Button>}
    />
  );
}

export function ServerErrorScreen({ reference, fullPage = false }: { reference?: string; fullPage?: boolean }) {
  return (
    <ErrorScreen
      fullPage={fullPage}
      title="Something went wrong"
      description="We hit an unexpected problem. Refreshing the page usually fixes it."
      reference={reference}
      actions={
        <>
          <Button onClick={() => window.location.reload()}>Refresh the page</Button>
          <Button variant="outline" onClick={() => window.location.assign("/")}>
            Go to the home page
          </Button>
        </>
      }
    />
  );
}

/**
 * A shared showcase link that doesn't lead anywhere public. The wording is the
 * same for "never existed", "not published" and "private", so the page can't be
 * used to find out which of those it is.
 */
export function ShowcaseUnavailableScreen() {
  const [, setLocation] = useLocation();
  return (
    <ErrorScreen
      fullPage
      code="404"
      title="This showcase isn't available"
      description="It may be private, not published yet, or the link may be out of date."
      actions={<Button onClick={() => setLocation("/")}>Go to the home page</Button>}
    />
  );
}

/** The showcase exists as far as we know, but loading it failed (network or server trouble). */
export function ShowcaseLoadFailedScreen({ onRetry }: { onRetry: () => void }) {
  const [, setLocation] = useLocation();
  return (
    <ErrorScreen
      fullPage
      title="We couldn't load this showcase"
      description="Something went wrong on our side. Please try again in a moment."
      actions={
        <>
          <Button onClick={onRetry}>Try again</Button>
          <Button variant="outline" onClick={() => setLocation("/")}>
            Go to the home page
          </Button>
        </>
      }
    />
  );
}

/** The signed-in person can't open this project: removed from it, or their role doesn't include the page. */
export function ForbiddenScreen({ onRetry, onSwitchProject }: { onRetry?: () => void; onSwitchProject?: () => void }) {
  const [, setLocation] = useLocation();
  return (
    <ErrorScreen
      code="403"
      title="You don't have access to this"
      description="Your role on this project may not include this page, or you may have been removed from it. Ask the project owner if you think that's a mistake."
      actions={
        <>
          {onSwitchProject && <Button onClick={onSwitchProject}>Switch to another project</Button>}
          <Button variant={onSwitchProject ? "outline" : "default"} onClick={() => setLocation("/")}>
            Go to the home page
          </Button>
          {onRetry && (
            <Button variant="outline" onClick={onRetry}>
              Try again
            </Button>
          )}
        </>
      }
    />
  );
}

/** Shown when the service can't be reached at all, instead of pretending the person was signed out. */
export function UnavailableScreen({ onRetry, fullPage = true }: { onRetry: () => void; fullPage?: boolean }) {
  return (
    <ErrorScreen
      fullPage={fullPage}
      code="503"
      title="We're having trouble connecting"
      description="RenoVote can't be reached right now. This is usually brief. Check your connection and try again."
      actions={<Button onClick={onRetry}>Try again</Button>}
    />
  );
}
