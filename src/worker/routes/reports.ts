import { canDeleteReport, canEditReport, canSeeBranch, canTransition } from "../../shared/access.ts";
import { computeTotals } from "../../shared/calc.ts";
import { carryNote, newReportBody, previousReport, validShift } from "../../shared/carryover.ts";
import { createReportSchema, dateSchema, saveReportSchema, transitionSchema } from "../../shared/schema.ts";
import type { ReportBody, Status } from "../../shared/types.ts";
import { branchFilter, fail, input, jumpThreshold, now, router, sql, type Ctx } from "../ctx.ts";

export type ReportRow = {
  id: number; branch_id: number; branch_name: string; shifts_per_day: number;
  report_date: string; shift_no: number; status: Status; return_comment: string | null;
  body: string; version: number; carried_from_report_id: number | null;
  total_liters: number; gross: number; deductions: number; expected_cash: number;
  actual_cash: number; short_over: number; collections: number;
  created_by: string | null; created_at: string; updated_at: string;
  submitted_at: string | null; checked_at: string | null; checked_by_name: string | null;
};

const totalsColumns = (body: ReportBody, jump: number) => {
  const t = computeTotals(body, jump);
  return [t.totalLiters, t.gross, t.deductions, t.expectedCash, t.actualCash, t.shortOver, t.collections];
};

async function loadReport(c: Ctx, id: number) {
  const r = await sql(c,
    `SELECT r.*, b.name AS branch_name, b.shifts_per_day, u.name AS checked_by_name
       FROM shift_reports r JOIN branches b ON b.id = r.branch_id
       LEFT JOIN "user" u ON u.id = r.checked_by
      WHERE r.id = ?`, id).first<ReportRow>();
  if (!r || !canSeeBranch(c.get("me"), r.branch_id)) fail(404, "Report not found");
  return r!;
}
const accessOf = (r: ReportRow) => ({ branchId: r.branch_id, status: r.status, createdBy: r.created_by });

export const reports = router()
  // List, filtered to what the caller may see.
  .get("/", async (c) => {
    const me = c.get("me");
    const [bf, bargs] = branchFilter(me, "r.branch_id");
    const where = [bf];
    const args: unknown[] = [...bargs];
    const { status, branch, from, to, shift, result } = c.req.query();
    if (status) { where.push("r.status = ?"); args.push(status); }
    if (shift === "1" || shift === "2") { where.push("r.shift_no = ?"); args.push(Number(shift)); }
    if (result === "short") where.push("r.short_over < 0");
    if (result === "over") where.push("r.short_over > 0");
    if (result === "balanced") where.push("r.short_over = 0");
    if (branch) { where.push("r.branch_id = ?"); args.push(Number(branch)); }
    if (from && dateSchema.safeParse(from).success) { where.push("r.report_date >= ?"); args.push(from); }
    if (to && dateSchema.safeParse(to).success) { where.push("r.report_date <= ?"); args.push(to); }
    const { results } = await sql(c,
      `SELECT r.id, r.branch_id, b.name AS branch_name, r.report_date, r.shift_no, r.status,
              r.total_liters, r.gross, r.deductions, r.expected_cash, r.actual_cash, r.short_over, r.collections, r.updated_at
         FROM shift_reports r JOIN branches b ON b.id = r.branch_id
        WHERE ${where.join(" AND ")}
        ORDER BY r.report_date DESC, r.shift_no DESC, b.name LIMIT 500`, ...args).all();
    return c.json(results);
  })

  // Create with carry-over from the latest earlier report for the branch.
  .post("/", async (c) => {
    const me = c.get("me");
    const { branchId, date, shift } = await input(c, createReportSchema);
    if (me.role === "accounting") fail(403, "Accounting cannot create reports");
    if (!canSeeBranch(me, branchId)) fail(403, "Not assigned to this branch");
    const branch = await sql(c, "SELECT shifts_per_day, active FROM branches WHERE id = ?", branchId)
      .first<{ shifts_per_day: number; active: number }>();
    if (!branch?.active) fail(404, "Branch not found");
    if (!validShift(branch!.shifts_per_day, shift)) fail(400, `This branch has ${branch!.shifts_per_day} shift(s) per day`);

    const existing = await sql(c, "SELECT id FROM shift_reports WHERE branch_id = ? AND report_date = ? AND shift_no = ?",
      branchId, date, shift).first<{ id: number }>();
    if (existing) return c.json({ id: existing.id, existing: true }, 409);

    const [{ results: fuels }, { results: candidates }] = await c.env.DB.batch([
      sql(c, "SELECT fuel_name AS name, pump_count AS pumpCount, default_price AS defaultPrice FROM branch_fuels WHERE branch_id = ? AND active = 1 ORDER BY sort_order, id", branchId),
      sql(c, "SELECT id, report_date AS date, shift_no AS shift, body FROM shift_reports WHERE branch_id = ? AND report_date <= ? ORDER BY report_date DESC, shift_no DESC LIMIT 3", branchId, date),
    ]) as [D1Result<{ name: string; pumpCount: number; defaultPrice: string }>, D1Result<{ id: number; date: string; shift: number; body: string }>];
    const prevRow = previousReport(candidates, date, shift);
    const prev = prevRow && { ...prevRow, body: JSON.parse(prevRow.body) as ReportBody };
    const body = newReportBody(fuels, prev);

    const [ins] = await c.env.DB.batch([
      sql(c, `INSERT INTO shift_reports (branch_id, report_date, shift_no, body, carried_from_report_id,
                total_liters, gross, deductions, expected_cash, actual_cash, short_over, collections,
                created_by, updated_by)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
        branchId, date, shift, JSON.stringify(body), prev?.id ?? null, ...totalsColumns(body, await jumpThreshold(c)), me.id, me.id),
      sql(c, "INSERT INTO audit_log (report_id, user_id, action, detail) VALUES (last_insert_rowid(), ?, 'create', ?)",
        me.id, carryNote(prev)),
    ]);
    return c.json({ id: (ins.results[0] as { id: number }).id }, 201);
  })

  .get("/:id{[0-9]+}", async (c) => {
    const me = c.get("me");
    const r = await loadReport(c, Number(c.req.param("id")));
    const body = JSON.parse(r.body) as ReportBody;
    const [{ results: audit }, prevRes] = await c.env.DB.batch([
      sql(c, `SELECT a.action, a.detail, a.at, u.name AS user_name FROM audit_log a
                LEFT JOIN "user" u ON u.id = a.user_id WHERE a.report_id = ? ORDER BY a.id DESC LIMIT 100`, r.id),
      sql(c, "SELECT report_date AS date, shift_no AS shift, body FROM shift_reports WHERE id = ?", r.carried_from_report_id ?? -1),
    ]);
    const prev = prevRes.results[0] as { date: string; shift: number; body: string } | undefined;

    // Warn when the earlier report's ending readings changed after carry-over.
    const mismatches: string[] = [];
    if (prev) {
      const pb = JSON.parse(prev.body) as ReportBody;
      for (const f of body.fuels) {
        const pf = pb.fuels.find((x) => x.name === f.name);
        f.pumps.forEach((p, i) => {
          const end = pf?.pumps[i]?.end ?? "";
          if (end !== "" && p.begin !== end) mismatches.push(`${f.name} pump ${i + 1}: beginning ${p.begin || "(blank)"} ≠ previous ending ${end}`);
        });
      }
    }
    return c.json({
      ...r, body,
      carriedFrom: prev ? { date: prev.date, shift: prev.shift } : null,
      carryNote: carryNote(prev ?? null),
      mismatches, audit,
      jumpLiters: await jumpThreshold(c),
      can: {
        edit: canEditReport(me, accessOf(r)),
        delete: canDeleteReport(me, accessOf(r)),
        submit: canTransition(me, accessOf(r), "submitted") && r.status !== "checked",
        check: canTransition(me, accessOf(r), "checked"),
        ret: canTransition(me, accessOf(r), "returned"),
        uncheck: r.status === "checked" && canTransition(me, accessOf(r), "submitted"),
      },
    });
  })

  // Save (autosave). Optimistic lock on version. Totals recomputed here, never trusted from client.
  .put("/:id{[0-9]+}", async (c) => {
    const me = c.get("me");
    const { body, version } = await input(c, saveReportSchema);
    const r = await loadReport(c, Number(c.req.param("id")));
    if (!canEditReport(me, accessOf(r))) fail(403, r.status === "checked" ? "Report is checked and locked" : "Not allowed to edit");
    if (r.version !== version) return c.json({ error: "conflict", version: r.version }, 409);

    const uncheck = r.status === "checked"; // only admins reach here for checked reports
    const t = totalsColumns(body as ReportBody, await jumpThreshold(c));
    const stmts = [
      sql(c, `UPDATE shift_reports SET body = ?, version = version + 1,
                total_liters = ?, gross = ?, deductions = ?, expected_cash = ?, actual_cash = ?, short_over = ?, collections = ?,
                updated_by = ?, updated_at = ?
                ${uncheck ? ", status = 'submitted', checked_by = NULL, checked_at = NULL" : ""}
              WHERE id = ? AND version = ?`,
        JSON.stringify(body), ...t, me.id, now(), r.id, version),
      // One "edit" audit row per user per 15 minutes, so autosave doesn't flood the log.
      sql(c, `INSERT INTO audit_log (report_id, user_id, action)
              SELECT ?, ?, 'edit' WHERE NOT EXISTS (
                SELECT 1 FROM audit_log WHERE report_id = ? AND user_id = ? AND action = 'edit'
                  AND at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-15 minutes'))`, r.id, me.id, r.id, me.id),
    ];
    if (uncheck) stmts.push(sql(c, "INSERT INTO audit_log (report_id, user_id, action, detail) VALUES (?, ?, 'uncheck', 'Edited by admin; check cleared')", r.id, me.id));
    const [upd] = await c.env.DB.batch(stmts);
    if (!upd.meta.changes) return c.json({ error: "conflict" }, 409);
    return c.json({ version: version + 1, status: uncheck ? "submitted" : r.status });
  })

  .post("/:id{[0-9]+}/status", async (c) => {
    const me = c.get("me");
    const { to, comment } = await input(c, transitionSchema);
    const r = await loadReport(c, Number(c.req.param("id")));
    if (!canTransition(me, accessOf(r), to)) fail(403, `Cannot change ${r.status} → ${to}`);
    if (to === "returned" && !comment?.trim()) fail(400, "A comment is required when returning a report");
    const set =
      to === "submitted" ? "submitted_by = ?2, submitted_at = ?3, checked_by = NULL, checked_at = NULL"
      : to === "checked" ? "checked_by = ?2, checked_at = ?3"
      : "return_comment = ?4, checked_by = NULL, checked_at = NULL";
    const action = r.status === "checked" && to === "submitted" ? "uncheck" : to === "submitted" ? "submit" : to === "checked" ? "check" : "return";
    await c.env.DB.batch([
      sql(c, `UPDATE shift_reports SET status = ?1, version = version + 1, ${set} WHERE id = ?5 AND status = ?6`,
        to, me.id, now(), comment ?? null, r.id, r.status),
      sql(c, "INSERT INTO audit_log (report_id, user_id, action, detail) VALUES (?, ?, ?, ?)", r.id, me.id, action, comment ?? null),
    ]);
    return c.json({ ok: true });
  })

  .delete("/:id{[0-9]+}", async (c) => {
    const r = await loadReport(c, Number(c.req.param("id")));
    if (!canDeleteReport(c.get("me"), accessOf(r))) fail(403, "Not allowed to delete");
    await c.env.DB.batch([
      sql(c, "DELETE FROM audit_log WHERE report_id = ?", r.id),
      sql(c, "DELETE FROM shift_reports WHERE id = ?", r.id),
    ]);
    return c.json({ ok: true });
  });
