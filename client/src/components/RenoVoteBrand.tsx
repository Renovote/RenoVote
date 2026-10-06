import { Link } from "wouter";
import { cn } from "@/lib/utils";
// Imported, not linked by path: Vite bundles these into the app (inlined, since
// they're tiny), so they load with the page on every runtime and can't 404 the
// way a /brand/... URL did when the server only served /assets/*.
import logoLight from "@/assets/brand/logo-light.svg";
import logoDark from "@/assets/brand/logo-dark.svg";

export function RenoVoteBrand({ className }: { className?: string }) {
  return (
    <Link href="/" className={cn("renovote-brand", className)} aria-label="RenoVote home">
      {/* One file per theme (client/src/assets/brand, built from the SaaS repo's
          design/logo/build.py), swapped in index.css by the same .dark class as the UI. */}
      <span className="renovote-brand-mark" aria-hidden="true">
        <img src={logoLight} alt="" className="renovote-brand-light" />
        <img src={logoDark} alt="" className="renovote-brand-dark" />
      </span>
      <span className="renovote-brand-copy"><strong>reno<span>vote</span><i aria-hidden="true">.</i></strong><small>Project Showcase</small></span>
    </Link>
  );
}
