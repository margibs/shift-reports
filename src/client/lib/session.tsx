import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { Me } from "../../shared/access.ts";
import { api, ApiError } from "./api.ts";

export type BranchInfo = { id: number; name: string; shiftsPerDay: number; fuels: { name: string; pumpCount: number }[] };
export type Boot = {
  me: Me;
  branches: BranchInfo[];
  categories: { id: number; name: string; active: number }[];
  jumpLiters: number;
};

type SessionCtx = { boot: Boot; reload: () => Promise<void>; signOut: () => Promise<void> };
const Ctx = createContext<SessionCtx | null>(null);

export const useSession = () => {
  const s = useContext(Ctx);
  if (!s) throw new Error("useSession outside SessionProvider");
  return s;
};

/** Loads /api/me. Renders `login` when signed out, children when signed in. */
export function SessionProvider({ children, login }: { children: ReactNode; login: (onDone: () => void) => ReactNode }) {
  const [boot, setBoot] = useState<Boot | null | undefined>(undefined);

  const reload = useCallback(async () => {
    try {
      setBoot(await api<Boot>("/api/me"));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setBoot(null);
      else setBoot((b) => b ?? null); // offline on first load: show login (it will report the error)
    }
  }, []);

  useEffect(() => {
    reload();
    const expired = () => setBoot(null);
    window.addEventListener("auth:expired", expired);
    return () => window.removeEventListener("auth:expired", expired);
  }, [reload]);

  const signOut = useCallback(async () => {
    await api("/api/auth/sign-out", { method: "POST", body: {} }).catch(() => {});
    setBoot(null);
  }, []);

  if (boot === undefined) return <div className="grid min-h-dvh place-items-center text-muted">Loading…</div>;
  if (boot === null) return <>{login(reload)}</>;
  return <Ctx.Provider value={{ boot, reload, signOut }}>{children}</Ctx.Provider>;
}
