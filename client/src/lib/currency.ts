const formatterCache = new Map<string, Intl.NumberFormat>();

function getFormatter(currency: string) {
  let formatter = formatterCache.get(currency);
  if (!formatter) {
    formatter = new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 0 });
    formatterCache.set(currency, formatter);
  }
  return formatter;
}

export function formatCurrency(amount: number, currency = "USD") {
  try {
    return getFormatter(currency).format(amount);
  } catch {
    return getFormatter("USD").format(amount);
  }
}
