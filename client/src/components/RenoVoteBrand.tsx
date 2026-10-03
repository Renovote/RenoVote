import { Link } from "wouter";
import { cn } from "@/lib/utils";

export function RenoVoteBrand({ className }: { className?: string }) {
  return (
    <Link href="/" className={cn("renovote-brand", className)} aria-label="RenoVote home">
      {/* One file per theme (client/public/brand, built from the SaaS repo's
          design/logo/build.py), swapped in index.css by the same .dark class as the UI. */}
      <span className="renovote-brand-mark" aria-hidden="true">
        <img src="/brand/logo-light.svg" alt="" className="renovote-brand-light" />
        <img src="/brand/logo-dark.svg" alt="" className="renovote-brand-dark" />
      </span>
      <span className="renovote-brand-copy"><strong>reno<span>vote</span><i aria-hidden="true">.</i></strong><small>Project Showcase</small></span>
    </Link>
  );
}
