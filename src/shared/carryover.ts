import { emptyBody, type BranchFuelConfig, type ReportBody } from "./types.ts";

export type ReportRef = { id: number; date: string; shift: number; body: ReportBody };

/** (date, shift) ordering: true when a comes strictly before b */
export const isEarlier = (a: { date: string; shift: number }, b: { date: string; shift: number }) =>
  a.date < b.date || (a.date === b.date && a.shift < b.shift);

export const validShift = (shiftsPerDay: number, shift: number) =>
  Number.isInteger(shift) && shift >= 1 && shift <= shiftsPerDay;

/** Most recent report strictly before (date, shift), or null. */
export function previousReport<T extends { date: string; shift: number }>(
  reports: T[], date: string, shift: number,
): T | null {
  let best: T | null = null;
  for (const r of reports) {
    if (!isEarlier(r, { date, shift })) continue;
    if (!best || isEarlier(best, r)) best = r;
  }
  return best;
}

/**
 * Build the body for a new report: pumps from the branch config, beginning readings from the
 * previous report's ending readings, prices carried over (or the branch default price).
 */
export function newReportBody(fuels: BranchFuelConfig[], prev: ReportRef | null): ReportBody {
  const body = emptyBody();
  body.fuels = fuels.map((f) => {
    const pf = prev?.body.fuels.find((x) => x.name === f.name);
    return {
      name: f.name,
      price: pf?.price || f.defaultPrice,
      pumps: Array.from({ length: f.pumpCount }, (_, i) => ({ begin: pf?.pumps[i]?.end ?? "", end: "" })),
    };
  });
  return body;
}

export const carryNote = (prev: { date: string; shift: number } | null) =>
  prev
    ? `Beginning readings carried from ${prev.date}, shift ${prev.shift}`
    : "First report for this branch: enter beginning readings.";
