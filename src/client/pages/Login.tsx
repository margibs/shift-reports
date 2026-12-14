import { Coins, Drop, GasPump, SealCheck } from "@phosphor-icons/react";
import { useState, type FormEvent } from "react";
import { Button, Field, Input, Notice } from "../components/ui.tsx";
import { api, errorMessage } from "../lib/api.ts";

export function Login({ onDone }: { onDone: () => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/api/auth/sign-in/username", { body: { username: username.trim().toLowerCase(), password } });
      onDone();
    } catch (err) {
      setError(errorMessage(err).match(/invalid|password|username/i) ? "Wrong username or password." : errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <section className="hidden flex-col justify-between bg-brand p-10 text-on-brand lg:flex">
        <span className="flex items-center gap-2.5">
          <span aria-hidden className="grid size-9 place-items-center rounded-lg bg-cta text-on-cta"><GasPump size={20} weight="bold" /></span>
          <span className="font-semibold tracking-tight">Shift Reports</span>
        </span>
        <div className="max-w-md">
          <h2 className="text-4xl font-semibold leading-tight tracking-tight">Every shift, counted and checked.</h2>
          <ul className="mt-8 space-y-4 text-brand-muted">
            {([[Drop, "Pump readings carry over from the last shift"], [Coins, "Cash count shows short or over as you type"], [SealCheck, "Accounting reviews and checks every report"]] as const).map(([Icon, text]) => (
              <li key={text} className="flex items-center gap-3"><Icon aria-hidden size={22} className="shrink-0 text-cta" />{text}</li>
            ))}
          </ul>
        </div>
        <p className="text-sm text-brand-muted">Branch end-of-shift sales and cash reconciliation</p>
      </section>

      <div className="grid place-items-center px-4 py-10">
        <form onSubmit={submit} className="w-full max-w-sm space-y-5">
          <div>
            <span aria-hidden className="mb-5 grid size-12 place-items-center rounded-xl bg-cta text-on-cta lg:hidden"><GasPump size={26} weight="bold" /></span>
            <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>
            <p className="mt-1 text-muted">Record or review a shift report.</p>
          </div>
          {error && <Notice tone="short">{error}</Notice>}
          <Field label="Username">
            <Input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" autoCorrect="off" required />
          </Field>
          <Field label="Password">
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
          </Field>
          <Button variant="primary" className="w-full" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</Button>
          <p className="text-center text-sm text-muted">Forgot your password? Ask the owner to reset it.</p>
        </form>
      </div>
    </main>
  );
}
