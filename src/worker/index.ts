import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { Role } from "../shared/types.ts";
import { createAuth } from "./auth.ts";
import { sql, type AppEnv } from "./ctx.ts";
import { admin } from "./routes/admin.ts";
import { reports } from "./routes/reports.ts";
import { summary } from "./routes/summary.ts";

// Static Assets serve the SPA; only /api/* reaches this Worker (see wrangler.jsonc).
const app = new Hono<AppEnv>()
  // CSRF defence in depth: writes must come from this site (browsers always send Origin on these).
  .use("/api/*", async (c, next) => {
    const origin = c.req.header("origin");
    if (c.req.method !== "GET" && c.req.method !== "HEAD" && origin && origin !== new URL(c.req.url).origin)
      return c.json({ error: "Cross-site request blocked" }, 403);
    await next();
  })
  // Better Auth handles sign-in/out/session. Registered first so the session gate below doesn't apply.
  .on(["GET", "POST"], "/api/auth/*", (c) => createAuth(c.env, c.req.url).handler(c.req.raw))

  // Session gate for every other API route.
  .use("/api/*", async (c, next) => {
    const session = await createAuth(c.env, c.req.url).api.getSession({ headers: c.req.raw.headers });
    if (!session) return c.json({ error: "Not signed in" }, 401);
    const [userRes, branchRes] = await c.env.DB.batch([
      sql(c, `SELECT id, name, username, role, active FROM "user" WHERE id = ?`, session.user.id),
      sql(c, "SELECT branch_id FROM user_branches WHERE user_id = ?", session.user.id),
    ]);
    const u = userRes.results[0] as { id: string; name: string; username: string; role: Role; active: number } | undefined;
    if (!u?.active) return c.json({ error: "Account disabled" }, 401);
    c.set("me", { id: u.id, name: u.name, username: u.username, role: u.role,
      branchIds: (branchRes.results as { branch_id: number }[]).map((b) => b.branch_id) });
    await next();
  })

  // Bootstrap data for the SPA: who am I, which branches/fuels can I use, categories, settings.
  .get("/api/me", async (c) => {
    const me = c.get("me");
    const [{ results: branches }, { results: fuels }, { results: categories }, setting] = await c.env.DB.batch([
      sql(c, "SELECT id, name, shifts_per_day AS shiftsPerDay FROM branches WHERE active = 1 ORDER BY name"),
      sql(c, "SELECT branch_id, fuel_name AS name, pump_count AS pumpCount FROM branch_fuels WHERE active = 1 ORDER BY sort_order, id"),
      sql(c, "SELECT id, name, active FROM expense_categories ORDER BY sort_order, name"),
      sql(c, "SELECT value FROM settings WHERE key = 'jump_threshold_liters'"),
    ]) as [D1Result<{ id: number }>, D1Result<{ branch_id: number }>, D1Result, D1Result<{ value: string }>];
    const visible = branches.filter((b) => me.role !== "staff" || me.branchIds.includes(b.id));
    return c.json({
      me,
      branches: visible.map((b) => ({ ...b, fuels: fuels.filter((f) => f.branch_id === b.id) })),
      categories,
      jumpLiters: Number(setting.results[0]?.value) || 5000,
    });
  })

  .route("/api/reports", reports)
  .route("/api/summary", summary)
  .route("/api/admin", admin)
  .all("/api/*", (c) => c.json({ error: "Not found" }, 404))

  .onError((err, c) => {
    if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
    console.error(err);
    return c.json({ error: "Server error" }, 500);
  });

export default app;
