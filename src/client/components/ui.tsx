import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";
import { CheckCircle, Info, WarningCircle, XCircle } from "@phosphor-icons/react";
import { peso } from "../../shared/money.ts";
import type { Status } from "../../shared/types.ts";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" | "danger"; size?: "md" | "sm" };
export function Button({ variant = "secondary", size = "md", className, ...p }: BtnProps) {
  return (
    <button
      {...p}
      className={cx(
        "inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg font-semibold transition-[background-color,filter,color] duration-200 disabled:cursor-not-allowed disabled:opacity-50",
        size === "md" ? "min-h-12 px-5 text-base" : "min-h-10 px-3 text-sm",
        variant === "primary" && "bg-cta text-on-cta shadow-sm hover:brightness-110",
        variant === "secondary" && "border border-line bg-surface text-ink shadow-xs hover:bg-sunken",
        variant === "ghost" && "text-muted hover:bg-sunken hover:text-ink",
        variant === "danger" && "border border-short/40 bg-surface text-short hover:bg-short-soft",
        className,
      )}
    />
  );
}

const fieldBase =
  "min-h-12 w-full rounded-lg border border-line bg-surface px-3 text-base text-ink shadow-xs transition-colors placeholder:text-muted/70 hover:border-muted/50 focus:border-accent focus:outline-none focus:ring-3 focus:ring-accent/15 disabled:bg-sunken disabled:text-ink/80 disabled:shadow-none";

export function Input({ className, invalid, ...p }: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return <input {...p} aria-invalid={invalid || undefined} className={cx(fieldBase, invalid && "border-short bg-short-soft", className)} />;
}

/** Decimal input: numeric keypad, right-aligned, tabular digits. Value stays a string. */
export function NumInput({ className, ...p }: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return <Input inputMode="decimal" autoComplete="off" {...p} className={cx("num text-right", className)} />;
}

export function Select({ className, children, ...p }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...p} className={cx(fieldBase, "pr-8", className)}>{children}</select>;
}

export function Field({ label, children, hint, className }: { label: string; children: ReactNode; hint?: string; className?: string }) {
  return (
    <label className={cx("block", className)}>
      <span className="mb-1.5 block text-sm font-medium text-ink">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("rounded-xl border border-line bg-surface p-4 shadow-xs sm:p-5", className)}>{children}</div>;
}

const statusStyle: Record<Status, string> = {
  draft: "border-line bg-sunken text-muted",
  submitted: "border-info/20 bg-info-soft text-info",
  returned: "border-warn/25 bg-warn-soft text-warn",
  checked: "border-over/20 bg-over-soft text-over",
};
const statusLabel: Record<Status, string> = { draft: "Draft", submitted: "Submitted", returned: "Returned", checked: "Checked" };
export const StatusBadge = ({ status }: { status: Status }) => (
  <span className={cx("inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-semibold", statusStyle[status])}>
    {status === "checked" ? <CheckCircle aria-hidden size={14} weight="fill" /> : <span aria-hidden className="size-1.5 rounded-full bg-current" />}
    {statusLabel[status]}
  </span>
);

/** Short/Over: negative = Short (red), positive = Over (green). */
export function ShortOver({ value, className, label = true }: { value: number; className?: string; label?: boolean }) {
  const tone = value < 0 ? "text-short" : value > 0 ? "text-over" : "text-ink";
  const word = value < 0 ? "Short " : value > 0 ? "Over " : "";
  return <span className={cx("num font-semibold", tone, className)}>{label && word}{peso(Math.abs(value))}</span>;
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warn" | "short"; children: ReactNode }) {
  const t = { info: "border-info/15 bg-info-soft text-info", warn: "border-warn/20 bg-warn-soft text-warn", short: "border-short/20 bg-short-soft text-short" }[tone];
  const Icon = { info: Info, warn: WarningCircle, short: XCircle }[tone];
  return (
    <div role={tone === "short" ? "alert" : undefined} className={cx("flex gap-2.5 rounded-lg border px-3.5 py-3 text-sm", t)}>
      <Icon aria-hidden size={18} weight="fill" className="mt-px shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function PageTitle({ children, action, sub }: { children: ReactNode; action?: ReactNode; sub?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-[1.75rem]">{children}</h1>
        {sub && <p className="mt-0.5 text-muted">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

/** One KPI tile: small caps label, large tabular figure, optional supporting line. */
export function Stat({ label, value, sub, className }: { label: string; value: ReactNode; sub?: ReactNode; className?: string }) {
  return (
    <div className={cx("rounded-xl border border-line bg-surface px-4 py-3.5 shadow-xs", className)}>
      <div className="text-xs font-semibold uppercase tracking-wider text-muted">{label}</div>
      <div className="num mt-1 text-xl font-semibold tracking-tight sm:text-2xl">{value}</div>
      {sub && <div className="num mt-0.5 text-sm text-muted">{sub}</div>}
    </div>
  );
}

export const fmtDate = (d: string) =>
  new Date(d + "T00:00:00").toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
export const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
