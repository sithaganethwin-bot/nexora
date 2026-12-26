export interface CurrencyTotal {
  currency: string;
  total: number;
}

/**
 * Groups numeric amounts strictly by ISO currency code.
 * Never sums heterogeneous currencies together and never performs currency conversion.
 */
export function groupSumsByCurrency<T>(
  items: T[],
  getCurrency: (item: T) => string,
  getAmount: (item: T) => number
): CurrencyTotal[] {
  const map = new Map<string, number>();

  for (const item of items) {
    const code = (getCurrency(item) || "USD").trim().toUpperCase();
    const amount = Number(getAmount(item) || 0);
    if (!Number.isFinite(amount)) continue;
    map.set(code, (map.get(code) ?? 0) + amount);
  }

  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, total]) => ({
      currency,
      total: Number(total.toFixed(2)),
    }));
}

export function getAvailableCurrencies(
  items: { currency: string }[]
): string[] {
  const set = new Set<string>();
  for (const item of items) {
    if (item.currency) {
      set.add(item.currency.trim().toUpperCase());
    }
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}
