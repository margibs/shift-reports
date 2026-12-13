import { mulHundredths, toHundredths } from "../../shared/money.ts";
import { dateSchema } from "../../shared/schema.ts";
import type { ReportBody } from "../../shared/types.ts";
import { fail, requireReviewer, router, sql, type Ctx } from "../ctx.ts";

function range(c: Ctx): [string, string] {
  const { from, to } = c.req.query();
  if (!dateSchema.safeParse(from).success || !dateSchema.safeParse(to).success || from > to) fail(400, "from/to must be YYYY-MM-DD");
  return [from, to];
}
const n = (s: string) => toHundredths(s) ?? 0;

export const summary = router()
  .use(async (c, next) => { requireReviewer(c); await next(); })

  // One row per branch.
  .get("/monthly", async (c) => {
    const [from, to] = range(c);
    const { results } = await sql(c,
      `SELECT b.id AS branch_id, b.name AS branch_name,
              COUNT(r.id) AS shifts,
              COALESCE(SUM(r.total_liters), 0) AS total_liters,
              COALESCE(SUM(r.gross), 0) AS gross,
              COALESCE(SUM(r.short_over), 0) AS short_over,
              COALESCE(SUM(r.status = 'checked'), 0) AS checked
         FROM branches b
         LEFT JOIN shift_reports r ON r.branch_id = b.id AND r.report_date BETWEEN ? AND ?
        WHERE b.active = 1
        GROUP BY b.id ORDER BY b.name`, from, to).all();
    return c.json(results);
  })

  // One row per shift for one branch.
  .get("/branch", async (c) => {
    const [from, to] = range(c);
    const { results } = await sql(c,
      `SELECT id, report_date, shift_no, status, total_liters, gross, deductions, actual_cash, expected_cash, short_over, collections
         FROM shift_reports WHERE branch_id = ? AND report_date BETWEEN ? AND ?
        ORDER BY report_date, shift_no`, Number(c.req.query("branch")), from, to).all();
    return c.json(results);
  })

  // Every discount, POS, expense, lubricant, AR and collection line in range.
  .get("/items", async (c) => {
    const [from, to] = range(c);
    const branch = c.req.query("branch");
    const { results } = await sql(c,
      `SELECT r.id, b.name AS branch_name, r.report_date, r.shift_no, r.body
         FROM shift_reports r JOIN branches b ON b.id = r.branch_id
        WHERE r.report_date BETWEEN ? AND ? ${branch ? "AND r.branch_id = ?" : ""}
        ORDER BY r.report_date, r.shift_no, b.name`, from, to, ...(branch ? [Number(branch)] : []))
      .all<{ id: number; branch_name: string; report_date: string; shift_no: number; body: string }>();

    const rows = results.flatMap((r) => {
      const b = JSON.parse(r.body) as ReportBody;
      const base = { reportId: r.id, branch: r.branch_name, date: r.report_date, shift: r.shift_no };
      return [
        ...b.lubricants.map((x) => ({ ...base, type: "Lubricant/other", description: `${x.item} (${x.qty} × ${x.price})`, amount: mulHundredths(n(x.qty), n(x.price)) })),
        ...b.discounts.map((x) => ({ ...base, type: "Discount", description: `${x.name} · ${x.fuel} ${x.liters} L × ₱${x.pesoOff}`, amount: mulHundredths(n(x.liters), n(x.pesoOff)) })),
        ...b.pos.map((x) => ({ ...base, type: `POS · ${x.type}`, description: x.ref, amount: n(x.amount) })),
        ...b.receivables.map((x) => ({ ...base, type: "Accounts receivable", description: x.customer, amount: n(x.amount) })),
        ...b.expenses.map((x) => ({ ...base, type: `Expense · ${x.category}`, description: x.description, amount: n(x.amount) })),
        ...b.collections.map((x) => ({ ...base, type: "Collection", description: x.from, amount: n(x.amount) })),
      ];
    });
    return c.json(rows);
  });
