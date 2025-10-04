import { StatusBadge } from '../StatusBadge'

export default function StatusBadgeExample() {
  return (
    <div className="flex flex-wrap gap-2">
      <StatusBadge status="pending" />
      <StatusBadge status="approved" />
      <StatusBadge status="in-progress" />
      <StatusBadge status="completed" />
      <StatusBadge status="rejected" />
    </div>
  )
}
