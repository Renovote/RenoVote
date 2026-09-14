import { Home } from "lucide-react";
import { Link } from "wouter";
import { cn } from "@/lib/utils";

export function RenoVoteBrand({ className }: { className?: string }) {
  return (
    <Link href="/" className={cn("renovote-brand", className)}>
      <Home aria-hidden="true" />
      <span className="renovote-brand-copy"><strong>RenoVote</strong><small>Project Showcase</small></span>
    </Link>
  );
}
