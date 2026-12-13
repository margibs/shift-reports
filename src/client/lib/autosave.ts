import { useCallback, useEffect, useRef, useState } from "react";
import type { ReportBody } from "../../shared/types.ts";
import { api, ApiError } from "./api.ts";

export type SaveState = "saved" | "pending" | "saving" | "offline" | "conflict" | "error";
type Local = { body: ReportBody; version: number; at: number };

const key = (id: number) => `bsr:report:${id}`;
const readLocal = (id: number): Local | null => {
  try { return JSON.parse(localStorage.getItem(key(id)) ?? "null"); } catch { return null; }
};

/**
 * Every edit is written to localStorage immediately; the server copy is saved after 1.5 s idle,
 * one request at a time, with an optimistic version check. Offline saves retry on reconnect.
 */
export function useAutosave(id: number, server: { body: ReportBody; version: number } | null, enabled: boolean) {
  const [body, setBody] = useState<ReportBody | null>(null);
  const [state, setState] = useState<SaveState>("saved");
  const [restored, setRestored] = useState(false);
  const version = useRef(0);
  const latest = useRef<ReportBody | null>(null);
  const dirty = useRef(false);
  const inflight = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const flush = useCallback(async () => {
    if (!enabled || inflight.current || !dirty.current || !latest.current) return;
    inflight.current = true;
    dirty.current = false;
    const sending = latest.current;
    setState("saving");
    try {
      const res = await api<{ version: number }>(`/api/reports/${id}`, { method: "PUT", body: { body: sending, version: version.current } });
      version.current = res.version;
      if (latest.current === sending) localStorage.removeItem(key(id));
      else localStorage.setItem(key(id), JSON.stringify({ body: latest.current, version: version.current, at: Date.now() }));
      setState(dirty.current ? "pending" : "saved");
    } catch (e) {
      dirty.current = true;
      setState(e instanceof ApiError ? (e.status === 409 ? "conflict" : "error") : "offline");
    } finally {
      inflight.current = false;
    }
    if (dirty.current) timer.current = setTimeout(flush, 1500);
  }, [id, enabled]);

  // Initialise from server, preferring an unsaved local copy of the same version.
  useEffect(() => {
    if (!server) return;
    version.current = server.version;
    const local = readLocal(id);
    if (enabled && local && local.version === server.version && JSON.stringify(local.body) !== JSON.stringify(server.body)) {
      latest.current = local.body;
      setBody(local.body);
      setRestored(true);
      dirty.current = true;
      setState("pending");
      timer.current = setTimeout(flush, 500); // push the restored copy to the server
    } else {
      localStorage.removeItem(key(id));
      latest.current = server.body;
      setBody(server.body);
      setState("saved");
    }
  }, [id, server, enabled, flush]);

  const update = useCallback((next: ReportBody) => {
    latest.current = next;
    setBody(next);
    dirty.current = true;
    localStorage.setItem(key(id), JSON.stringify({ body: next, version: version.current, at: Date.now() }));
    setState((s) => (s === "conflict" ? s : "pending"));
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 1500);
  }, [id, flush]);

  useEffect(() => {
    const retry = () => { if (dirty.current) flush(); };
    window.addEventListener("online", retry);
    const iv = setInterval(retry, 15000);
    return () => { window.removeEventListener("online", retry); clearInterval(iv); clearTimeout(timer.current); };
  }, [flush]);

  // Save immediately before an action (submit etc.). Resolves true when the server copy is current.
  const saveNow = useCallback(async () => {
    clearTimeout(timer.current);
    while (inflight.current) await new Promise((r) => setTimeout(r, 100));
    await flush();
    return !dirty.current;
  }, [flush]);

  return { body, update, state, restored, saveNow, version };
}
