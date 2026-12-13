import { z } from "zod";
import { hashPassword } from "../../shared/password.ts";
import { branchSchema, categorySchema, userCreateSchema, userUpdateSchema } from "../../shared/schema.ts";
import { fail, input, now, requireAdmin, router, sql, type Ctx } from "../ctx.ts";

// branch referenced by name (unique) so a new branch and its fuels insert in one atomic batch
const fuelInserts = (c: Ctx, branchName: string, fuels: z.infer<typeof branchSchema>["fuels"]) =>
  fuels.map((f, i) =>
    sql(c, `INSERT INTO branch_fuels (branch_id, fuel_name, pump_count, default_price, sort_order, active)
            VALUES ((SELECT id FROM branches WHERE name = ?), ?, ?, ?, ?, ?)`,
      branchName, f.name, f.pumpCount, f.defaultPrice, i, f.active ? 1 : 0));

const branchInserts = (c: Ctx, userId: string, branchIds: number[]) =>
  branchIds.map((b) => sql(c, "INSERT OR IGNORE INTO user_branches (user_id, branch_id) VALUES (?, ?)", userId, b));

export const admin = router()
  .use(async (c, next) => { requireAdmin(c); await next(); })

  // ---------- branches ----------
  .get("/branches", async (c) => {
    const [{ results: branches }, { results: fuels }] = await c.env.DB.batch([
      sql(c, "SELECT id, name, shifts_per_day AS shiftsPerDay, active FROM branches ORDER BY name"),
      sql(c, "SELECT branch_id, fuel_name AS name, pump_count AS pumpCount, default_price AS defaultPrice, active FROM branch_fuels ORDER BY sort_order, id"),
    ]) as [D1Result<{ id: number }>, D1Result<{ branch_id: number }>];
    return c.json(branches.map((b) => ({ ...b, fuels: fuels.filter((f) => f.branch_id === b.id) })));
  })
  .post("/branches", async (c) => {
    const b = await input(c, branchSchema);
    await c.env.DB.batch([
      sql(c, "INSERT INTO branches (name, shifts_per_day, active) VALUES (?, ?, ?)", b.name, b.shiftsPerDay, b.active ? 1 : 0),
      ...fuelInserts(c, b.name, b.fuels),
    ]).catch(() => fail(409, "A branch with that name already exists"));
    return c.json({ ok: true }, 201);
  })
  .put("/branches/:id{[0-9]+}", async (c) => {
    const id = Number(c.req.param("id"));
    const b = await input(c, branchSchema);
    // Reports keep their own copy of fuel names/pumps, so replacing the config is safe.
    await c.env.DB.batch([
      sql(c, "UPDATE branches SET name = ?, shifts_per_day = ?, active = ? WHERE id = ?", b.name, b.shiftsPerDay, b.active ? 1 : 0, id),
      sql(c, "DELETE FROM branch_fuels WHERE branch_id = ?", id),
      ...fuelInserts(c, b.name, b.fuels),
    ]);
    return c.json({ ok: true });
  })

  // ---------- users ----------
  .get("/users", async (c) => {
    const [{ results: users }, { results: links }] = await c.env.DB.batch([
      sql(c, `SELECT id, name, username, role, active FROM "user" ORDER BY role, name`),
      sql(c, "SELECT user_id, branch_id FROM user_branches"),
    ]) as [D1Result<{ id: string }>, D1Result<{ user_id: string; branch_id: number }>];
    return c.json(users.map((u) => ({ ...u, branchIds: links.filter((l) => l.user_id === u.id).map((l) => l.branch_id) })));
  })
  .post("/users", async (c) => {
    const u = await input(c, userCreateSchema);
    const id = crypto.randomUUID();
    const ts = now();
    await c.env.DB.batch([
      sql(c, `INSERT INTO "user" (id, name, email, emailVerified, createdAt, updatedAt, username, displayUsername, role, active)
              VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, 1)`, id, u.name, `${u.username}@users.local`, ts, ts, u.username, u.username, u.role),
      sql(c, `INSERT INTO "account" (id, accountId, providerId, userId, password, createdAt, updatedAt)
              VALUES (?, ?, 'credential', ?, ?, ?, ?)`, crypto.randomUUID(), id, id, await hashPassword(u.password), ts, ts),
      ...branchInserts(c, id, u.branchIds),
    ]).catch(() => fail(409, "Username already taken"));
    return c.json({ id }, 201);
  })
  .put("/users/:id", async (c) => {
    const id = c.req.param("id");
    const u = await input(c, userUpdateSchema);
    if (id === c.get("me").id && (u.role !== "admin" || !u.active)) fail(400, "You can't remove your own admin access");
    const stmts = [
      sql(c, `UPDATE "user" SET name = ?, role = ?, active = ?, updatedAt = ? WHERE id = ?`, u.name, u.role, u.active ? 1 : 0, now(), id),
      sql(c, "DELETE FROM user_branches WHERE user_id = ?", id),
      ...branchInserts(c, id, u.branchIds),
    ];
    if (u.password) stmts.push(sql(c, `UPDATE "account" SET password = ?, updatedAt = ? WHERE userId = ? AND providerId = 'credential'`, await hashPassword(u.password), now(), id));
    if (!u.active || u.password) stmts.push(sql(c, `DELETE FROM "session" WHERE userId = ?`, id)); // force re-login
    await c.env.DB.batch(stmts);
    return c.json({ ok: true });
  })

  // ---------- expense categories & settings ----------
  .post("/categories", async (c) => {
    const k = await input(c, categorySchema);
    await sql(c, "INSERT INTO expense_categories (name, sort_order, active) VALUES (?, (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM expense_categories), ?)", k.name, k.active ? 1 : 0)
      .run().catch(() => fail(409, "Category already exists"));
    return c.json({ ok: true }, 201);
  })
  .put("/categories/:id{[0-9]+}", async (c) => {
    const k = await input(c, categorySchema);
    await sql(c, "UPDATE expense_categories SET name = ?, active = ? WHERE id = ?", k.name, k.active ? 1 : 0, Number(c.req.param("id"))).run();
    return c.json({ ok: true });
  })
  .put("/settings", async (c) => {
    const s = await input(c, z.object({ jumpThresholdLiters: z.number().int().min(100).max(100000) }));
    await sql(c, "INSERT INTO settings (key, value) VALUES ('jump_threshold_liters', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", String(s.jumpThresholdLiters)).run();
    return c.json({ ok: true });
  });
