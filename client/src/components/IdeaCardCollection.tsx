import { Children, type ReactNode } from "react";

export type IdeaCardSize = "full" | "half" | "auto";

interface IdeaCardCollectionProps {
  children: (size: IdeaCardSize) => ReactNode;
}

/** Wrap into two columns when space permits; grow an unpaired card to fill its row. */
export function IdeaCardCollection({ children }: IdeaCardCollectionProps) {
  return (
    <div className="idea-card-grid w-full max-w-5xl mx-auto" data-testid="idea-card-grid">
      {Children.map(children("auto"), (card) => (
        <div className="idea-card-slot">{card}</div>
      ))}
    </div>
  );
}
