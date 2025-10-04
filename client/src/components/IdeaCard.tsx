import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { VoteButton } from "./VoteButton";
import { StatusBadge, type Status } from "./StatusBadge";
import { DollarSign, MapPin } from "lucide-react";

interface IdeaCardProps {
  id: string;
  title: string;
  description: string;
  imageUrl: string;
  status: Status;
  votes: number;
  estimatedCost?: number;
  rooms?: string[];
}

export function IdeaCard({ 
  id,
  title, 
  description, 
  imageUrl, 
  status, 
  votes,
  estimatedCost,
  rooms = []
}: IdeaCardProps) {
  return (
    <Card className="overflow-hidden hover-elevate transition-all cursor-pointer break-inside-avoid mb-4" data-testid={`card-idea-${id}`}>
      <div className="relative aspect-[4/3] overflow-hidden">
        <img
          src={imageUrl}
          alt={title}
          className="w-full h-full object-cover transition-transform duration-300 hover:scale-105"
        />
        <div className="absolute top-3 right-3">
          <StatusBadge status={status} />
        </div>
      </div>
      
      <CardHeader className="pb-3">
        <h3 className="font-semibold text-lg leading-tight">{title}</h3>
        <p className="text-sm text-muted-foreground line-clamp-2 mt-1">
          {description}
        </p>
      </CardHeader>
      
      <CardContent className="space-y-3 pb-3">
        {rooms.length > 0 && (
          <div className="flex items-start gap-2">
            <MapPin className="h-4 w-4 text-muted-foreground mt-0.5 flex-shrink-0" />
            <div className="flex flex-wrap gap-1">
              {rooms.map((room) => (
                <Badge key={room} variant="secondary" className="text-xs">
                  {room}
                </Badge>
              ))}
            </div>
          </div>
        )}
        
        {estimatedCost !== undefined && estimatedCost > 0 && (
          <div className="flex items-center gap-2 text-sm">
            <DollarSign className="h-4 w-4 text-muted-foreground" />
            <span className="font-mono font-semibold" data-testid={`text-cost-${id}`}>
              ${estimatedCost.toLocaleString()}
            </span>
          </div>
        )}
      </CardContent>
      
      <CardFooter className="pt-0">
        <VoteButton ideaId={id} initialVotes={votes} />
      </CardFooter>
    </Card>
  );
}
