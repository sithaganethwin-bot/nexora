import { describe, expect, it } from "vitest";
import { getAvailableCurrencies, groupSumsByCurrency } from "@/lib/currency";

describe("Currency aggregation utilities (zero-DB)", () => {
  it("keeps USD and LKR strictly separate and never sums across currencies", () => {
    const records = [
      { currency: "USD", amount: 100.5 },
      { currency: "LKR", amount: 50000 },
      { currency: "USD", amount: 49.5 },
      { currency: "LKR", amount: 25000.75 },
    ];

    const totals = groupSumsByCurrency(
      records,
      (r) => r.currency,
      (r) => r.amount
    );

    expect(totals).toEqual([
      { currency: "LKR", total: 75000.75 },
      { currency: "USD", total: 150 },
    ]);
  });

  it("returns an empty array for an empty dataset", () => {
    const totals = groupSumsByCurrency(
      [],
      (r: { currency: string; amount: number }) => r.currency,
      (r) => r.amount
    );

    expect(totals).toEqual([]);
    expect(getAvailableCurrencies([])).toEqual([]);
  });

  it("accurately aggregates multiple records in the same currency with 2-decimal precision", () => {
    const records = [
      { currency: "usd", amount: 0.1 },
      { currency: " USD ", amount: 0.2 },
      { currency: "Usd", amount: 10.05 },
    ];

    const totals = groupSumsByCurrency(
      records,
      (r) => r.currency,
      (r) => r.amount
    );

    expect(totals).toEqual([{ currency: "USD", total: 10.35 }]);
  });

  it("ignores non-finite values without corrupting totals", () => {
    const records = [
      { currency: "USD", amount: 25 },
      { currency: "USD", amount: Number.NaN },
      { currency: "USD", amount: Number.POSITIVE_INFINITY },
      { currency: "LKR", amount: 1000 },
    ];

    const totals = groupSumsByCurrency(
      records,
      (r) => r.currency,
      (r) => r.amount
    );

    expect(totals).toEqual([
      { currency: "LKR", total: 1000 },
      { currency: "USD", total: 25 },
    ]);
  });

  it("extracts sorted, normalized distinct currencies via getAvailableCurrencies", () => {
    const currencies = getAvailableCurrencies([
      { currency: "usd" },
      { currency: " LKR " },
      { currency: "USD" },
      { currency: "eur" },
    ]);

    expect(currencies).toEqual(["EUR", "LKR", "USD"]);
  });
});
