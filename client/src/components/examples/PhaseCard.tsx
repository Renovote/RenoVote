import { PhaseCard } from '../PhaseCard'

export default function PhaseCardExample() {
  return (
    <div className="space-y-4 max-w-2xl">
      <PhaseCard
        title="Demo & Demolition"
        status="completed"
        progress={100}
        estimatedCost={15000}
        actualCost={14500}
        description="Remove old fixtures, walls, and prepare space"
      />
      <PhaseCard
        title="Electrical & Plumbing"
        status="in-progress"
        progress={65}
        estimatedCost={28000}
        actualCost={18500}
        description="Update wiring and install new plumbing systems"
      />
      <PhaseCard
        title="Framing & Drywall"
        status="pending"
        progress={0}
        estimatedCost={12000}
        actualCost={0}
        description="Frame new walls and install drywall"
      />
    </div>
  )
}
