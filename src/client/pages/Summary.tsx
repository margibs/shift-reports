import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { amount, liters, manilaToday, peso } from "../../shared/money.ts";
import type { Status } from "../../shared/types.ts";
import { Button, cx, Field, Input, Notice, PageTitle, Select, ShortOver, StatusBadge } from "../components/ui.tsx";
import { api, errorMessage } from "../lib/api.ts";
import { downloadCsv } from "../lib/csv.ts";
import { useSession } from "../lib/session.tsx";

type Tab = "monthly" | "branch" | "items";
type MonthlyRow = { branch_id: number; branch_name: string; shifts: number; total_liters: number; gross: number; short_over: number; checked: number };
type BranchRow = { id: number; report_date: string; shift_no: number; status: Status; total_liters: number; gross: number; deductions: number; expected_cash: number; actual_cash: number; short_over: number; collections: number };
type ItemRow = { reportId: number; branch: string; date: string; shift: number; type: string; description: string; amount: number };

const lastDay = (m: string) => { const [y, mo] = m.split("-").map(Number); return `${m}-${String(new Date(y, mo, 0).getDate()).padStart(2, "0")}`; };
const sum = <T,>(rows: T[], f: (r: T) => number) => rows.reduce((t, r) => t + f(r), 0);

export function Summary() {
  const { boot } = useSession();
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as Tab) || "monthly";
  const month = params.get("month") || manilaToday().slice(0, 7);
  const custom = params.get("custom") === "1";
  const from = custom ? params.get("from") || `${month}-01` : `${month}-01`;
  const to = custom ? params.get("to") || lastDay(month) : lastDay(month);
  const branch = params.get("branch") || (tab === "branch" ? String(boot.branches[0]?.id ?? "") : "");
  const [rows, setRows] = useState<any[] | null>(null);
  const [error, setError] = useState("");

  const set = (patch: Record<string, string>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) v ? p.set(k, v) : p.delete(k);
    setParams(p, { replace: true });
  };

  useEffect(() => {
    const q = new URLSearchParams({ from, to });
    if (branch && tab !== "monthly") q.set("branch", branch);
    setRows(null);
    setError("");
    api<any[]>(`/api/summary/${tab}?${q}`).then(setRows, (e) => setError(errorMessage(e)));
  }, [tab, from, to, branch]);

  const branchName = boot.branches.find((b) => String(b.id) === branch)?.name ?? "All branches";
  const period = `${from}_to_${to}`;

  function exportCsv() {
    if (!rows) return;
    if (tab === "monthly") {
      const r = rows as MonthlyRow[];
      downloadCsv(`monthly-summary_${period}.csv`, ["Branch", "Shifts", "Liters", "Gross sales", "Short/Over", "Checked"], [
        ...r.map((x) => [x.branch_name, x.shifts, liters(x.total_liters), amount(x.gross), amount(x.short_over), `${x.checked}/${x.shifts}`]),
        ["TOTAL", sum(r, (x) => x.shifts), liters(sum(r, (x) => x.total_liters)), amount(sum(r, (x) => x.gross)), amount(sum(r, (x) => x.short_over)), ""],
      ]);
    } else if (tab === "branch") {
      const r = rows as BranchRow[];
      downloadCsv(`${branchName}_${period}.csv`, ["Date", "Shift", "Liters", "Gross", "Deductions", "Expected cash", "Actual cash", "Short/Over", "Collections", "Checked"], [
        ...r.map((x) => [x.report_date, x.shift_no, liters(x.total_liters), amount(x.gross), amount(x.deductions), amount(x.expected_cash), amount(x.actual_cash), amount(x.short_over), amount(x.collections), x.status === "checked" ? "Yes" : "No"]),
        ["TOTAL", "", liters(sum(r, (x) => x.total_liters)), amount(sum(r, (x) => x.gross)), amount(sum(r, (x) => x.deductions)), amount(sum(r, (x) => x.expected_cash)), amount(sum(r, (x) => x.actual_cash)), amount(sum(r, (x) => x.short_over)), amount(sum(r, (x) => x.collections)), ""],
      ]);
    } else {
      const r = rows as ItemRow[];
      downloadCsv(`line-items_${branchName}_${period}.csv`, ["Branch", "Date", "Shift", "Type", "Description", "Amount"],
        r.map((x) => [x.branch, x.date, x.shift, x.type, x.description, amount(x.amount)]));
    }
  }

  const th = "bg-sunken px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wider text-muted";
  const td = "px-3 py-2.5";
  return (
    <>
      <PageTitle action={<Button onClick={exportCsv} disabled={!rows?.length}>Export CSV</Button>}>Summary</PageTitle>

      <div className="mb-4 flex gap-1 overflow-x-auto rounded-lg border border-line bg-sunken p-1" role="tablist">
        {([["monthly", "All branches"], ["branch", "One branch, by shift"], ["items", "Line items to check"]] as [Tab, string][]).map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => set({ tab: k })}
            className={cx("min-h-10 flex-1 cursor-pointer whitespace-nowrap rounded-md px-3 text-sm font-semibold transition-colors duration-200", tab === k ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink")}>
            {label}
          </button>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-end gap-3">
        {!custom ? (
          <Field label="Month"><Input type="month" value={month} onChange={(e) => set({ month: e.target.value })} className="w-auto" /></Field>
        ) : (
          <>
            <Field label="From"><Input type="date" value={from} onChange={(e) => set({ from: e.target.value })} className="w-auto" /></Field>
            <Field label="To"><Input type="date" value={to} onChange={(e) => set({ to: e.target.value })} className="w-auto" /></Field>
          </>
        )}
        <Button size="sm" variant="ghost" className="min-h-12" onClick={() => set(custom ? { custom: "", from: "", to: "" } : { custom: "1", from, to })}>
          {custom ? "Use whole month" : "Custom dates"}
        </Button>
        {tab !== "monthly" && (
          <Field label="Branch">
            <Select value={branch} onChange={(e) => set({ branch: e.target.value })} className="w-auto min-w-40">
              {tab === "items" && <option value="">All branches</option>}
              {boot.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </Select>
          </Field>
        )}
      </div>

      {error && <Notice tone="short">{error}</Notice>}
      {!rows && !error && <p className="text-muted">Loading…</p>}
      {rows && (
        <div className="overflow-x-auto rounded-xl border border-line bg-surface shadow-xs">
          <table className="num w-full min-w-[36rem] border-collapse text-sm">
            {tab === "monthly" && (() => { const r = rows as MonthlyRow[]; return (<>
              <thead className="border-b border-line"><tr><th className={th}>Branch</th><th className={`${th} text-right`}>Shifts</th><th className={`${th} text-right`}>Liters</th><th className={`${th} text-right`}>Gross sales</th><th className={`${th} text-right`}>Short / Over</th><th className={`${th} text-right`}>Checked</th></tr></thead>
              <tbody className="divide-y divide-line">
                {r.map((x) => (
                  <tr key={x.branch_id}>
                    <td className={td}><button className="font-medium text-accent" onClick={() => set({ tab: "branch", branch: String(x.branch_id) })}>{x.branch_name}</button></td>
                    <td className={`${td} text-right`}>{x.shifts}</td><td className={`${td} text-right`}>{liters(x.total_liters)}</td>
                    <td className={`${td} text-right`}>{peso(x.gross)}</td><td className={`${td} text-right`}><ShortOver value={x.short_over} /></td>
                    <td className={`${td} text-right`}>{x.checked}/{x.shifts}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t border-line bg-sunken font-semibold"><tr><td className={td}>Total</td><td className={`${td} text-right`}>{sum(r, (x) => x.shifts)}</td><td className={`${td} text-right`}>{liters(sum(r, (x) => x.total_liters))}</td><td className={`${td} text-right`}>{peso(sum(r, (x) => x.gross))}</td><td className={`${td} text-right`}><ShortOver value={sum(r, (x) => x.short_over)} /></td><td className={td} /></tr></tfoot>
            </>); })()}

            {tab === "branch" && (() => { const r = rows as BranchRow[]; return (<>
              <thead className="border-b border-line"><tr>{["Date", "Shift", "Liters", "Gross", "Deductions", "Cash", "Short / Over", "Checked"].map((h, i) => <th key={h} className={cx(th, i > 1 && "text-right")}>{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">
                {r.length === 0 && <tr><td colSpan={8} className={`${td} text-center text-muted`}>No reports in this period.</td></tr>}
                {r.map((x) => (
                  <tr key={x.id}>
                    <td className={td}><Link to={`/reports/${x.id}`} className="font-medium text-accent">{x.report_date}</Link></td><td className={td}>{x.shift_no}</td>
                    <td className={`${td} text-right`}>{liters(x.total_liters)}</td><td className={`${td} text-right`}>{peso(x.gross)}</td>
                    <td className={`${td} text-right`}>{peso(x.deductions)}</td><td className={`${td} text-right`}>{peso(x.actual_cash)}</td>
                    <td className={`${td} text-right`}><ShortOver value={x.short_over} /></td>
                    <td className={`${td} text-right`}>{x.status === "checked" ? <StatusBadge status="checked" /> : <StatusBadge status={x.status} />}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t border-line bg-sunken font-semibold"><tr><td className={td} colSpan={2}>Total ({r.length} shifts)</td><td className={`${td} text-right`}>{liters(sum(r, (x) => x.total_liters))}</td><td className={`${td} text-right`}>{peso(sum(r, (x) => x.gross))}</td><td className={`${td} text-right`}>{peso(sum(r, (x) => x.deductions))}</td><td className={`${td} text-right`}>{peso(sum(r, (x) => x.actual_cash))}</td><td className={`${td} text-right`}><ShortOver value={sum(r, (x) => x.short_over)} /></td><td className={td} /></tr></tfoot>
            </>); })()}

            {tab === "items" && (() => { const r = rows as ItemRow[]; return (<>
              <thead className="border-b border-line"><tr>{["Branch", "Date", "Shift", "Type", "Description", "Amount"].map((h) => <th key={h} className={cx(th, h === "Amount" && "text-right")}>{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">
                {r.length === 0 && <tr><td colSpan={6} className={`${td} text-center text-muted`}>No line items in this period.</td></tr>}
                {r.map((x, i) => (
                  <tr key={i}>
                    <td className={td}>{x.branch}</td><td className={td}><Link to={`/reports/${x.reportId}`} className="text-accent">{x.date}</Link></td><td className={td}>{x.shift}</td>
                    <td className={td}>{x.type}</td><td className={td}>{x.description}</td><td className={`${td} text-right`}>{peso(x.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </>); })()}
          </table>
        </div>
      )}
    </>
  );
}
