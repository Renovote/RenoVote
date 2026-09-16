export function taskSavings(task: { status: string; isDiy?: boolean; diySavings?: string | number | null }, products: { observedPrice?: string | number | null; purchasedPrice?: string | number | null; currency?: string }[]) {
  const diy = task.isDiy ? Math.max(0, Number(task.diySavings) || 0) : 0;
  // The showcase budget is USD. Do not sum unmatched currencies or treat an
  // absent purchase price as a zero-dollar purchase.
  const productSavings = products.reduce((sum, product) => sum + (product.purchasedPrice != null && product.observedPrice != null && (!product.currency || product.currency === "USD") ? Math.max(0, Number(product.observedPrice) - Number(product.purchasedPrice)) || 0 : 0), 0);
  const amount = diy + productSavings;
  return { confirmed: task.status === "completed" ? amount : 0, projected: task.status === "completed" ? 0 : amount };
}
