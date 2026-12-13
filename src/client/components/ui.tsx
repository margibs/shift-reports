import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";
import { peso } from "../../shared/money.ts";
import type { Status } from "../../shared/types.ts";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" | "danger"; size?: "md" | "sm" };
export function Button({ variant = "secondary", size = "md", className, ...p }: BtnProps) {
  return (
    <button
      {...p}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        size === "md" ? "min-h-12 px-5 text-base" : "min-h-10 px-3 text-sm",
        variant === "primary" && "bg-accent text-white hover:brightness-95 dark:text-[#1b1a18]",
        variant === "secondary" && "border border-line bg-surface text-ink hover:bg-sunken",
        variant === "ghost" && "text-muted hover:bg-sunken hover:text-ink",
        variant === "danger" && "border border-short/40 bg-surface text-short hover:bg-short-soft",
        className,
      )}
    />
  );
}

const fieldBase =
  "min-h-12 w-full rounded-xl border border-line bg-surface px-3 text-base text-ink placeholder:text-muted/70 focus:border-accent focus:outline-none disabled:bg-sunken disabled:text-ink/80";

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
      <span className="mb-1 block text-sm font-medium text-muted">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("rounded-2xl border border-line bg-surface p-4 sm:p-5", className)}>{children}</div>;
}

const statusStyle: Record<Status, string> = {
  draft: "bg-sunken text-muted",
  submitted: "bg-info-soft text-info",
  returned: "bg-warn-soft text-warn",
  checked: "bg-over-soft text-over",
};
const statusLabel: Record<Status, string> = { draft: "Draft", submitted: "Submitted", returned: "Returned", checked: "Checked ✓" };
export const StatusBadge = ({ status }: { status: Status }) => (
  <span className={cx("inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold", statusStyle[status])}>{statusLabel[status]}</span>
);

/** Short/Over: negative = Short (red), positive = Over (green). */
export function ShortOver({ value, className, label = true }: { value: number; className?: string; label?: boolean }) {
  const tone = value < 0 ? "text-short" : value > 0 ? "text-over" : "text-ink";
  const word = value < 0 ? "Short " : value > 0 ? "Over " : "";
  return <span className={cx("num font-semibold", tone, className)}>{label && word}{peso(Math.abs(value))}</span>;
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warn" | "short"; children: ReactNode }) {
  const t = { info: "bg-info-soft text-info", warn: "bg-warn-soft text-warn", short: "bg-short-soft text-short" }[tone];
  return <div role={tone === "short" ? "alert" : undefined} className={cx("rounded-xl px-4 py-3 text-sm", t)}>{children}</div>;
}

export function PageTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-bold tracking-tight">{children}</h1>
      {action}
    </div>
  );
}

export const fmtDate = (d: string) =>
  new Date(d + "T00:00:00").toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
export const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
