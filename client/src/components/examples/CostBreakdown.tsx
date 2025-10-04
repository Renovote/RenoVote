import { CostBreakdown } from '../CostBreakdown'

export default function CostBreakdownExample() {
  const costItems = [
    { category: "Materials", estimated: 45000, actual: 42500 },
    { category: "Labor", estimated: 35000, actual: 38000 },
    { category: "Permits & Fees", estimated: 8000, actual: 7500 },
    { category: "Equipment Rental", estimated: 5000, actual: 4200 },
    { category: "Contingency", estimated: 10000, actual: 2800 },
  ];

  return <CostBreakdown items={costItems} title="Phase 1 Cost Breakdown" />
}
