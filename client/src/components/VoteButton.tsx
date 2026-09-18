import { Button } from "@/components/ui/button";
import { ThumbsUp, ThumbsDown } from "lucide-react";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useAuth } from "@/hooks/useAuth";

interface VoteButtonProps {
  ideaId: string;
  initialVotes?: number;
  disabled?: boolean;
}

export function VoteButton({ ideaId, initialVotes = 0, disabled = false }: VoteButtonProps) {
  const [votes, setVotes] = useState(initialVotes);
  const [userVote, setUserVote] = useState<"up" | "down" | null>(null);
  const { user } = useAuth();

  const voteMutation = useMutation({
    mutationFn: async (value: number) => {
      if (value === 0) {
        return await apiRequest("DELETE", `/api/votes/${ideaId}`);
      }
      return await apiRequest("POST", "/api/votes", {
        ideaId,
        value,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
    },
  });

  const handleVote = (direction: "up" | "down") => {
    if (!user || disabled) return;

    if (userVote === direction) {
      setVotes(votes + (direction === "up" ? -1 : 1));
      setUserVote(null);
      voteMutation.mutate(0);
    } else {
      const change = direction === "up" ? 1 : -1;
      const adjustment = userVote ? change * 2 : change;
      setVotes(votes + adjustment);
      setUserVote(direction);
      voteMutation.mutate(change);
    }
  };

  return (
    <div className="flex items-center gap-1 bg-muted rounded-lg p-1" data-voting-closed={disabled || undefined}>
      <Button
        variant="ghost"
        size="icon"
        className={`h-8 w-8 ${userVote === "up" ? "bg-accent text-accent-foreground" : ""}`}
        onClick={() => handleVote("up")}
        data-testid="button-vote-up"
        disabled={!user || disabled}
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
        disabled={!user || disabled}
      >
        <ThumbsDown className="h-4 w-4" />
      </Button>
      {disabled && <span className="px-2 text-xs text-muted-foreground">Voting closed</span>}
    </div>
  );
}
