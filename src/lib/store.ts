"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Batch, MANUAL, tkey, uid } from "./shutter";

const KEY = "shutter-tally-v1";
type Saved = { batches: Batch[]; example: boolean };
export type SyncState = "local" | "loading" | "synced" | "saving" | "error" | "readonly";

function sample(): Saved {
  const mk = (name: string, counts: Record<string, number>, cam: string, mon: string): Batch => {
    const n = Object.values(counts).reduce((a, b) => a + b, 0);
    const s = Object.entries(counts).reduce((a, [t, c]) => a + +t * c, 0);
    return { id: uid(), kind: "tap", name, at: Date.now(), counts, keys: [], cams: { [cam]: [n, s] }, mons: { [mon]: [n, s] } };
  };
  return {
    example: true,
    batches: [
      mk("Example: wedding day", { [tkey(1 / 250)]: 420, [tkey(1 / 125)]: 180, [tkey(1 / 60)]: 40, [tkey(1 / 1000)]: 95 }, "Example body A", "2026-09"),
      mk("Example: night shots", { [tkey(2)]: 6, [tkey(30)]: 2 }, "Example body B", "2026-11"),
    ],
  };
}

function readLocal(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || "null");
    if (s && Array.isArray(s.batches)) return { batches: s.batches.filter((b: Batch) => (b.kind as string) !== "example"), example: !!s.example };
  } catch {}
  return sample();
}

type Row = Omit<Batch, never> & { user_id?: string };
const toRow = (b: Batch) => ({ id: b.id, kind: b.kind, name: b.name, at: b.at, counts: b.counts, keys: b.keys, cams: b.cams ?? null, mons: b.mons ?? null });
const fromRow = (r: Row): Batch => ({ id: r.id, kind: r.kind, name: r.name, at: Number(r.at), counts: r.counts, keys: r.keys || [], cams: r.cams ?? undefined, mons: r.mons ?? undefined });

/**
 * The tally. Always kept in localStorage; for Pro accounts also synced to Supabase.
 * Free accounts that were Pro before can still read their cloud rows.
 */
export function useTally(userId: string | null, isPro: boolean) {
  const [saved, setSaved] = useState<Saved>({ batches: [], example: false });
  const [loaded, setLoaded] = useState(false);
  const [sync, setSync] = useState<SyncState>("local");
  const [undoStack, setUndoStack] = useState<Saved[]>([]);
  const known = useRef(new Map<string, string>());
  const flushing = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef(saved);
  useEffect(() => { latest.current = saved; }, [saved]);

  // Load: local first, then merge with the cloud.
  useEffect(() => {
    const local = readLocal();
    // Reading browser storage has to wait until after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSaved(local);
    setLoaded(true);
    if (!userId) return;
    const sb = createClient();
    setSync("loading");
    (async () => {
      const { data, error } = await sb.from("batches").select("*").order("at");
      if (error) { setSync("error"); return; }
      const remote = new Map((data as Row[]).map((r) => [r.id, fromRow(r)]));
      if (isPro) {
        const missing = local.example ? [] : local.batches.filter((b) => !remote.has(b.id));
        if (missing.length) {
          const { error: e2 } = await sb.from("batches").upsert(missing.map(toRow));
          if (e2) { setSync("error"); return; }
          missing.forEach((b) => remote.set(b.id, b));
        }
      }
      known.current = new Map([...remote].map(([id, b]) => [id, JSON.stringify(toRow(b))]));
      const merged = [...remote.values()].sort((a, b) => a.at - b.at);
      if (merged.length || isPro) setSaved({ batches: merged.length ? merged : local.batches, example: merged.length ? false : local.example });
      setSync(isPro ? "synced" : "readonly");
    })();
  }, [userId, isPro]);

  const flushRef = useRef<() => Promise<void>>(async () => {});
  const flush = useCallback(async () => {
    if (!userId || !isPro) return;
    if (flushing.current) { timer.current = setTimeout(() => flushRef.current(), 500); return; }
    flushing.current = true;
    setSync("saving");
    const sb = createClient();
    try {
      const cur = latest.current.example ? [] : latest.current.batches;
      const want = new Map(cur.map((b) => [b.id, JSON.stringify(toRow(b))]));
      const changed = [...want].filter(([id, js]) => known.current.get(id) !== js).map(([, js]) => JSON.parse(js));
      if (changed.length) {
        const { error } = await sb.from("batches").upsert(changed);
        if (error) throw error;
        changed.forEach((r) => known.current.set(r.id, JSON.stringify(r)));
      }
      const gone = [...known.current.keys()].filter((id) => !want.has(id));
      if (gone.length) {
        const { error } = await sb.from("batches").delete().in("id", gone);
        if (error) throw error;
        gone.forEach((id) => known.current.delete(id));
      }
      setSync("synced");
    } catch {
      setSync("error");
    } finally {
      flushing.current = false;
    }
  }, [userId, isPro]);
  useEffect(() => { flushRef.current = flush; }, [flush]);

  useEffect(() => {
    if (!loaded) return;
    try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch {}
    if (userId && isPro && sync !== "loading") {
      clearTimeout(timer.current);
      timer.current = setTimeout(flush, 600);
    }
  }, [saved, loaded, userId, isPro, flush, sync]);

  const update = useCallback((fn: (s: Saved) => Saved) => {
    setSaved((s) => {
      setUndoStack((u) => [...u.slice(-59), s]);
      return fn(s);
    });
  }, []);

  const api = {
    batches: saved.batches,
    example: saved.example,
    loaded,
    sync,
    canUndo: undoStack.length > 0,
    undo() {
      const s = undoStack[undoStack.length - 1];
      if (s) { setUndoStack(undoStack.slice(0, -1)); setSaved(s); }
    },
    clearExample() { update((s) => (s.example ? { batches: [], example: false } : s)); },
    clearAll() { update(() => ({ batches: [], example: false })); },
    remove(id: string) { update((s) => ({ ...s, batches: s.batches.filter((b) => b.id !== id) })); },
    addBatch(b: Batch) { update((s) => ({ example: false, batches: [...(s.example ? [] : s.batches), b] })); },
    addFrames(t: number, n: number, kind: "tap" | "bulb") {
      update((s) => {
        const base = s.example ? [] : s.batches;
        const last = base[base.length - 1], kt = tkey(t);
        if (kind === "tap" && last && last.kind === "tap" && Object.keys(last.counts).length === 1 && last.counts[kt] && Date.now() - last.at < 60000) {
          const nb = { ...last, at: Date.now(), counts: { [kt]: last.counts[kt] + n } };
          return { example: false, batches: [...base.slice(0, -1), nb] };
        }
        return { example: false, batches: [...base, { id: uid(), kind, name: kind === "tap" ? "Tap" : "Bulb", at: Date.now(), counts: { [kt]: n }, keys: [] }] };
      });
    },
    seenKeys() { const s = new Set<string>(); for (const b of latest.current.batches) for (const k of b.keys) s.add(k); return s; },
  };
  return api;
}

export { MANUAL };
