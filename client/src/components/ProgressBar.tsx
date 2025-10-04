interface ProgressBarProps {
  value: number;
  max?: number;
  className?: string;
}

export function ProgressBar({ value, max = 100, className = "" }: ProgressBarProps) {
  const percentage = Math.min((value / max) * 100, 100);

  return (
    <div className={`w-full bg-muted rounded-full h-2 overflow-hidden ${className}`}>
      <div
        className="h-full bg-gradient-to-r from-primary to-primary/80 transition-all duration-500 ease-out"
        style={{ width: `${percentage}%` }}
        data-testid="progress-bar-fill"
      />
    </div>
  );
}
