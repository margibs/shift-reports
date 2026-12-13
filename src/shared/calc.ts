import { mulHundredths, toHundredths } from "./money.ts";
import { DENOMINATIONS, type ReportBody } from "./types.ts";

// All results: money in centavos, liters in hundredths. Runs in the browser (live) and in
// the Worker (authoritative, on every save).

export const DEFAULT_JUMP_LITERS = 5000;

// TODO(client): confirm collections stay OUT of expected cash (prototype behaviour).
export const COLLECTIONS_IN_EXPECTED_CASH = false;

export type PumpResult = { liters: number | null; flag: "negative" | "jump" | null };
export type FuelResult = { name: string; liters: number; amount: number; pumps: PumpResult[] };

export type Totals = {
  fuels: FuelResult[];
  totalLiters: number;
  fuelAmount: number;
  lubricants: number;
  gross: number;
  discounts: number;
  pos: number;
  receivables: number;
  expenses: number;
  deductions: number;
  expectedCash: number;
  cashLines: { denomination: number; qty: number; amount: number }[];
  coinsOther: number;
  actualCash: number;
  shortOver: number;
  collections: number;
  warnings: string[];
};

const n = (s: string) => toHundredths(s) ?? 0;
const sum = <T,>(rows: T[], f: (r: T) => number) => rows.reduce((t, r) => t + f(r), 0);

export function computeTotals(body: ReportBody, jumpLiters = DEFAULT_JUMP_LITERS): Totals {
  const warnings: string[] = [];
  const jump = jumpLiters * 100;

  const fuels = body.fuels.map((f): FuelResult => {
    const pumps = f.pumps.map((p, i): PumpResult => {
      const b = toHundredths(p.begin);
      const e = toHundredths(p.end);
      if (b === null || e === null) return { liters: null, flag: null }; // only count when both entered
      const l = e - b;
      if (l < 0) {
        warnings.push(`${f.name} pump ${i + 1}: ending is lower than beginning (not counted)`);
        return { liters: l, flag: "negative" };
      }
      if (l > jump) warnings.push(`${f.name} pump ${i + 1}: unusually large (${(l / 100).toLocaleString()} L)`);
      return { liters: l, flag: l > jump ? "jump" : null };
    });
    const liters = sum(pumps, (p) => (p.liters !== null && p.liters >= 0 ? p.liters : 0));
    return { name: f.name, liters, amount: mulHundredths(liters, n(f.price)), pumps };
  });

  const totalLiters = sum(fuels, (f) => f.liters);
  const fuelAmount = sum(fuels, (f) => f.amount);
  const lubricants = sum(body.lubricants, (r) => mulHundredths(n(r.qty), n(r.price)));
  const gross = fuelAmount + lubricants;

  const discounts = sum(body.discounts, (r) => mulHundredths(n(r.liters), n(r.pesoOff)));
  const pos = sum(body.pos, (r) => n(r.amount));
  const receivables = sum(body.receivables, (r) => n(r.amount));
  const expenses = sum(body.expenses, (r) => n(r.amount));
  const deductions = discounts + pos + receivables + expenses;
  const collections = sum(body.collections, (r) => n(r.amount));
  const expectedCash = gross - deductions + (COLLECTIONS_IN_EXPECTED_CASH ? collections : 0);

  const cashLines = DENOMINATIONS.map((d) => {
    const qty = Math.max(0, Math.trunc(Number(body.cash[String(d)] || 0)) || 0);
    return { denomination: d, qty, amount: qty * d * 100 };
  });
  const coinsOther = n(body.coinsOther);
  const actualCash = sum(cashLines, (c) => c.amount) + coinsOther;

  return {
    fuels, totalLiters, fuelAmount, lubricants, gross,
    discounts, pos, receivables, expenses, deductions, expectedCash,
    cashLines, coinsOther, actualCash, shortOver: actualCash - expectedCash,
    collections, warnings,
  };
}
