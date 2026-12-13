import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { computeTotals } from "../../shared/calc.ts";
import { liters, mulHundredths, peso, toHundredths } from "../../shared/money.ts";
import { fmtDate, fmtDateTime, Notice } from "../components/ui.tsx";
import { api, errorMessage } from "../lib/api.ts";
import type { ReportData } from "./ReportForm.tsx";

const h = (s: string) => toHundredths(s) ?? 0;

/** One-page printable shift report (browser Print → Save as PDF). */
export function ReportPrint() {
  const id = Number(useParams().id);
  const [d, setD] = useState<ReportData | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { api<ReportData>(`/api/reports/${id}`).then(setD, (e) => setError(errorMessage(e))); }, [id]);
  if (error) return <div className="p-6"><Notice tone="short">{error}</Notice></div>;
  if (!d) return <p className="p-6 text-muted">Loading…</p>;

  const b = d.body;
  const t = computeTotals(b, d.jumpLiters);
  const lines: [string, string, number][] = [
    ...b.lubricants.map((x) => ["Lubricant", `${x.item} (${x.qty} × ${x.price})`, mulHundredths(h(x.qty), h(x.price))] as [string, string, number]),
    ...b.discounts.map((x) => ["Discount", `${x.name} · ${x.fuel} ${x.liters} L × ₱${x.pesoOff}`, mulHundredths(h(x.liters), h(x.pesoOff))] as [string, string, number]),
    ...b.pos.map((x) => [`POS ${x.type}`, x.ref, h(x.amount)] as [string, string, number]),
    ...b.receivables.map((x) => ["A/R", x.customer, h(x.amount)] as [string, string, number]),
    ...b.expenses.map((x) => [`Exp. ${x.category}`, x.description, h(x.amount)] as [string, string, number]),
    ...b.collections.map((x) => ["Collection", x.from, h(x.amount)] as [string, string, number]),
  ];
  const cell = "border border-neutral-300 px-1.5 py-0.5";

  return (
    <div className="mx-auto max-w-[190mm] bg-white p-4 text-[11px] leading-tight text-black print:p-0">
      <div className="no-print mb-4 flex gap-3 text-sm">
        <Link to={`/reports/${id}`} className="text-[#b4532f]">← Back</Link>
        <button onClick={() => print()} className="rounded-lg bg-[#b4532f] px-4 py-2 font-semibold text-white">Print / Save PDF</button>
      </div>

      <header className="mb-2 flex items-end justify-between border-b-2 border-black pb-1">
        <div>
          <h1 className="text-lg font-bold">{d.branch_name} — Shift Report</h1>
          <div>{fmtDate(d.report_date)} · {d.shift_no === 1 ? "1st" : "2nd"} shift cutoff</div>
        </div>
        <div className="text-right">
          <div className="font-semibold uppercase">{d.status}</div>
          {d.checked_at && <div>Checked {fmtDateTime(d.checked_at)} by {d.checked_by_name}</div>}
        </div>
      </header>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2">
          {b.fuels.map((f, fi) => (
            <table key={f.name} className="num w-full border-collapse">
              <thead><tr className="bg-neutral-100"><th className={`${cell} text-left`} colSpan={4}>{f.name} @ ₱{f.price}/L</th></tr>
                <tr><th className={cell}>#</th><th className={cell}>Begin</th><th className={cell}>End</th><th className={cell}>Liters</th></tr></thead>
              <tbody>
                {f.pumps.map((p, i) => (
                  <tr key={i}><td className={`${cell} text-center`}>{i + 1}</td><td className={`${cell} text-right`}>{p.begin}</td>
                    <td className={`${cell} text-right`}>{p.end}</td><td className={`${cell} text-right`}>{t.fuels[fi].pumps[i].liters === null ? "" : liters(t.fuels[fi].pumps[i].liters!)}</td></tr>
                ))}
                <tr className="font-semibold"><td className={cell} colSpan={3}>Total {liters(t.fuels[fi].liters)} L</td><td className={`${cell} text-right`}>{peso(t.fuels[fi].amount)}</td></tr>
              </tbody>
            </table>
          ))}
        </div>

        <div className="space-y-2">
          <table className="num w-full border-collapse">
            <tbody>
              {([["Fuel sales", t.fuelAmount], ["Lubricants / other", t.lubricants], ["GROSS SALES", t.gross], ["Discounts", t.discounts], ["POS / e-payments", t.pos],
                ["Accounts receivable", t.receivables], ["Expenses", t.expenses], ["TOTAL DEDUCTIONS", t.deductions], ["EXPECTED CASH", t.expectedCash],
                ["ACTUAL CASH COUNT", t.actualCash]] as [string, number][]).map(([k, v]) => (
                <tr key={k} className={k === k.toUpperCase() ? "font-semibold" : ""}><td className={cell}>{k}</td><td className={`${cell} text-right`}>{peso(v)}</td></tr>
              ))}
              <tr className="text-sm font-bold"><td className={cell}>{t.shortOver < 0 ? "SHORT" : "OVER"}</td>
                <td className={`${cell} text-right ${t.shortOver < 0 ? "text-red-700" : ""}`}>{peso(Math.abs(t.shortOver))}</td></tr>
              <tr><td className={cell}>Collections (separate)</td><td className={`${cell} text-right`}>{peso(t.collections)}</td></tr>
            </tbody>
          </table>

          <table className="num w-full border-collapse">
            <thead><tr className="bg-neutral-100"><th className={`${cell} text-left`} colSpan={3}>Cash count</th></tr></thead>
            <tbody>
              {t.cashLines.filter((c) => c.qty).map((c) => (
                <tr key={c.denomination}><td className={cell}>₱{c.denomination.toLocaleString()}</td><td className={`${cell} text-right`}>× {c.qty}</td><td className={`${cell} text-right`}>{peso(c.amount)}</td></tr>
              ))}
              <tr><td className={cell} colSpan={2}>Coins / other</td><td className={`${cell} text-right`}>{peso(t.coinsOther)}</td></tr>
            </tbody>
          </table>
        </div>
      </div>

      {lines.length > 0 && (
        <table className="num mt-2 w-full border-collapse">
          <thead><tr className="bg-neutral-100"><th className={`${cell} text-left`}>Type</th><th className={`${cell} text-left`}>Details</th><th className={cell}>Amount</th></tr></thead>
          <tbody>{lines.map(([k, v, a], i) => <tr key={i}><td className={cell}>{k}</td><td className={cell}>{v}</td><td className={`${cell} text-right`}>{peso(a)}</td></tr>)}</tbody>
        </table>
      )}
      {b.notes && <p className="mt-2"><b>Notes:</b> {b.notes}</p>}

      <div className="mt-6 grid grid-cols-3 gap-6 text-center">
        {["Prepared by (cashier)", "Received by", "Checked by (accounting)"].map((s) => <div key={s} className="border-t border-black pt-1">{s}</div>)}
      </div>
    </div>
  );
}
