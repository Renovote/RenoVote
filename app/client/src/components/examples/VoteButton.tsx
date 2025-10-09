import { VoteButton } from '../VoteButton'

export default function VoteButtonExample() {
  return (
    <div className="flex gap-4">
      <VoteButton initialVotes={15} />
      <VoteButton initialVotes={-3} />
      <VoteButton initialVotes={42} />
    </div>
  )
}
