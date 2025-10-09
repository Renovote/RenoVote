import { StatsCard } from '../StatsCard'
import { DollarSign, CheckCircle2, Lightbulb, TrendingUp } from 'lucide-react'

export default function StatsCardExample() {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
      <StatsCard
        title="Total Budget"
        value="$125,000"
        icon={DollarSign}
        description="Across all phases"
      />
      <StatsCard
        title="Completed Phases"
        value="3/8"
        icon={CheckCircle2}
        trend={{ value: 12, isPositive: true }}
      />
      <StatsCard
        title="Active Ideas"
        value="24"
        icon={Lightbulb}
        description="Pending approval"
      />
      <StatsCard
        title="Cost Savings"
        value="$8,400"
        icon={TrendingUp}
        trend={{ value: 6, isPositive: true }}
      />
    </div>
  )
}
