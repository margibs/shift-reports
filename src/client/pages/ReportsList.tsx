import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { liters, manilaToday, peso } from "../../shared/money.ts";
import type { Status } from "../../shared/types.ts";
import { ArrowDown, ArrowUp, Plus } from "@phosphor-icons/react";
import { Button, cx, fmtDateTime, Notice, PageTitle, Select, ShortOver, Stat, StatusBadge } from "../components/ui.tsx";
import { api, errorMessage } from "../lib/api.ts";
import { useSession } from "../lib/session.tsx";

type Row = {
  id: number; branch_name: string; report_date: string; shift_no: number; status: Status;
  total_liters: number; gross: number; deductions: number; expected_cash: number; actual_cash: number;
  short_over: number; collections: number; updated_at: string;
};
type SortKey = keyof Pick<Row, "report_date" | "branch_name" | "status" | "total_liters" | "gross" | "deductions" | "expected_cash" | "actual_cash" | "short_over" | "updated_at">;

const FILTER_KEYS = ["status", "branch", "shift", "result", "from", "to"] as const;

// Date presets in Asia/Manila
function presets() {
  const today = manilaToday();
  const [y, m] = today.split("-").map(Number);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const lastMonthEnd = iso(new Date(Date.UTC(y, m - 1, 0)));
  const weekAgo = iso(new Date(Date.UTC(y, m - 1, Number(today.slice(8)) - 6)));
  return [
    { label: "Today", from: today, to: today },
    { label: "Last 7 days", from: weekAgo, to: today },
    { label: "This month", from: `${today.slice(0, 7)}-01`, to: today },
    { label: "Last month", from: `${lastMonthEnd.slice(0, 7)}-01`, to: lastMonthEnd },
  ];
}

export function ReportsList({ review = false }: { review?: boolean }) {
  const { boot } = useSession();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const f = Object.fromEntries(FILTER_KEYS.map((k) => [k, params.get(k) ?? ""])) as Record<(typeof FILTER_KEYS)[number], string>;
  if (review && !params.has("status")) f.status = "submitted";
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "report_date", dir: -1 });

  const query = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
  useEffect(() => {
    setRows(null);
    setError("");
    api<Row[]>(`/api/reports?${query}`).then(setRows, (e) => setError(errorMessage(e)));
  }, [query]);

  const set = (patch: Partial<typeof f>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) (v ? p.set(k, v) : review && k === "status" ? p.set(k, "") : p.delete(k));
    setParams(p, { replace: true });
  };
  const active = FILTER_KEYS.filter((k) => params.get(k));

  const sorted = useMemo(() => {
    if (!rows) return null;
    const { key, dir } = sort;
    return [...rows].sort((a, b) => {
      const c = a[key] < b[key] ? -1 : a[key] > b[key] ? 1 : 0;
      // tie-break dates by shift so 2nd cutoff follows 1st
      return (c || (key === "report_date" ? a.shift_no - b.shift_no : 0)) * dir;
    });
  }, [rows, sort]);

  const total = (k: keyof Row) => (rows ?? []).reduce((t, r) => t + (r[k] as number), 0);
  const canCreate = boot.me.role !== "accounting";

  const Th = ({ k, label, num, sticky }: { k: SortKey; label: string; num?: boolean; sticky?: boolean }) => (
    <th scope="col" aria-sort={sort.key === k ? (sort.dir === 1 ? "ascending" : "descending") : undefined}
      className={cx("whitespace-nowrap bg-sunken px-2.5 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted", num ? "text-right" : "text-left",
        sticky && "sticky left-0 z-10")}>
      <button onClick={() => setSort((s) => ({ key: k, dir: s.key === k ? (-s.dir as 1 | -1) : num || k === "report_date" || k === "updated_at" ? -1 : 1 }))}
        className="inline-flex cursor-pointer items-center gap-1 uppercase hover:text-ink">
        {label}{(() => { const Icon = sort.key === k && sort.dir === 1 ? ArrowUp : ArrowDown; return <Icon aria-hidden size={12} weight="bold" className={sort.key === k ? "text-ink" : "opacity-0"} />; })()}
      </button>
    </th>
  );

  return (
    <>
      <PageTitle sub={review ? "Submitted reports waiting for accounting." : "Every branch and shift, newest first."}
        action={canCreate && !review && <Link to="/new"><Button variant="primary"><Plus aria-hidden size={18} weight="bold" />New shift report</Button></Link>}>
        {review ? "Review queue" : "Shift reports"}
      </PageTitle>

      {/* KPI strip: same totals as the table footer */}
      {!!rows?.length && (
        <section aria-label="Totals for these filters" className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Shifts" value={rows.length} sub={`${rows.filter((r) => r.status === "checked").length} checked`} />
          <Stat label="Gross sales" value={peso(total("gross"))} sub={`${liters(total("total_liters"))} L`} />
          <Stat label="Cash counted" value={peso(total("actual_cash"))} sub={`of ${peso(total("expected_cash"))} expected`} />
          <Stat label="Net short / over" value={<ShortOver value={total("short_over")} label={false} />}
            sub={total("short_over") < 0 ? "Short overall" : total("short_over") > 0 ? "Over overall" : "Balanced"} />
        </section>
      )}

      {/* Filters */}
      <section aria-label="Filters" className="mb-4 rounded-xl border border-line bg-surface p-3 shadow-xs sm:p-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Filter label="From">
            <input type="date" value={f.from} max={f.to || undefined} onChange={(e) => set({ from: e.target.value })} className={inputCls} />
          </Filter>
          <Filter label="To">
            <input type="date" value={f.to} min={f.from || undefined} onChange={(e) => set({ to: e.target.value })} className={inputCls} />
          </Filter>
          {boot.branches.length > 1 && (
            <Filter label="Branch">
              <Select value={f.branch} onChange={(e) => set({ branch: e.target.value })}>
                <option value="">All branches</option>
                {boot.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </Select>
            </Filter>
          )}
          <Filter label="Shift">
            <Select value={f.shift} onChange={(e) => set({ shift: e.target.value })}>
              <option value="">Both cutoffs</option><option value="1">1st cutoff</option><option value="2">2nd cutoff</option>
            </Select>
          </Filter>
          <Filter label="Status">
            <Select value={f.status} onChange={(e) => set({ status: e.target.value })}>
              <option value="">All statuses</option><option value="draft">Draft</option><option value="submitted">Submitted</option>
              <option value="returned">Returned</option><option value="checked">Checked</option>
            </Select>
          </Filter>
          <Filter label="Cash result">
            <Select value={f.result} onChange={(e) => set({ result: e.target.value })}>
              <option value="">Short &amp; over</option><option value="short">Short only</option>
              <option value="over">Over only</option><option value="balanced">Balanced</option>
            </Select>
          </Filter>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {presets().map((p) => (
            <button key={p.label} onClick={() => set({ from: p.from, to: p.to })} aria-pressed={f.from === p.from && f.to === p.to}
              className={cx("min-h-10 cursor-pointer rounded-lg border px-3 text-sm font-medium transition-colors duration-200",
                f.from === p.from && f.to === p.to ? "border-accent bg-accent-soft text-accent" : "border-line text-muted hover:bg-sunken hover:text-ink")}>
              {p.label}
            </button>
          ))}
          {active.length > 0 && (
            <button onClick={() => setParams(review ? { status: "" } : {}, { replace: true })} className="ml-auto min-h-10 cursor-pointer rounded-lg px-2 text-sm font-medium text-accent hover:underline">
              Clear filters
            </button>
          )}
        </div>
      </section>

      {error && <Notice tone="short">{error}</Notice>}

      {/* Table */}
      <div className="overflow-x-auto rounded-xl border border-line bg-surface shadow-xs">
        <table className="num w-full min-w-[60rem] border-collapse text-sm">
          <caption className="sr-only">Shift reports</caption>
          <thead className="border-b border-line">
            <tr>
              <Th k="report_date" label="Date / shift" sticky />
              <Th k="branch_name" label="Branch" />
              <Th k="status" label="Status" />
              <Th k="total_liters" label="Liters" num />
              <Th k="gross" label="Gross sales" num />
              <Th k="deductions" label="Deductions" num />
              <Th k="expected_cash" label="Expected cash" num />
              <Th k="actual_cash" label="Actual cash" num />
              <Th k="short_over" label="Short / over" num />
              <Th k="updated_at" label="Last updated" num />
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {!sorted && !error && <tr><td colSpan={10} className="px-3 py-8 text-center text-muted">Loading…</td></tr>}
            {sorted?.length === 0 && (
              <tr><td colSpan={10} className="px-3 py-8 text-center text-muted">
                {review ? "Nothing waiting for review." : "No reports match these filters."}
              </td></tr>
            )}
            {sorted?.map((r) => (
              <tr key={r.id} onClick={() => navigate(`/reports/${r.id}`)} className="group cursor-pointer transition-colors duration-150 hover:bg-sunken">
                <td className="sticky left-0 z-10 whitespace-nowrap bg-surface px-2.5 py-3 group-hover:bg-sunken">
                  <Link to={`/reports/${r.id}`} onClick={(e) => e.stopPropagation()} className="font-semibold text-accent hover:underline">
                    {new Date(r.report_date + "T00:00:00").toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" })}
                  </Link>
                  <span className="text-muted"> · {r.shift_no === 1 ? "1st" : "2nd"}</span>
                </td>
                <td className="whitespace-nowrap px-2.5 py-3">{r.branch_name}</td>
                <td className="px-2.5 py-3"><StatusBadge status={r.status} /></td>
                <td className="px-2.5 py-3 text-right">{liters(r.total_liters)}</td>
                <td className="px-2.5 py-3 text-right">{peso(r.gross)}</td>
                <td className="px-2.5 py-3 text-right">{peso(r.deductions)}</td>
                <td className="px-2.5 py-3 text-right">{peso(r.expected_cash)}</td>
                <td className="px-2.5 py-3 text-right">{peso(r.actual_cash)}</td>
                <td className="whitespace-nowrap px-2.5 py-3 text-right"><ShortOver value={r.short_over} /></td>
                <td className="whitespace-nowrap px-2.5 py-3 text-right text-muted">{fmtDateTime(r.updated_at)}</td>
              </tr>
            ))}
          </tbody>
          {!!sorted?.length && (
            <tfoot className="border-t border-line bg-sunken font-semibold">
              <tr>
                <td className="sticky left-0 z-10 bg-sunken px-2.5 py-3" colSpan={3}>Total · {sorted.length} shift{sorted.length === 1 ? "" : "s"}</td>
                <td className="px-2.5 py-3 text-right">{liters(total("total_liters"))}</td>
                <td className="px-2.5 py-3 text-right">{peso(total("gross"))}</td>
                <td className="px-2.5 py-3 text-right">{peso(total("deductions"))}</td>
                <td className="px-2.5 py-3 text-right">{peso(total("expected_cash"))}</td>
                <td className="px-2.5 py-3 text-right">{peso(total("actual_cash"))}</td>
                <td className="whitespace-nowrap px-2.5 py-3 text-right"><ShortOver value={total("short_over")} /></td>
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {rows?.length === 500 && <p className="mt-2 text-sm text-muted">Showing the latest 500 reports. Narrow the dates to see older ones.</p>}
    </>
  );
}

const inputCls = "min-h-12 w-full rounded-lg border border-line bg-surface px-3 text-base text-ink shadow-xs focus:border-accent focus:outline-none focus:ring-3 focus:ring-accent/15";

function Filter({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">{label}</span>
      {children}
    </label>
  );
}
