import { Plus } from "@phosphor-icons/react";
import { useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router";
import { isValidDecimal } from "../../shared/money.ts";
import type { Role } from "../../shared/types.ts";
import { Button, Card, cx, Field, Input, Notice, NumInput, PageTitle, Select } from "../components/ui.tsx";
import { api, errorMessage } from "../lib/api.ts";
import { useSession } from "../lib/session.tsx";

type Fuel = { name: string; pumpCount: number; defaultPrice: string; active: boolean };
type Branch = { id?: number; name: string; shiftsPerDay: 1 | 2; active: boolean; fuels: Fuel[] };
type User = { id: string; name: string; username: string; role: Role; active: boolean; branchIds: number[] };

export function Admin() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") || "branches";
  return (
    <>
      <PageTitle>Admin</PageTitle>
      <div className="mb-4 flex gap-1 overflow-x-auto rounded-lg border border-line bg-sunken p-1" role="tablist">
        {[["branches", "Branches & pumps"], ["users", "Users"], ["settings", "Expense categories & settings"]].map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setParams({ tab: k }, { replace: true })}
            className={cx("min-h-10 flex-1 cursor-pointer whitespace-nowrap rounded-md px-3 text-sm font-semibold transition-colors duration-200", tab === k ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink")}>
            {label}
          </button>
        ))}
      </div>
      {tab === "branches" && <Branches />}
      {tab === "users" && <Users />}
      {tab === "settings" && <Settings />}
    </>
  );
}

const toBool = <T extends { active: unknown }>(x: T) => ({ ...x, active: !!x.active });

function Branches() {
  const { reload } = useSession();
  const [list, setList] = useState<Branch[] | null>(null);
  const [editing, setEditing] = useState<Branch | null>(null);
  const [error, setError] = useState("");
  const load = () => api<any[]>("/api/admin/branches").then((r) => setList(r.map((b) => ({ ...toBool(b), fuels: b.fuels.map(toBool) }))), (e) => setError(errorMessage(e)));
  useEffect(() => { load(); }, []);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setError("");
    try {
      await api(editing.id ? `/api/admin/branches/${editing.id}` : "/api/admin/branches", { method: editing.id ? "PUT" : "POST", body: editing });
      setEditing(null);
      await Promise.all([load(), reload()]);
    } catch (err) { setError(errorMessage(err)); }
  }

  const blank: Branch = { name: "", shiftsPerDay: 2, active: true, fuels: ["Premium", "Regular", "Diesel"].map((name) => ({ name, pumpCount: 6, defaultPrice: "0.00", active: true })) };
  const setFuel = (i: number, f: Partial<Fuel>) => editing && setEditing({ ...editing, fuels: editing.fuels.map((x, j) => (j === i ? { ...x, ...f } : x)) });

  return (
    <div className="space-y-3">
      {error && <Notice tone="short">{error}</Notice>}
      {!editing && <Button variant="primary" onClick={() => setEditing(blank)}><Plus aria-hidden size={16} weight="bold" />Add branch</Button>}
      {editing && (
        <Card>
          <form onSubmit={save} className="space-y-4">
            <h2 className="text-lg font-semibold">{editing.id ? `Edit ${editing.name}` : "New branch"}</h2>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Name"><Input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} required /></Field>
              <Field label="Shift cutoffs per day">
                <Select value={editing.shiftsPerDay} onChange={(e) => setEditing({ ...editing, shiftsPerDay: Number(e.target.value) as 1 | 2 })}>
                  <option value={1}>1 cutoff</option><option value={2}>2 cutoffs</option>
                </Select>
              </Field>
              <label className="flex min-h-12 items-center gap-2 self-end"><input type="checkbox" className="size-5" checked={editing.active} onChange={(e) => setEditing({ ...editing, active: e.target.checked })} /> Active</label>
            </div>
            <div>
              <h3 className="mb-2 font-medium">Fuels &amp; pumps</h3>
              <div className="space-y-2">
                {editing.fuels.map((f, i) => (
                  <div key={i} className="grid grid-cols-2 gap-2 rounded-lg border border-line p-3 sm:grid-cols-[1fr_7rem_8rem_auto_auto] sm:items-end">
                    <Field label="Fuel" className="col-span-2 sm:col-span-1"><Input value={f.name} onChange={(e) => setFuel(i, { name: e.target.value })} required /></Field>
                    <Field label="Pumps"><NumInput inputMode="numeric" value={String(f.pumpCount)} onChange={(e) => setFuel(i, { pumpCount: Number(e.target.value.replace(/\D/g, "")) || 1 })} /></Field>
                    <Field label="Default ₱/L"><NumInput value={f.defaultPrice} invalid={!isValidDecimal(f.defaultPrice)} onChange={(e) => setFuel(i, { defaultPrice: e.target.value })} /></Field>
                    <label className="flex min-h-12 items-center gap-2"><input type="checkbox" className="size-5" checked={f.active} onChange={(e) => setFuel(i, { active: e.target.checked })} /> Active</label>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setEditing({ ...editing, fuels: editing.fuels.filter((_, j) => j !== i) })}>Remove</Button>
                  </div>
                ))}
              </div>
              <Button type="button" size="sm" className="mt-2" onClick={() => setEditing({ ...editing, fuels: [...editing.fuels, { name: "", pumpCount: 6, defaultPrice: "0.00", active: true }] })}><Plus aria-hidden size={16} weight="bold" />Add fuel</Button>
              <p className="mt-2 text-sm text-muted">Changes apply to new reports. Existing reports keep their own pumps and prices.</p>
            </div>
            <div className="flex gap-2"><Button variant="primary">Save branch</Button><Button type="button" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button></div>
          </form>
        </Card>
      )}
      {list?.map((b) => (
        <Card key={b.id} className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-semibold">{b.name} {!b.active && <span className="text-sm font-normal text-muted">(inactive)</span>}</div>
            <div className="text-sm text-muted">{b.shiftsPerDay} cutoff{b.shiftsPerDay > 1 ? "s" : ""} · {b.fuels.filter((f) => f.active).map((f) => `${f.name} ×${f.pumpCount} @ ₱${f.defaultPrice}`).join(" · ")}</div>
          </div>
          <Button size="sm" onClick={() => setEditing(b)}>Edit</Button>
        </Card>
      ))}
    </div>
  );
}

function Users() {
  const { boot } = useSession();
  const [list, setList] = useState<User[] | null>(null);
  const [editing, setEditing] = useState<(User & { password?: string; isNew?: boolean }) | null>(null);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const load = () => api<any[]>("/api/admin/users").then((r) => setList(r.map(toBool)), (e) => setError(errorMessage(e)));
  useEffect(() => { load(); }, []);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setError("");
    const { isNew, id, username, password, ...rest } = editing;
    try {
      if (isNew) await api("/api/admin/users", { body: { ...rest, username, password } });
      else await api(`/api/admin/users/${id}`, { method: "PUT", body: { ...rest, password: password || undefined } });
      setSaved(isNew ? `Created ${username}. Share the password with them in person.` : `Saved ${username}.`);
      setEditing(null);
      load();
    } catch (err) { setError(errorMessage(err)); }
  }

  const toggleBranch = (id: number) => editing && setEditing({ ...editing, branchIds: editing.branchIds.includes(id) ? editing.branchIds.filter((b) => b !== id) : [...editing.branchIds, id] });
  const branchName = (id: number) => boot.branches.find((b) => b.id === id)?.name ?? `#${id}`;

  return (
    <div className="space-y-3">
      {error && <Notice tone="short">{error}</Notice>}
      {saved && <Notice>{saved}</Notice>}
      {!editing && <Button variant="primary" onClick={() => { setSaved(""); setEditing({ id: "", name: "", username: "", role: "staff", active: true, branchIds: [], password: "", isNew: true }); }}><Plus aria-hidden size={16} weight="bold" />Add user</Button>}
      {editing && (
        <Card>
          <form onSubmit={save} className="space-y-4">
            <h2 className="text-lg font-semibold">{editing.isNew ? "New user" : `Edit ${editing.username}`}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {editing.isNew && <Field label="Username" hint="lowercase, used to sign in"><Input value={editing.username} autoCapitalize="none" onChange={(e) => setEditing({ ...editing, username: e.target.value.toLowerCase() })} required /></Field>}
              <Field label="Full name"><Input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} required /></Field>
              <Field label="Role">
                <Select value={editing.role} onChange={(e) => setEditing({ ...editing, role: e.target.value as Role })}>
                  <option value="staff">Branch staff (cashier / attendant)</option><option value="accounting">Accounting</option><option value="admin">Owner / admin</option>
                </Select>
              </Field>
              <Field label={editing.isNew ? "Temporary password" : "Reset password"} hint={editing.isNew ? "At least 8 characters" : "Leave blank to keep current password"}>
                <Input type="text" value={editing.password ?? ""} autoComplete="new-password" minLength={8} required={editing.isNew} onChange={(e) => setEditing({ ...editing, password: e.target.value })} />
              </Field>
              {!editing.isNew && <label className="flex min-h-12 items-center gap-2"><input type="checkbox" className="size-5" checked={editing.active} onChange={(e) => setEditing({ ...editing, active: e.target.checked })} /> Active (can sign in)</label>}
            </div>
            {editing.role === "staff" && (
              <fieldset>
                <legend className="mb-2 text-sm font-medium text-muted">Branches this person can report for</legend>
                <div className="flex flex-wrap gap-2">
                  {boot.branches.map((b) => (
                    <label key={b.id} className={cx("flex min-h-12 items-center gap-2 rounded-lg border px-3", editing.branchIds.includes(b.id) ? "border-accent bg-accent-soft" : "border-line")}>
                      <input type="checkbox" className="size-5" checked={editing.branchIds.includes(b.id)} onChange={() => toggleBranch(b.id)} /> {b.name}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            <div className="flex gap-2"><Button variant="primary">Save user</Button><Button type="button" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button></div>
          </form>
        </Card>
      )}
      <div className="overflow-x-auto rounded-xl border border-line bg-surface shadow-xs">
        <table className="w-full min-w-[32rem] text-sm">
          <thead className="border-b border-line bg-sunken text-left text-xs font-semibold uppercase tracking-wider text-muted"><tr><th className="px-3 py-2">Name</th><th className="px-3 py-2">Username</th><th className="px-3 py-2">Role</th><th className="px-3 py-2">Branches</th><th /></tr></thead>
          <tbody className="divide-y divide-line">
            {list?.map((u) => (
              <tr key={u.id} className={u.active ? "" : "text-muted"}>
                <td className="px-3 py-2.5 font-medium">{u.name}{!u.active && " (disabled)"}</td><td className="px-3 py-2.5">{u.username}</td>
                <td className="px-3 py-2.5 capitalize">{u.role}</td>
                <td className="px-3 py-2.5">{u.role === "staff" ? u.branchIds.map(branchName).join(", ") || "None" : "All"}</td>
                <td className="px-3 py-2.5 text-right"><Button size="sm" onClick={() => { setSaved(""); setEditing({ ...u, password: "" }); }}>Edit</Button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Settings() {
  const { boot, reload } = useSession();
  const [name, setName] = useState("");
  const [jump, setJump] = useState(String(boot.jumpLiters));
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const run = async (f: () => Promise<unknown>, ok: string) => {
    setError(""); setMsg("");
    try { await f(); await reload(); setMsg(ok); } catch (e) { setError(errorMessage(e)); }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="space-y-3">
        <h2 className="text-lg font-semibold">Expense categories</h2>
        <ul className="divide-y divide-line">
          {boot.categories.map((c) => (
            <li key={c.id} className="flex min-h-12 items-center justify-between gap-2">
              <span className={c.active ? "" : "text-muted line-through"}>{c.name}</span>
              <Button size="sm" variant="ghost" onClick={() => run(() => api(`/api/admin/categories/${c.id}`, { method: "PUT", body: { name: c.name, active: !c.active } }), "Saved.")}>
                {c.active ? "Hide" : "Show"}
              </Button>
            </li>
          ))}
        </ul>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); run(() => api("/api/admin/categories", { body: { name: name.trim(), active: true } }), "Category added.").then(() => setName("")); }}>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="New category" required aria-label="New category name" />
          <Button>Add</Button>
        </form>
      </Card>
      <Card className="space-y-3">
        <h2 className="text-lg font-semibold">Meter reading check</h2>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(() => api("/api/admin/settings", { method: "PUT", body: { jumpThresholdLiters: Number(jump) } }), "Saved."); }}>
          <Field label="Warn when one pump sells more than (liters per shift)">
            <NumInput inputMode="numeric" value={jump} onChange={(e) => setJump(e.target.value.replace(/\D/g, ""))} />
          </Field>
          <Button>Save</Button>
        </form>
      </Card>
      {(msg || error) && <div className="lg:col-span-2">{error ? <Notice tone="short">{error}</Notice> : <Notice>{msg}</Notice>}</div>}
    </div>
  );
}
