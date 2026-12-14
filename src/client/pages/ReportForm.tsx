import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { computeTotals, type Totals } from "../../shared/calc.ts";
import { isValidDecimal, liters, mulHundredths, peso, toHundredths } from "../../shared/money.ts";
import { DENOMINATIONS, POS_TYPES, type ReportBody, type Status } from "../../shared/types.ts";
import { ArrowLeft, CaretRight, Check, CloudCheck, CloudSlash, Plus, Printer, Trash, Warning } from "@phosphor-icons/react";
import { Button, Card, cx, fmtDate, fmtDateTime, Input, Notice, NumInput, Select, ShortOver, StatusBadge } from "../components/ui.tsx";
import { api, ApiError, errorMessage } from "../lib/api.ts";
import { useAutosave, type SaveState } from "../lib/autosave.ts";
import { useSession } from "../lib/session.tsx";

export type ReportData = {
  id: number; branch_name: string; report_date: string; shift_no: number; status: Status;
  return_comment: string | null; body: ReportBody; version: number; checked_at: string | null; checked_by_name: string | null;
  carryNote: string; mismatches: string[]; jumpLiters: number;
  audit: { action: string; detail: string | null; at: string; user_name: string | null }[];
  can: { edit: boolean; delete: boolean; submit: boolean; check: boolean; ret: boolean; uncheck: boolean };
};

export function ReportForm() {
  const id = Number(useParams().id);
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { boot } = useSession();
  const [data, setData] = useState<ReportData | null>(null);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const [returning, setReturning] = useState(false);
  const [comment, setComment] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  const load = useCallback(() => api<ReportData>(`/api/reports/${id}`).then(setData, (e) => setError(errorMessage(e))), [id]);
  useEffect(() => { load(); }, [load]);

  const server = useMemo(() => (data ? { body: data.body, version: data.version } : null), [data]);
  const editable = !!data?.can.edit;
  const { body, update, state, restored, saveNow } = useAutosave(id, server, editable);
  const totals = useMemo(() => (body ? computeTotals(body, data?.jumpLiters) : null), [body, data?.jumpLiters]);

  if (error) return <Notice tone="short">{error}</Notice>;
  if (!data || !body || !totals) return <p className="text-muted">Loading…</p>;

  const set = <K extends keyof ReportBody>(k: K, v: ReportBody[K]) => update({ ...body, [k]: v });

  async function transition(to: "submitted" | "checked" | "returned") {
    setBusy(true);
    setActionError("");
    try {
      if (editable && !(await saveNow())) throw new Error("Could not save your latest changes. Check your connection and try again.");
      await api(`/api/reports/${id}/status`, { body: { to, comment: to === "returned" ? comment : undefined } });
      setReturning(false);
      setComment("");
      await load();
    } catch (e) {
      setActionError(e instanceof ApiError || e instanceof TypeError ? errorMessage(e) : (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await api(`/api/reports/${id}`, { method: "DELETE" });
      localStorage.removeItem(`bsr:report:${id}`);
      navigate("/");
    } catch (e) {
      setActionError(errorMessage(e));
      setBusy(false);
    }
  }

  const fuelNames = body.fuels.map((f) => f.name);
  const categories = boot.categories.filter((c) => c.active).map((c) => c.name);

  const primary = data.can.submit ? (
    <Button variant="primary" disabled={busy} onClick={() => transition("submitted")}>
      {data.status === "returned" ? "Resubmit" : "Submit for checking"}
    </Button>
  ) : data.can.check ? (
    <Button variant="primary" disabled={busy} onClick={() => transition("checked")}><Check aria-hidden size={18} weight="bold" />Mark checked</Button>
  ) : null;

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-6">
      <div className="space-y-4">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <Link to="/" className="no-print inline-flex min-h-8 items-center gap-1.5 text-sm font-medium text-accent hover:underline"><ArrowLeft aria-hidden size={16} />All reports</Link>
            <h1 className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-2xl font-semibold tracking-tight sm:text-[1.75rem]">{data.branch_name} <StatusBadge status={data.status} /></h1>
            <p className="mt-0.5 text-muted">{fmtDate(data.report_date)} · {data.shift_no === 1 ? "1st" : "2nd"} shift cutoff</p>
          </div>
          <Link to={`/reports/${id}/print`} className="no-print inline-flex min-h-10 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm font-semibold shadow-xs hover:bg-sunken">
            <Printer aria-hidden size={18} />Print
          </Link>
        </div>

        {params.get("existing") && <Notice>A report for this branch, date and shift already exists, so it was opened.</Notice>}
        {restored && <Notice tone="warn">Restored changes saved on this device that hadn't reached the server yet.</Notice>}
        {data.status === "returned" && data.return_comment && <Notice tone="warn"><b>Returned by accounting:</b> {data.return_comment}</Notice>}
        {data.status === "checked" && (
          <Notice>Checked by {data.checked_by_name ?? "accounting"}{data.checked_at && ` on ${fmtDateTime(data.checked_at)}`}.
            {data.can.edit ? " Editing will clear the checked status." : " This report is locked."}</Notice>
        )}
        {state === "conflict" && <Notice tone="short">This report was changed on another device. <button className="font-semibold underline" onClick={() => location.reload()}>Reload</button> to get the latest. Your unsaved copy stays on this device.</Notice>}
        <Notice>{data.carryNote}</Notice>
        {data.mismatches.length > 0 && (
          <Notice tone="warn"><b>Earlier report changed after carry-over:</b><ul className="mt-1 list-disc pl-5">{data.mismatches.map((m) => <li key={m}>{m}</li>)}</ul></Notice>
        )}

        <fieldset disabled={!editable} className="space-y-4">
          {/* 1. Fuel sales */}
          <Section title="Fuel sales" total={peso(totals.fuelAmount)} sub={`${liters(totals.totalLiters)} L`}>
            {body.fuels.map((f, fi) => {
              const r = totals.fuels[fi];
              const setFuel = (nf: typeof f) => set("fuels", body.fuels.map((x, i) => (i === fi ? nf : x)));
              return (
                <div key={f.name} className="border-t border-line pt-3 first:border-t-0 first:pt-0 sm:rounded-lg sm:border sm:bg-bg/60 sm:p-4 sm:first:border-t sm:first:pt-4">
                  <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
                    <h3 className="text-lg font-semibold">{f.name}</h3>
                    <label className="flex items-center gap-2 whitespace-nowrap text-sm font-medium text-muted">
                      Price ₱/L
                      <NumInput className="w-28" value={f.price} invalid={!isValidDecimal(f.price)} onChange={(e) => setFuel({ ...f, price: e.target.value })} aria-label={`${f.name} price per liter`} />
                    </label>
                  </div>
                  <div className="grid grid-cols-[1.25rem_1fr_1fr_4.5rem] items-center gap-x-1.5 gap-y-1.5 text-sm sm:grid-cols-[2rem_1fr_1fr_4.75rem] sm:gap-x-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-muted">#</span>
                    <span className="text-xs font-semibold uppercase tracking-wider text-muted">Beginning</span>
                    <span className="text-xs font-semibold uppercase tracking-wider text-muted">Ending</span>
                    <span className="text-right text-xs font-semibold uppercase tracking-wider text-muted">Liters</span>
                    {f.pumps.map((p, pi) => {
                      const pr = r.pumps[pi];
                      const setPump = (np: typeof p) => setFuel({ ...f, pumps: f.pumps.map((x, i) => (i === pi ? np : x)) });
                      return (
                        <PumpRow key={pi} n={pi + 1} fuel={f.name} begin={p.begin} end={p.end} result={pr}
                          onBegin={(v) => setPump({ ...p, begin: v })} onEnd={(v) => setPump({ ...p, end: v })} />
                      );
                    })}
                  </div>
                  <div className="mt-3 flex justify-between border-t border-line pt-2 text-sm">
                    <span className="num text-muted">{liters(r.liters)} L × ₱{f.price || "0"}</span>
                    <span className="num font-semibold">{peso(r.amount)}</span>
                  </div>
                </div>
              );
            })}
          </Section>

          {/* 2. Line items */}
          <LineSection title="Lubricants & other sales" rows={body.lubricants} onChange={(v) => set("lubricants", v)}
            blank={{ item: "", qty: "1", price: "" }}
            cols={[{ key: "item", label: "Item", wide: true }, { key: "qty", label: "Qty", num: true }, { key: "price", label: "Price", num: true }]}
            amount={(r) => mulHundredths(toHundredths(r.qty) ?? 0, toHundredths(r.price) ?? 0)} total={totals.lubricants} />

          <LineSection title="Discounts" rows={body.discounts} onChange={(v) => set("discounts", v)}
            blank={{ name: "", fuel: fuelNames[0] ?? "", liters: "", pesoOff: "" }}
            cols={[{ key: "name", label: "Name / plate no.", wide: true }, { key: "fuel", label: "Fuel", options: fuelNames },
              { key: "liters", label: "Liters", num: true }, { key: "pesoOff", label: "₱ off / L", num: true }]}
            amount={(r) => mulHundredths(toHundredths(r.liters) ?? 0, toHundredths(r.pesoOff) ?? 0)} total={totals.discounts} />

          <LineSection title="POS / e-payments" rows={body.pos} onChange={(v) => set("pos", v)}
            blank={{ type: "GCash", ref: "", amount: "" }}
            cols={[{ key: "type", label: "Type", options: [...POS_TYPES] }, { key: "ref", label: "Reference no.", wide: true }, { key: "amount", label: "Amount", num: true }]}
            amount={(r) => toHundredths(r.amount) ?? 0} total={totals.pos} />

          <LineSection title="Accounts receivable (credit sales)" rows={body.receivables} onChange={(v) => set("receivables", v)}
            blank={{ customer: "", amount: "" }}
            cols={[{ key: "customer", label: "Customer", wide: true }, { key: "amount", label: "Amount", num: true }]}
            amount={(r) => toHundredths(r.amount) ?? 0} total={totals.receivables} />

          <LineSection title="Expenses" rows={body.expenses} onChange={(v) => set("expenses", v)}
            blank={{ category: categories[0] ?? "Others", description: "", amount: "" }}
            cols={[{ key: "category", label: "Category", options: categories, wide: true }, { key: "description", label: "Description", wide: true }, { key: "amount", label: "Amount", num: true }]}
            amount={(r) => toHundredths(r.amount) ?? 0} total={totals.expenses} />

          <LineSection title="Collections (old receivables paid)" note="Shown separately. Not part of gross sales or expected cash."
            rows={body.collections} onChange={(v) => set("collections", v)}
            blank={{ from: "", amount: "" }}
            cols={[{ key: "from", label: "From / description", wide: true }, { key: "amount", label: "Amount", num: true }]}
            amount={(r) => toHundredths(r.amount) ?? 0} total={totals.collections} />

          {/* 5. Cash count */}
          <Section title="Cash count" total={peso(totals.actualCash)}>
            <div className="grid grid-cols-[4.5rem_1fr_7rem] items-center gap-x-3 gap-y-1.5">
              {DENOMINATIONS.map((d, i) => (
                <CashRow key={d} d={d} qty={body.cash[String(d)] ?? ""} amount={totals.cashLines[i].amount}
                  onChange={(v) => set("cash", { ...body.cash, [String(d)]: v.replace(/\D/g, "") })} />
              ))}
              <span className="font-medium">Coins / other</span>
              <NumInput value={body.coinsOther} invalid={!isValidDecimal(body.coinsOther)} placeholder="0.00" onChange={(e) => set("coinsOther", e.target.value)} aria-label="Coins or other cash in pesos" />
              <span className="num text-right">{peso(totals.coinsOther)}</span>
            </div>
          </Section>

          <Section title="Notes">
            <textarea value={body.notes} onChange={(e) => set("notes", e.target.value)} rows={3} maxLength={5000}
              className="w-full rounded-lg border border-line bg-surface p-3 text-base shadow-xs focus:border-accent focus:outline-none focus:ring-3 focus:ring-accent/15 disabled:bg-sunken"
              placeholder="Anything accounting should know about this shift" aria-label="Notes" />
          </Section>
        </fieldset>

        <History audit={data.audit} />
      </div>

      {/* Results: side panel on desktop, inline + sticky bar on phones */}
      <aside className="mt-4 lg:mt-0">
        <div className="space-y-4 lg:sticky lg:top-8">
          <Results t={totals} />
        {/* Review actions */}
          <Card className="no-print space-y-3">
            {actionError && <Notice tone="short">{actionError}</Notice>}
            <div className="flex flex-wrap gap-2">
              {primary}
              {data.can.ret && !returning && <Button disabled={busy} onClick={() => setReturning(true)}>Return to staff…</Button>}
              {data.can.uncheck && <Button disabled={busy} onClick={() => transition("submitted")}>Clear checked status</Button>}
              {data.can.delete && (confirmDelete
                ? <Button variant="danger" disabled={busy} onClick={remove}>Tap again to delete</Button>
                : <Button variant="ghost" onClick={() => setConfirmDelete(true)}>Delete report</Button>)}
            </div>
            {returning && (
              <div className="space-y-2">
                <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={2} autoFocus
                  className="w-full rounded-lg border border-line bg-surface p-3 text-base shadow-xs focus:border-accent focus:outline-none focus:ring-3 focus:ring-accent/15" placeholder="What needs fixing?" aria-label="Return comment" />
                <div className="flex gap-2">
                  <Button variant="danger" disabled={busy || !comment.trim()} onClick={() => transition("returned")}>Return with comment</Button>
                  <Button variant="ghost" onClick={() => setReturning(false)}>Cancel</Button>
                </div>
              </div>
            )}
            {!primary && !data.can.ret && !data.can.uncheck && <p className="text-sm text-muted">No actions available for you on this report.</p>}
            <div className="hidden border-t border-line pt-3 lg:block"><SaveIndicator state={editable ? state : null} /></div>
          </Card>
        </div>
      </aside>

      <div className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 px-4 pb-[max(env(safe-area-inset-bottom),0.75rem)] pt-3 backdrop-blur lg:hidden">
        <div className="mx-auto flex max-w-6xl items-center gap-3">
          <div className="min-w-0 flex-1">
            <ShortOver value={totals.shortOver} className="block text-lg" />
            <SaveIndicator state={editable ? state : null} />
          </div>
          {primary}
        </div>
      </div>
    </div>
  );
}

function Section({ title, total, sub, note, children }: { title: string; total?: string; sub?: string; note?: string; children: ReactNode }) {
  return (
    <details open className="group rounded-xl border border-line bg-surface shadow-xs">
      <summary className="flex min-h-14 cursor-pointer items-center gap-3 rounded-xl px-3 py-3 sm:px-4 transition-colors duration-150 hover:bg-sunken/60">
        <CaretRight aria-hidden size={16} weight="bold" className="shrink-0 text-muted transition-transform duration-200 group-open:rotate-90" />
        <span className="flex-1 font-semibold">{title}</span>
        {sub && <span className="num text-sm text-muted">{sub}</span>}
        {total && <span className="num font-semibold">{total}</span>}
      </summary>
      <div className="space-y-3 px-3 pb-4 sm:px-4">
        {note && <p className="text-sm text-muted">{note}</p>}
        {children}
      </div>
    </details>
  );
}

function PumpRow({ n, fuel, begin, end, result, onBegin, onEnd }: {
  n: number; fuel: string; begin: string; end: string; result: Totals["fuels"][number]["pumps"][number];
  onBegin: (v: string) => void; onEnd: (v: string) => void;
}) {
  return (
    <>
      <span className="text-center text-sm font-semibold text-muted">{n}</span>
      <NumInput className="px-2 sm:px-3" value={begin} invalid={!isValidDecimal(begin)} onChange={(e) => onBegin(e.target.value)} aria-label={`${fuel} pump ${n} beginning reading`} />
      <NumInput className="px-2 sm:px-3" value={end} invalid={!isValidDecimal(end) || result.flag === "negative"} onChange={(e) => onEnd(e.target.value)} aria-label={`${fuel} pump ${n} ending reading`} />
      <span className={cx("num text-right", result.flag === "negative" ? "font-semibold text-short" : result.flag === "jump" ? "font-semibold text-warn" : "")}
        title={result.flag === "negative" ? "Ending is lower than beginning — not counted" : result.flag === "jump" ? "Unusually large — please double-check" : undefined}>
        {result.liters === null ? "—" : <span className="inline-flex items-center gap-1">{result.flag && <Warning aria-hidden size={14} weight="fill" />}{liters(result.liters)}</span>}
      </span>
    </>
  );
}

function CashRow({ d, qty, amount, onChange }: { d: number; qty: string; amount: number; onChange: (v: string) => void }) {
  return (
    <>
      <span className="num font-medium">₱{d.toLocaleString()} ×</span>
      <NumInput inputMode="numeric" value={qty} placeholder="0" onChange={(e) => onChange(e.target.value)} aria-label={`Number of ₱${d} bills or coins`} />
      <span className={cx("num text-right", amount ? "" : "text-muted")}>{peso(amount)}</span>
    </>
  );
}

type Col<T> = { key: keyof T & string; label: string; num?: boolean; wide?: boolean; options?: string[] };
function LineSection<T extends Record<string, string>>({ title, note, rows, cols, blank, amount, total, onChange }: {
  title: string; note?: string; rows: T[]; cols: Col<T>[]; blank: T; amount: (r: T) => number; total: number; onChange: (rows: T[]) => void;
}) {
  const edit = (i: number, k: keyof T, v: string) => onChange(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  return (
    <Section title={title} total={peso(total)} note={note}>
      {rows.length === 0 && <p className="text-sm text-muted">None.</p>}
      {rows.map((r, i) => (
        <div key={i} className="grid grid-cols-2 gap-2 rounded-lg border border-line p-3 sm:flex sm:items-end sm:border-0 sm:p-0">
          {cols.map((c) => (
            <label key={c.key} className={cx("block", c.wide ? "col-span-2 sm:flex-1" : "sm:w-32")}>
              <span className="mb-1 block text-xs font-medium text-muted">{c.label}</span>
              {c.options ? (
                <Select value={r[c.key]} onChange={(e) => edit(i, c.key, e.target.value)}>
                  {[...new Set([...c.options, r[c.key]].filter(Boolean))].map((o) => <option key={o}>{o}</option>)}
                </Select>
              ) : c.num ? (
                <NumInput value={r[c.key]} invalid={!isValidDecimal(r[c.key])} onChange={(e) => edit(i, c.key, e.target.value)} />
              ) : (
                <Input value={r[c.key]} maxLength={200} onChange={(e) => edit(i, c.key, e.target.value)} />
              )}
            </label>
          ))}
          <div className="col-span-2 flex items-center justify-between gap-2 sm:w-36 sm:justify-end">
            <span className="num font-semibold sm:pb-3">{peso(amount(r))}</span>
            <button type="button" onClick={() => onChange(rows.filter((_, j) => j !== i))} aria-label={`Remove ${title} row ${i + 1}`}
              className="grid size-12 shrink-0 cursor-pointer place-items-center rounded-lg text-muted transition-colors duration-150 hover:bg-short-soft hover:text-short"><Trash aria-hidden size={20} /></button>
          </div>
        </div>
      ))}
      <Button type="button" size="sm" onClick={() => onChange([...rows, { ...blank }])}><Plus aria-hidden size={16} weight="bold" />Add row</Button>
    </Section>
  );
}

function Results({ t }: { t: Totals }) {
  const Row = ({ k, v, strong, minus }: { k: string; v: number; strong?: boolean; minus?: boolean }) => (
    <div className={cx("flex justify-between gap-3 py-1.5", strong ? "border-t border-line font-semibold" : "text-sm")}>
      <span className={strong ? "" : "text-muted"}>{k}</span>
      <span className="num">{minus && v ? "−" : ""}{peso(v)}</span>
    </div>
  );
  return (
    <Card className="overflow-hidden p-0! sm:p-0!">
      <div className="border-b border-line bg-sunken px-4 py-3 sm:px-5"><h2 className="font-semibold">Results</h2></div>
      <div className="px-4 py-3 sm:px-5">
      {t.fuels.map((f) => (
        <div key={f.name} className="flex justify-between gap-3 py-1 text-sm">
          <span className="text-muted">{f.name} <span className="num">({liters(f.liters)} L)</span></span>
          <span className="num">{peso(f.amount)}</span>
        </div>
      ))}
      <Row k="Lubricants / other" v={t.lubricants} />
      <Row k="Gross sales" v={t.gross} strong />
      <Row k="Discounts" v={t.discounts} minus />
      <Row k="POS / e-payments" v={t.pos} minus />
      <Row k="Accounts receivable" v={t.receivables} minus />
      <Row k="Expenses" v={t.expenses} minus />
      <Row k="Total deductions" v={t.deductions} strong />
      <Row k="Expected cash" v={t.expectedCash} strong />
      <Row k="Actual cash count" v={t.actualCash} strong />
      <div className={cx("mt-3 rounded-lg border px-3 py-4 text-center", t.shortOver < 0 ? "border-short/20 bg-short-soft" : t.shortOver > 0 ? "border-over/20 bg-over-soft" : "border-line bg-sunken")}>
        <div className={cx("text-xs font-semibold uppercase tracking-wider", t.shortOver < 0 ? "text-short" : t.shortOver > 0 ? "text-over" : "text-muted")}>{t.shortOver < 0 ? "Short" : t.shortOver > 0 ? "Over" : "Balanced"}</div>
        <ShortOver value={t.shortOver} label={false} className="text-3xl tracking-tight" />
      </div>
      <div className="mt-3 flex justify-between text-sm"><span className="text-muted">Collections (separate)</span><span className="num">{peso(t.collections)}</span></div>
      {t.warnings.length > 0 && (
        <ul className="mt-3 space-y-1.5 rounded-lg border border-warn/20 bg-warn-soft p-3 text-sm text-warn">
          {t.warnings.map((w) => <li key={w} className="flex gap-2"><Warning aria-hidden size={16} weight="fill" className="mt-0.5 shrink-0" />{w}</li>)}
        </ul>
      )}
      </div>
    </Card>
  );
}

function SaveIndicator({ state }: { state: SaveState | null }) {
  if (!state) return <span className="text-xs text-muted">View only</span>;
  const text: Record<SaveState, string> = {
    saved: "All changes saved", pending: "Unsaved changes…", saving: "Saving…",
    offline: "Offline · saved on this phone, will sync", conflict: "Changed elsewhere · reload", error: "Save failed · retrying",
  };
  const tone = state === "saved" ? "text-over" : state === "offline" || state === "pending" || state === "saving" ? "text-muted" : "text-short";
  const Icon = state === "saved" ? CloudCheck : state === "offline" ? CloudSlash : null;
  return (
    <span role="status" className={cx("inline-flex items-center gap-1.5 text-xs font-medium", tone)}>
      {Icon && <Icon aria-hidden size={16} />}{text[state]}
    </span>
  );
}

function History({ audit }: { audit: ReportData["audit"] }) {
  const verb: Record<string, string> = { create: "created", edit: "edited", submit: "submitted", check: "checked", return: "returned", uncheck: "cleared checked status" };
  return (
    <details className="group no-print rounded-xl border border-line bg-surface shadow-xs">
      <summary className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-4 font-semibold hover:bg-sunken/60"><CaretRight aria-hidden size={16} weight="bold" className="text-muted transition-transform duration-200 group-open:rotate-90" />History ({audit.length})</summary>
      <ol className="space-y-2 px-4 pb-4 text-sm">
        {audit.map((a, i) => (
          <li key={i}><span className="text-muted">{fmtDateTime(a.at)}</span> · {a.user_name ?? "Someone"} {verb[a.action] ?? a.action}{a.detail ? `: ${a.detail}` : ""}</li>
        ))}
      </ol>
    </details>
  );
}
