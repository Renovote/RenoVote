import { ProgressBar } from '../ProgressBar'

export default function ProgressBarExample() {
  return (
    <div className="space-y-4 w-full max-w-md">
      <div>
        <div className="flex justify-between text-sm mb-2">
          <span>25% Complete</span>
        </div>
        <ProgressBar value={25} />
      </div>
      <div>
        <div className="flex justify-between text-sm mb-2">
          <span>60% Complete</span>
        </div>
        <ProgressBar value={60} />
      </div>
      <div>
        <div className="flex justify-between text-sm mb-2">
          <span>100% Complete</span>
        </div>
        <ProgressBar value={100} />
      </div>
    </div>
  )
}
