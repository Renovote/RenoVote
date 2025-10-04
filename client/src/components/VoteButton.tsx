import { Button } from "@/components/ui/button";
import { ThumbsUp, ThumbsDown } from "lucide-react";
import { useState } from "react";

interface VoteButtonProps {
  initialVotes?: number;
  onVote?: (direction: "up" | "down") => void;
}

export function VoteButton({ initialVotes = 0, onVote }: VoteButtonProps) {
  const [votes, setVotes] = useState(initialVotes);
  const [userVote, setUserVote] = useState<"up" | "down" | null>(null);

  const handleVote = (direction: "up" | "down") => {
    if (userVote === direction) {
      setVotes(votes + (direction === "up" ? -1 : 1));
      setUserVote(null);
    } else {
      const change = direction === "up" ? 1 : -1;
      const adjustment = userVote ? change * 2 : change;
      setVotes(votes + adjustment);
      setUserVote(direction);
    }
    onVote?.(direction);
    console.log(`Vote ${direction} triggered`);
  };

  return (
    <div className="flex items-center gap-1 bg-muted rounded-lg p-1">
      <Button
        variant="ghost"
        size="icon"
        className={`h-8 w-8 ${userVote === "up" ? "bg-accent text-accent-foreground" : ""}`}
        onClick={() => handleVote("up")}
        data-testid="button-vote-up"
      >
        <ThumbsUp className="h-4 w-4" />
      </Button>
      
      <span className="font-mono text-sm font-semibold px-2 min-w-[2rem] text-center" data-testid="text-vote-count">
        {votes}
      </span>
      
      <Button
        variant="ghost"
        size="icon"
        className={`h-8 w-8 ${userVote === "down" ? "bg-destructive text-destructive-foreground" : ""}`}
        onClick={() => handleVote("down")}
        data-testid="button-vote-down"
      >
        <ThumbsDown className="h-4 w-4" />
      </Button>
    </div>
  );
}
