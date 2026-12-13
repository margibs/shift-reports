import { describe, expect, it } from "vitest";
import { computeTotals } from "./calc.ts";
import { carryNote, newReportBody, previousReport, validShift } from "./carryover.ts";
import { canEditReport, canTransition, type Me } from "./access.ts";
import { peso, toHundredths } from "./money.ts";
import { hashPassword, verifyPassword } from "./password.ts";
import { emptyBody, type ReportBody } from "./types.ts";

// Spec example: Branch A, 2026-12-04, shift 1
function specBody(): ReportBody {
  const b = emptyBody();
  b.fuels = [
    { name: "Premium", price: "60.00", pumps: [{ begin: "1000.00", end: "1150.00" }, { begin: "", end: "" }] },
    { name: "Diesel", price: "55.00", pumps: [{ begin: "500.00", end: "600.00" }] },
  ];
  b.lubricants = [{ item: "Engine oil 1L", qty: "2", price: "250" }];
  b.discounts = [{ name: "ABC 1234", fuel: "Diesel", liters: "20", pesoOff: "2" }];
  b.pos = [{ type: "GCash", ref: "123", amount: "1000" }];
  b.receivables = [{ customer: "Juan Trucking", amount: "2000" }];
  b.expenses = [{ category: "Snacks & Meals", description: "Lunch", amount: "160" }];
  b.cash = { ...b.cash, "1000": "11", "500": "1", "100": "2" };
  b.coinsOther = "50";
  return b;
}

describe("computeTotals — spec example", () => {
  const t = computeTotals(specBody());
  it("fuel liters and amounts", () => {
    expect(t.fuels[0]).toMatchObject({ name: "Premium", liters: 15000, amount: 900000 });
    expect(t.fuels[1]).toMatchObject({ name: "Diesel", liters: 10000, amount: 550000 });
  });
  it("gross, deductions, expected, actual, short", () => {
    expect(t.lubricants).toBe(50000);
    expect(t.gross).toBe(1500000);
    expect(t.discounts).toBe(4000);
    expect(t.deductions).toBe(320000);
    expect(t.expectedCash).toBe(1180000);
    expect(t.actualCash).toBe(1175000);
    expect(t.shortOver).toBe(-5000);
    expect(peso(t.shortOver)).toBe("-₱50.00");
  });
});

describe("computeTotals — edge cases", () => {
  it("empty pump row is not counted", () => {
    const b = emptyBody();
    b.fuels = [{ name: "Regular", price: "58", pumps: [{ begin: "100", end: "" }, { begin: "", end: "" }] }];
    const t = computeTotals(b);
    expect(t.fuels[0].pumps.map((p) => p.liters)).toEqual([null, null]);
    expect(t.totalLiters).toBe(0);
    expect(t.gross).toBe(0);
  });
  it("negative liters are flagged and excluded", () => {
    const b = emptyBody();
    b.fuels = [{ name: "Diesel", price: "55", pumps: [{ begin: "600", end: "500" }, { begin: "0", end: "10" }] }];
    const t = computeTotals(b);
    expect(t.fuels[0].pumps[0]).toEqual({ liters: -10000, flag: "negative" });
    expect(t.totalLiters).toBe(1000);
    expect(t.warnings[0]).toMatch(/lower than beginning/);
  });
  it("large jump is flagged but counted", () => {
    const b = emptyBody();
    b.fuels = [{ name: "Diesel", price: "1", pumps: [{ begin: "0", end: "6000" }] }];
    const t = computeTotals(b, 5000);
    expect(t.fuels[0].pumps[0].flag).toBe("jump");
    expect(t.totalLiters).toBe(600000);
  });
  it("collections are shown but not in expected cash", () => {
    const b = emptyBody();
    b.collections = [{ from: "Old AR", amount: "500" }];
    const t = computeTotals(b);
    expect(t.collections).toBe(50000);
    expect(t.expectedCash).toBe(0);
  });
  it("no float drift on awkward decimals", () => {
    const b = emptyBody();
    b.fuels = [{ name: "P", price: "61.35", pumps: [{ begin: "0.10", end: "0.30" }] }];
    expect(computeTotals(b).fuels[0].amount).toBe(1227); // 0.2 L x 61.35 = 12.27
  });
});

describe("money", () => {
  it("parses decimal strings exactly", () => {
    expect(toHundredths("1,150.07")).toBe(115007);
    expect(toHundredths(".5")).toBe(50);
    expect(toHundredths("")).toBeNull();
    expect(toHundredths("1.234")).toBeNull();
    expect(toHundredths("abc")).toBeNull();
  });
});

describe("carry-over", () => {
  const fuels = [{ name: "Premium", pumpCount: 2, defaultPrice: "59.00" }];
  const body = (end: string, price = "60.00"): ReportBody => ({
    ...emptyBody(),
    fuels: [{ name: "Premium", price, pumps: [{ begin: "0", end }, { begin: "0", end: "" }] }],
  });
  const reports = [
    { id: 1, date: "2026-12-03", shift: 1, body: body("100") },
    { id: 2, date: "2026-12-03", shift: 2, body: body("200", "61.00") },
    { id: 3, date: "2026-12-04", shift: 1, body: body("300") },
  ];

  it("across shifts on the same day", () => {
    expect(previousReport(reports, "2026-12-04", 2)?.id).toBe(3);
  });
  it("across days (shift 1 takes previous day's last shift)", () => {
    const prev = previousReport(reports, "2026-12-04", 1)!;
    expect(prev.id).toBe(2);
    const b = newReportBody(fuels, prev);
    expect(b.fuels[0].pumps).toEqual([{ begin: "200", end: "" }, { begin: "", end: "" }]);
    expect(b.fuels[0].price).toBe("61.00");
    expect(carryNote(prev)).toBe("Beginning readings carried from 2026-12-03, shift 2");
  });
  it("first report uses default price and blank readings", () => {
    const b = newReportBody(fuels, previousReport(reports, "2026-12-01", 1));
    expect(b.fuels[0]).toEqual({ name: "Premium", price: "59.00", pumps: [{ begin: "", end: "" }, { begin: "", end: "" }] });
    expect(carryNote(null)).toMatch(/^First report/);
  });
  it("branch with 1 cutoff: only shift 1 valid, carries from previous day", () => {
    expect(validShift(1, 1)).toBe(true);
    expect(validShift(1, 2)).toBe(false);
    const one = [{ id: 9, date: "2026-12-03", shift: 1, body: body("450") }];
    expect(newReportBody(fuels, previousReport(one, "2026-12-04", 1)).fuels[0].pumps[0].begin).toBe("450");
  });
});

describe("access", () => {
  const staff: Me = { id: "s", name: "S", username: "s", role: "staff", branchIds: [1] };
  const acct: Me = { ...staff, id: "a", role: "accounting", branchIds: [] };
  const admin: Me = { ...staff, id: "x", role: "admin", branchIds: [] };
  const r = (status: "draft" | "submitted" | "returned" | "checked", branchId = 1) => ({ branchId, status, createdBy: "s" });

  it("staff edit own branch until checked", () => {
    expect(canEditReport(staff, r("submitted"))).toBe(true);
    expect(canEditReport(staff, r("checked"))).toBe(false);
    expect(canEditReport(staff, r("draft", 2))).toBe(false);
    expect(canEditReport(acct, r("draft"))).toBe(false);
    expect(canEditReport(admin, r("checked"))).toBe(true);
  });
  it("status transitions", () => {
    expect(canTransition(staff, r("draft"), "submitted")).toBe(true);
    expect(canTransition(staff, r("submitted"), "checked")).toBe(false);
    expect(canTransition(acct, r("submitted"), "checked")).toBe(true);
    expect(canTransition(acct, r("draft"), "checked")).toBe(false);
    expect(canTransition(acct, r("submitted"), "returned")).toBe(true);
    expect(canTransition(staff, r("returned"), "submitted")).toBe(true);
    expect(canTransition(staff, r("draft", 2), "submitted")).toBe(false);
  });
});

describe("password", () => {
  it("hash round-trip", async () => {
    const h = await hashPassword("pump-attendant-1");
    expect(await verifyPassword({ hash: h, password: "pump-attendant-1" })).toBe(true);
    expect(await verifyPassword({ hash: h, password: "wrong" })).toBe(false);
  });
});
