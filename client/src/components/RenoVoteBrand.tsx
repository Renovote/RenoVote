import { Home } from "lucide-react";
import { Link } from "wouter";
import { cn } from "@/lib/utils";

export function RenoVoteBrand({ className }: { className?: string }) {
  return (
    <Link href="/" className={cn("renovote-brand", className)} aria-label="RenoVote home">
      <Home aria-hidden="true" />
      <span className="renovote-brand-copy"><strong>reno<span>vote</span><i aria-hidden="true">.</i></strong><small>Project Showcase</small></span>
    </Link>
  );
}
