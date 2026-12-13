// Prints seed SQL for a fresh database:  node scripts/seed.ts > .wrangler/seed.sql
// Local demo users share the password below. With SEED_RANDOM_PASSWORDS=1 (use for anything
// reachable online) each user gets a random password, printed to stderr.
import { computeTotals } from "../src/shared/calc.ts";
import { newReportBody } from "../src/shared/carryover.ts";
import { toDecimalString } from "../src/shared/money.ts";
import { hashPassword } from "../src/shared/password.ts";
import { DENOMINATIONS, type BranchFuelConfig, type ReportBody } from "../src/shared/types.ts";

const RANDOM = process.env.SEED_RANDOM_PASSWORDS === "1";
const password = () => (RANDOM ? Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31]).join("") : "demo1234");
const out: string[] = [];
const q = (v: unknown) => (v === null || v === undefined ? "NULL" : typeof v === "number" ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const insert = (table: string, row: Record<string, unknown>) =>
  out.push(`INSERT INTO ${table} (${Object.keys(row).join(", ")}) VALUES (${Object.values(row).map(q).join(", ")});`);

// ---------- users ----------
const users = [
  { id: "u-admin", username: "admin", name: "Owner Admin", role: "admin", branches: [] as number[] },
  { id: "u-acct", username: "accounting", name: "Accounting Clerk", role: "accounting", branches: [] },
  { id: "u-staff-a", username: "cashier.a", name: "Cashier Branch A", role: "staff", branches: [1] },
  { id: "u-staff-b", username: "cashier.b", name: "Cashier Branch B", role: "staff", branches: [2] },
];
const ts = "2026-12-01T00:00:00.000Z";
for (const u of users) {
  const pw = password();
  insert('"user"', { id: u.id, name: u.name, email: `${u.username}@users.local`, emailVerified: 1, createdAt: ts, updatedAt: ts,
    username: u.username, displayUsername: u.username, role: u.role, active: 1 });
  insert('"account"', { id: `acc-${u.id}`, accountId: u.id, providerId: "credential", userId: u.id,
    password: await hashPassword(pw), createdAt: ts, updatedAt: ts });
  console.error(`${u.username.padEnd(12)} ${pw}`);
}

// ---------- config ----------
const branches: { id: number; name: string; shifts: number; fuels: BranchFuelConfig[] }[] = [
  { id: 1, name: "Branch A", shifts: 2, fuels: [
    { name: "Premium", pumpCount: 6, defaultPrice: "60.00" },
    { name: "Regular", pumpCount: 6, defaultPrice: "57.50" },
    { name: "Diesel", pumpCount: 6, defaultPrice: "55.00" },
  ] },
  { id: 2, name: "Branch B", shifts: 1, fuels: [
    { name: "Premium", pumpCount: 4, defaultPrice: "60.50" },
    { name: "Regular", pumpCount: 4, defaultPrice: "58.00" },
    { name: "Diesel", pumpCount: 4, defaultPrice: "55.25" },
  ] },
];
for (const b of branches) {
  insert("branches", { id: b.id, name: b.name, shifts_per_day: b.shifts, active: 1 });
  b.fuels.forEach((f, i) => insert("branch_fuels", { branch_id: b.id, fuel_name: f.name, pump_count: f.pumpCount, default_price: f.defaultPrice, sort_order: i, active: 1 }));
}
for (const u of users) for (const b of u.branches) insert("user_branches", { user_id: u.id, branch_id: b });
["Snacks & Meals", "Employee Benefits", "Office Supplies", "Salary/Advances", "BIR/Bookkeeper", "Utility", "Others"]
  .forEach((name, i) => insert("expense_categories", { name, sort_order: i, active: 1 }));
insert("settings", { key: "jump_threshold_liters", value: "5000" });

// ---------- reports ----------
let seed = 7;
const rand = (min: number, max: number) => { seed = (seed * 16807) % 2147483647; return min + (seed % (max - min + 1)); };

type Plan = { date: string; shift: number; status: "draft" | "submitted" | "returned" | "checked"; offset: number; comment?: string };
const plans: Record<number, Plan[]> = {
  1: [
    { date: "2026-12-01", shift: 1, status: "checked", offset: 0 },
    { date: "2026-12-01", shift: 2, status: "checked", offset: -2000 },
    { date: "2026-12-02", shift: 1, status: "checked", offset: 1500 },
    { date: "2026-12-02", shift: 2, status: "checked", offset: 0 },
    { date: "2026-12-03", shift: 1, status: "submitted", offset: -10000 },
    { date: "2026-12-03", shift: 2, status: "submitted", offset: 500 },
  ],
  2: [
    { date: "2026-12-01", shift: 1, status: "checked", offset: 0 },
    { date: "2026-12-02", shift: 1, status: "returned", offset: -25000, comment: "GCash reference no. missing on 2nd payment. Please complete." },
    { date: "2026-12-03", shift: 1, status: "draft", offset: 0 },
  ],
};
// Pump 1 ending readings Branch A must reach before the spec example (Premium 1000, Diesel 500).
const targets: Record<string, number> = { "1:Premium:0": 100000, "1:Diesel:0": 50000 };

function cashFor(centavos: number): Pick<ReportBody, "cash" | "coinsOther"> {
  const cash: Record<string, string> = {};
  let rest = Math.floor(centavos / 100);
  for (const d of DENOMINATIONS) { const k = d === 1 ? 0 : Math.floor(rest / d); cash[String(d)] = k ? String(k) : ""; rest -= k * d; }
  return { cash, coinsOther: toDecimalString(rest * 100 + (centavos % 100)) };
}

let reportId = 0;
function addReport(branchId: number, p: Plan, body: ReportBody, carriedFrom: number | null, by: string) {
  const t = computeTotals(body);
  reportId++;
  insert("shift_reports", {
    id: reportId, branch_id: branchId, report_date: p.date, shift_no: p.shift, status: p.status,
    return_comment: p.comment ?? null, body: JSON.stringify(body), carried_from_report_id: carriedFrom,
    total_liters: t.totalLiters, gross: t.gross, deductions: t.deductions, expected_cash: t.expectedCash,
    actual_cash: t.actualCash, short_over: t.shortOver, collections: t.collections,
    created_by: by, updated_by: by, created_at: `${p.date}T10:00:00.000Z`, updated_at: `${p.date}T10:30:00.000Z`,
    submitted_by: p.status === "draft" ? null : by, submitted_at: p.status === "draft" ? null : `${p.date}T10:30:00.000Z`,
    checked_by: p.status === "checked" ? "u-acct" : null, checked_at: p.status === "checked" ? `${p.date}T23:00:00.000Z` : null,
  });
  insert("audit_log", { report_id: reportId, user_id: by, action: "create", at: `${p.date}T10:00:00.000Z` });
  if (p.status !== "draft") insert("audit_log", { report_id: reportId, user_id: by, action: "submit", at: `${p.date}T10:30:00.000Z` });
  if (p.status === "checked") insert("audit_log", { report_id: reportId, user_id: "u-acct", action: "check", at: `${p.date}T23:00:00.000Z` });
  if (p.status === "returned") insert("audit_log", { report_id: reportId, user_id: "u-acct", action: "return", detail: p.comment, at: `${p.date}T23:00:00.000Z` });
  return reportId;
}

for (const b of branches) {
  const by = b.id === 1 ? "u-staff-a" : "u-staff-b";
  const list = plans[b.id];
  // liters per pump per shift, decided up front so the chain can end on the target readings
  const sold = list.map(() => b.fuels.map((f) => Array.from({ length: f.pumpCount }, () => rand(40, 260) * 100 + rand(0, 99))));
  let prev: { id: number; date: string; shift: number; body: ReportBody } | null = null;
  list.forEach((p, ri) => {
    const body = newReportBody(b.fuels, prev);
    body.fuels.forEach((f, fi) => f.pumps.forEach((pump, pi) => {
      const start = pump.begin === ""
        ? (targets[`${b.id}:${f.name}:${pi}`] ?? rand(10000, 90000) * 100) - sold.reduce((s, r) => s + r[fi][pi], 0)
        : Math.round(Number(pump.begin) * 100);
      pump.begin = toDecimalString(start);
      pump.end = toDecimalString(start + sold[ri][fi][pi]);
    }));
    body.lubricants = [{ item: "Engine oil 1L", qty: String(rand(1, 4)), price: "250.00" }];
    body.discounts = [{ name: `Plate ${["NBC 1234", "ABQ 5521", "TRK 0098"][rand(0, 2)]}`, fuel: "Diesel", liters: String(rand(20, 80)), pesoOff: "2.00" }];
    body.pos = [{ type: "GCash", ref: String(rand(100000, 999999)), amount: `${rand(5, 30) * 100}.00` }];
    if (rand(0, 1)) body.pos.push({ type: "Card", ref: String(rand(100000, 999999)), amount: `${rand(10, 40) * 100}.00` });
    body.receivables = [{ customer: "Juan Trucking Co.", amount: `${rand(10, 50) * 100}.00` }];
    body.expenses = [{ category: "Snacks & Meals", description: "Staff lunch", amount: `${rand(100, 300)}.00` }];
    if (rand(0, 2) === 0) body.collections = [{ from: "Juan Trucking Co. (Nov AR)", amount: "5000.00" }];
    Object.assign(body, cashFor(computeTotals(body).expectedCash + p.offset));
    const id = addReport(b.id, p, body, prev?.id ?? null, by);
    prev = { id, date: p.date, shift: p.shift, body };
  });

  if (b.id === 1) {
    // Spec example: Branch A, 2026-12-04, shift 1 → Short ₱50.00
    const body = newReportBody(b.fuels, prev);
    for (const f of body.fuels) for (const pump of f.pumps) pump.end = ""; // only pump 1 entered below
    body.fuels[0].price = "60.00"; body.fuels[0].pumps[0].end = "1150.00";
    body.fuels[2].price = "55.00"; body.fuels[2].pumps[0].end = "600.00";
    body.lubricants = [{ item: "Engine oil 1L", qty: "2", price: "250.00" }];
    body.discounts = [{ name: "Plate NBC 1234", fuel: "Diesel", liters: "20", pesoOff: "2.00" }];
    body.pos = [{ type: "GCash", ref: "778812", amount: "1000.00" }];
    body.receivables = [{ customer: "Juan Trucking Co.", amount: "2000.00" }];
    body.expenses = [{ category: "Snacks & Meals", description: "Staff lunch", amount: "160.00" }];
    body.cash = { ...body.cash, "1000": "11", "500": "1", "100": "2" };
    body.coinsOther = "50.00";
    body.notes = "Spec test case: expect Short ₱50.00";
    addReport(1, { date: "2026-12-04", shift: 1, status: "submitted", offset: 0 }, body, prev!.id, by);
  }
}

console.log(out.join("\n"));
