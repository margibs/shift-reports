// Decimal strings <-> integer hundredths. No floating-point arithmetic on money.

const DECIMAL = /^\s*(-?)(\d*)(?:\.(\d{0,2}))?\s*$/;

/** "1,150.5" -> 115050. "" or invalid -> null. More than 2 decimals is invalid. */
export function toHundredths(s: string | null | undefined): number | null {
  if (s == null) return null;
  const m = DECIMAL.exec(String(s).replace(/,/g, ""));
  if (!m || (m[2] === "" && (m[3] ?? "") === "")) return null;
  const whole = Number(m[2] || "0");
  const frac = Number((m[3] ?? "").padEnd(2, "0"));
  const v = whole * 100 + frac;
  return m[1] === "-" ? -v : v;
}

export const isValidDecimal = (s: string) => s.trim() === "" || toHundredths(s) !== null;

const fmt = new Intl.NumberFormat("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 1175000 -> "₱11,750.00"; negatives -> "-₱50.00" */
export function peso(centavos: number): string {
  return (centavos < 0 ? "-" : "") + "₱" + fmt.format(Math.abs(centavos) / 100);
}

/** plain "11,750.00" for CSV/tables */
export const amount = (centavos: number) => (centavos < 0 ? "-" : "") + fmt.format(Math.abs(centavos) / 100);

export const liters = (hundredths: number) => fmt.format(hundredths / 100);

/** hundredths -> "1150.00" (for writing back into inputs, e.g. carry-over) */
export const toDecimalString = (h: number) =>
  (h < 0 ? "-" : "") + Math.floor(Math.abs(h) / 100) + "." + String(Math.abs(h) % 100).padStart(2, "0");

/** a(x100) * b(x100) -> result x100, rounded half-up */
export const mulHundredths = (a: number, b: number) => Math.round((a * b) / 100);

/** Today's date in Asia/Manila as YYYY-MM-DD */
export const manilaToday = (now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(now);
