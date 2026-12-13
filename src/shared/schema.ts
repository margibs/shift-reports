import { z } from "zod";
import { isValidDecimal } from "./money.ts";

// Request validation at the API boundary.

const dec = z.string().max(20).refine(isValidDecimal, "Must be a number with up to 2 decimals");
const txt = z.string().max(200);
const rows = <T extends z.ZodTypeAny>(t: T) => z.array(t).max(200);

export const reportBodySchema = z.object({
  fuels: z.array(z.object({
    name: txt,
    price: dec,
    pumps: z.array(z.object({ begin: dec, end: dec })).max(20),
  })).max(10),
  lubricants: rows(z.object({ item: txt, qty: dec, price: dec })),
  discounts: rows(z.object({ name: txt, fuel: txt, liters: dec, pesoOff: dec })),
  pos: rows(z.object({ type: txt, ref: txt, amount: dec })),
  expenses: rows(z.object({ category: txt, description: txt, amount: dec })),
  collections: rows(z.object({ from: txt, amount: dec })),
  receivables: rows(z.object({ customer: txt, amount: dec })),
  cash: z.record(z.string(), z.string().regex(/^\d{0,6}$/, "Whole number")),
  coinsOther: dec,
  notes: z.string().max(5000),
});

export const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const createReportSchema = z.object({
  branchId: z.number().int().positive(),
  date: dateSchema,
  shift: z.number().int().min(1).max(2),
});

export const saveReportSchema = z.object({ body: reportBodySchema, version: z.number().int() });

export const transitionSchema = z.object({
  to: z.enum(["submitted", "checked", "returned"]),
  comment: z.string().max(1000).optional(),
});

export const branchSchema = z.object({
  name: z.string().min(1).max(100),
  shiftsPerDay: z.union([z.literal(1), z.literal(2)]),
  active: z.boolean(),
  fuels: z.array(z.object({
    name: z.string().min(1).max(50),
    pumpCount: z.number().int().min(1).max(20),
    defaultPrice: dec,
    active: z.boolean(),
  })).min(1).max(10),
});

export const userCreateSchema = z.object({
  username: z.string().min(3).max(40).regex(/^[a-z0-9._]+$/, "lowercase letters, numbers, . and _"),
  name: z.string().min(1).max(100),
  password: z.string().min(8).max(128),
  role: z.enum(["admin", "accounting", "staff"]),
  branchIds: z.array(z.number().int()).max(100),
});

export const userUpdateSchema = z.object({
  name: z.string().min(1).max(100),
  role: z.enum(["admin", "accounting", "staff"]),
  active: z.boolean(),
  branchIds: z.array(z.number().int()).max(100),
  password: z.string().min(8).max(128).optional(),
});

export const categorySchema = z.object({ name: z.string().min(1).max(60), active: z.boolean() });
