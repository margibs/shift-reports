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
    <main className="grid min-h-dvh place-items-center px-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-5">
        <div>
          <div className="mb-3 grid size-12 place-items-center rounded-xl bg-accent text-xl font-bold text-white dark:text-[#1b1a18]">₱</div>
          <h1 className="text-2xl font-bold tracking-tight">Branch Shift Reports</h1>
          <p className="text-muted">Sign in to record or review a shift.</p>
        </div>
        {error && <Notice tone="short">{error}</Notice>}
        <Field label="Username">
          <Input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" autoCorrect="off" required />
        </Field>
        <Field label="Password">
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
        </Field>
        <Button variant="primary" className="w-full" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</Button>
        <p className="text-center text-xs text-muted">Forgot your password? Ask the owner to reset it.</p>
      </form>
    </main>
  );
}
