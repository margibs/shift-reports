import type { Role, Status } from "./types.ts";

// Single source of truth for who may do what. The Worker enforces it on every request;
// the SPA uses the same functions only to hide buttons.

export type Me = { id: string; name: string; username: string; role: Role; branchIds: number[] };
export type ReportAccess = { branchId: number; status: Status; createdBy: string | null };

export const canSeeBranch = (me: Me, branchId: number) =>
  me.role !== "staff" || me.branchIds.includes(branchId);

export const canEditReport = (me: Me, r: ReportAccess) =>
  me.role === "admin" || (me.role === "staff" && canSeeBranch(me, r.branchId) && r.status !== "checked");

export const canDeleteReport = (me: Me, r: ReportAccess) =>
  me.role === "admin" || (me.role === "staff" && r.status === "draft" && r.createdBy === me.id);

export const canReview = (me: Me) => me.role === "admin" || me.role === "accounting";

/** Allowed status changes. Admin content edits on a checked report are handled on save. */
export function canTransition(me: Me, r: ReportAccess, to: Status): boolean {
  if (!canSeeBranch(me, r.branchId)) return false;
  const from = r.status;
  if (to === "submitted" && (from === "draft" || from === "returned")) return me.role === "staff" || me.role === "admin";
  if ((to === "checked" || to === "returned") && from === "submitted") return canReview(me);
  if (to === "submitted" && from === "checked") return me.role === "admin"; // un-check
  return false;
}
