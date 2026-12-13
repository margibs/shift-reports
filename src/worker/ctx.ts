import { Hono, type Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { z } from "zod";
import type { Me } from "../shared/access.ts";

export type AppEnv = { Bindings: Env; Variables: { me: Me } };
export type Ctx = Context<AppEnv>;
export const router = () => new Hono<AppEnv>();

export const fail = (status: 400 | 401 | 403 | 404 | 409, message: string): never => {
  throw new HTTPException(status, { message });
};

/** Parse JSON body against a schema; 400 with the first issue on failure. */
export async function input<T extends z.ZodTypeAny>(c: Ctx, schema: T): Promise<z.infer<T>> {
  const parsed = schema.safeParse(await c.req.json().catch(() => null));
  if (parsed.success) return parsed.data;
  const i = parsed.error.issues[0];
  return fail(400, `${i.path.join(".") || "body"}: ${i.message}`);
}

export const sql = (c: Ctx, query: string, ...args: unknown[]) => c.env.DB.prepare(query).bind(...args);

export const now = () => new Date().toISOString();

export async function jumpThreshold(c: Ctx): Promise<number> {
  const row = await sql(c, "SELECT value FROM settings WHERE key = 'jump_threshold_liters'").first<{ value: string }>();
  return Number(row?.value) || 5000;
}

/** Staff only see their branches; everyone else sees all. Returns [sqlFragment, args]. */
export function branchFilter(me: Me, column = "branch_id"): [string, unknown[]] {
  if (me.role !== "staff") return ["1=1", []];
  if (!me.branchIds.length) return ["0=1", []];
  return [`${column} IN (${me.branchIds.map(() => "?").join(",")})`, me.branchIds];
}

export const requireReviewer = (c: Ctx) => {
  const r = c.get("me").role;
  if (r !== "admin" && r !== "accounting") fail(403, "Accounting or admin only");
};
export const requireAdmin = (c: Ctx) => {
  if (c.get("me").role !== "admin") fail(403, "Admin only");
};
