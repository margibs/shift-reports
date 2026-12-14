import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { manilaToday } from "../../shared/money.ts";
import { Button, Card, cx, Field, Input, Notice, PageTitle, Select } from "../components/ui.tsx";
import { api, ApiError, errorMessage } from "../lib/api.ts";
import { useSession } from "../lib/session.tsx";

export function NewReport() {
  const { boot } = useSession();
  const navigate = useNavigate();
  const [branchId, setBranchId] = useState(boot.branches[0]?.id ?? 0);
  const [date, setDate] = useState(manilaToday());
  const [shift, setShift] = useState(1);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const branch = boot.branches.find((b) => b.id === branchId);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { id } = await api<{ id: number }>("/api/reports", { body: { branchId, date, shift } });
      navigate(`/reports/${id}`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && err.data?.id) navigate(`/reports/${err.data.id}?existing=1`);
      else setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (!boot.branches.length) return <Notice tone="warn">You are not assigned to any branch yet. Ask the owner to assign you.</Notice>;

  return (
    <div className="mx-auto max-w-md">
      <PageTitle sub="Pick the branch, date and cutoff.">New shift report</PageTitle>
      <Card>
        <form onSubmit={submit} className="space-y-5">
          {error && <Notice tone="short">{error}</Notice>}
          <Field label="Branch">
            <Select value={branchId} onChange={(e) => { setBranchId(Number(e.target.value)); setShift(1); }}>
              {boot.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </Select>
          </Field>
          <Field label="Date" hint="Philippine time">
            <Input type="date" value={date} max={manilaToday()} onChange={(e) => setDate(e.target.value)} required />
          </Field>
          <fieldset>
            <legend className="mb-1 text-sm font-medium text-muted">Shift cutoff</legend>
            <div className="grid grid-cols-2 gap-2">
              {Array.from({ length: branch?.shiftsPerDay ?? 1 }, (_, i) => i + 1).map((s) => (
                <button type="button" key={s} onClick={() => setShift(s)} aria-pressed={shift === s}
                  className={cx("min-h-14 cursor-pointer rounded-lg border text-base font-semibold transition-colors duration-200",
                    shift === s ? "border-accent bg-accent-soft text-accent ring-1 ring-accent" : "border-line bg-surface text-ink hover:bg-sunken")}>
                  {s === 1 ? "1st" : "2nd"} shift cutoff
                </button>
              ))}
            </div>
          </fieldset>
          <Button variant="primary" className="w-full" disabled={busy}>{busy ? "Creating…" : "Start report"}</Button>
          <p className="text-sm text-muted">Beginning meter readings and prices are copied from the most recent earlier report.</p>
        </form>
      </Card>
    </div>
  );
}
