// Shared shapes used by the SPA, the Worker and the seed script.
// All numeric inputs are decimal strings exactly as typed ("" = not entered).

export type Role = "admin" | "accounting" | "staff";
export type Status = "draft" | "submitted" | "returned" | "checked";

export const DENOMINATIONS = [1000, 500, 200, 100, 50, 20, 10, 5, 1] as const;
export const POS_TYPES = ["Paymaya QR", "Card", "GCash", "Other"] as const;

export type PumpReading = { begin: string; end: string };
export type FuelEntry = { name: string; price: string; pumps: PumpReading[] };

export type ReportBody = {
  fuels: FuelEntry[];
  lubricants: { item: string; qty: string; price: string }[];
  discounts: { name: string; fuel: string; liters: string; pesoOff: string }[];
  pos: { type: string; ref: string; amount: string }[];
  expenses: { category: string; description: string; amount: string }[];
  collections: { from: string; amount: string }[];
  receivables: { customer: string; amount: string }[];
  cash: Record<string, string>; // denomination -> qty
  coinsOther: string;
  notes: string;
};

export type BranchFuelConfig = { name: string; pumpCount: number; defaultPrice: string };

export const emptyBody = (): ReportBody => ({
  fuels: [],
  lubricants: [],
  discounts: [],
  pos: [],
  expenses: [],
  collections: [],
  receivables: [],
  cash: Object.fromEntries(DENOMINATIONS.map((d) => [String(d), ""])),
  coinsOther: "",
  notes: "",
});
