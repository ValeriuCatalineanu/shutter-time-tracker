"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { irisBlades, irisOpen } from "@/lib/iris";
import { buildPdf, downloadBlob, drawCard } from "@/lib/report";
import { useTally, type SyncState } from "@/lib/store";
import {
  Batch, ExifResult, FULL_STOPS, GroupBy, PHOTO_EXT, THIRD_STOPS, buildXml, exifFrom, fmt, framesToBatch, groups, lab,
  localMonth, monLabel, parseTime, parseXml, toCsv, totals, batchStats,
} from "@/lib/shutter";

type User = { id: string; email: string } | null;
const nf = new Intl.NumberFormat();

function BigTime({ s }: { s: number }) {
  if (s <= 0) return <>0<small> s</small></>;
  if (s < 60) return <>{s < 1 ? s.toFixed(3) : s.toFixed(s < 10 ? 2 : 1)}<small> s</small></>;
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = Math.floor(s % 60);
  return h ? <>{h}<small>h </small>{String(m).padStart(2, "0")}<small>m</small></> : <>{m}<small>m </small>{String(r).padStart(2, "0")}<small>s</small></>;
}

function Iris({ open }: { open: number }) {
  const [cur, setCur] = useState(open);
  const from = useRef(open);
  useEffect(() => {
    const dur = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 600;
    const a = from.current;
    let raf = 0, start = -1;
    const step = (now: number) => {
      if (start < 0) start = now;
      const p = dur ? Math.min(1, Math.max(0, (now - start) / dur)) : 1, e = 1 - (1 - p) ** 3, v = a + (open - a) * e;
      from.current = v; setCur(v);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [open]);
  return (
    <svg className="iris" viewBox="-110 -110 220 220" role="img" aria-label="Aperture iris that opens as the total time grows">
      <defs>
        <radialGradient id="gHouse" cx="40%" cy="35%"><stop offset="0" stopColor="#3a3d42" /><stop offset="1" stopColor="#121315" /></radialGradient>
        <linearGradient id="gBlade" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#2b2e33" /><stop offset="1" stopColor="#16181b" /></linearGradient>
        <radialGradient id="gHole"><stop offset="0" stopColor="#ff8a5c" /><stop offset=".55" stopColor="#ff4a36" /><stop offset="1" stopColor="#5a130b" /></radialGradient>
        <clipPath id="cInner"><circle r="88" /></clipPath>
      </defs>
      <circle r="108" fill="url(#gHouse)" stroke="rgba(255,255,255,.12)" />
      <circle r="96" fill="none" stroke="rgba(255,255,255,.07)" strokeWidth="6" strokeDasharray="1 5.5" />
      <circle r="88" fill="url(#gHole)" />
      <g clipPath="url(#cInner)">
        {irisBlades(cur).map((p, i) => (
          <path key={i} d={"M" + p.map((q) => q[0].toFixed(1) + " " + q[1].toFixed(1)).join("L") + "Z"} fill="url(#gBlade)" stroke="#060708" strokeWidth="1.2" />
        ))}
      </g>
      <circle r="88" fill="none" stroke="#08090a" strokeWidth="3" />
    </svg>
  );
}

function Bars({ rows, total, topMark }: { rows: { label: string; n: number; s: number }[]; total: number; topMark?: boolean }) {
  const max = Math.max(0, ...rows.map((r) => r.s));
  if (!rows.length) return <p className="empty">Nothing yet. The breakdown appears as you add frames.</p>;
  return (
    <div className="rows">
      {rows.map((r) => (
        <div key={r.label} className={"row" + (topMark && r.s === max ? " top" : "")}>
          <span className="sp" title={r.label}>{r.label}</span>
          <div className="bar"><i style={{ width: Math.max(0.8, max ? (r.s / max) * 100 : 0).toFixed(2) + "%" }} /></div>
          <span className="v"><b>{fmt(r.s)}</b> · {nf.format(r.n)} fr · {total ? ((r.s / total) * 100).toFixed(r.s / total < 0.01 ? 2 : 1) : 0}%</span>
        </div>
      ))}
    </div>
  );
}

function ProLock({ user, isPro, accountsEnabled, what, children }: { user: User; isPro: boolean; accountsEnabled: boolean; what: string; children: React.ReactNode }) {
  if (isPro) return <>{children}</>;
  return (
    <div className="locked">
      <div className="lockbody" aria-hidden="true">{children}</div>
      <div className="lockcta">
        <p><b>Pro:</b> {what}</p>
        {!accountsEnabled ? <p className="note">Accounts are not set up on this server yet.</p>
          : user ? <form action="/api/checkout" method="post"><button className="primary" type="submit">Upgrade to Pro</button></form>
          : <Link className="btn primary" href="/login">Sign in to upgrade</Link>}
      </div>
    </div>
  );
}

const SYNC_LABEL: Record<SyncState, string> = { local: "This device only", loading: "Connecting…", synced: "Synced", saving: "Saving…", error: "Sync paused", readonly: "Cloud copy read-only" };

export default function Tracker({ user, isPro, accountsEnabled, proParam }: { user: User; isPro: boolean; accountsEnabled: boolean; proParam?: string }) {
  const tally = useTally(user?.id ?? null, isPro);
  const { batches } = tally;
  const { speeds, n, sum } = useMemo(() => totals(batches), [batches]);
  const [thirds, setThirds] = useState(false);
  const [per, setPer] = useState("1");
  const [bulb, setBulb] = useState("");
  const [bulbMsg, setBulbMsg] = useState("");
  const [impMsg, setImpMsg] = useState("");
  const [group, setGroup] = useState<GroupBy>("cam");
  const [rMsg, setRMsg] = useState("");
  const [card, setCard] = useState(false);
  const [armed, setArmed] = useState(false);
  const cardRef = useRef<HTMLCanvasElement>(null);
  const notice = proParam === "welcome"
    ? (isPro ? "Welcome to Pro. Everything is unlocked." : "Thanks! Your payment is processing; Pro unlocks in a moment. Refresh if it doesn't.")
    : proParam === "cancelled" ? "Checkout cancelled. Nothing was charged." : "";

  const perN = Math.max(1, Math.floor(+per || 1));
  const speedRows = speeds.map((r) => ({ label: lab(r.t), n: r.n, s: r.s }));
  let find = "";
  if (n && speeds.length > 1) {
    const top = speeds.reduce((a, b) => (b.s > a.s ? b : a)), most = speeds.reduce((a, b) => (b.n > a.n ? b : a));
    find = top.t === most.t
      ? `${lab(top.t)} is your most used speed and also the biggest share of open time, ${((top.s / sum) * 100).toFixed(0)}%.`
      : `Your most used speed, ${lab(most.t)}, is ${((most.n / n) * 100).toFixed(0)}% of frames but only ${((most.s / sum) * 100).toFixed(1)}% of the time. The ${nf.format(top.n)} frame${top.n > 1 ? "s" : ""} at ${lab(top.t)} make up ${((top.s / sum) * 100).toFixed(0)}%.`;
  }

  async function importFiles(files: File[]) {
    const msgs: string[] = [];
    const seen = tally.seenKeys();
    for (const f of files) {
      try {
        const r = parseXml(await f.text(), f.name);
        const { batch, dup } = framesToBatch(r.frames, seen, "xml", f.name);
        if (batch) tally.addBatch(batch);
        if (!r.frames.length && !r.noTime) { msgs.push(`${f.name}: no ExposureTime, ShutterSpeed or ShutterSpeedValue found.`); continue; }
        const k = batch?.keys.length ?? 0;
        msgs.push(`${f.name}: ${nf.format(k)} frame${k === 1 ? "" : "s"} added${dup ? `, ${nf.format(dup)} already loaded and skipped` : ""}${r.noTime ? `, ${nf.format(r.noTime)} unreadable` : ""}.`);
      } catch (e) {
        msgs.push(`${f.name}: could not read it (${(e as Error).message}).`);
      }
    }
    setImpMsg(msgs.join("\n"));
  }

  async function saveCsv() { downloadBlob(`shutter-time-${localMonth(Date.now())}.csv`, new Blob([toCsv(batches)], { type: "text/csv" })); }
  async function savePdf() {
    setRMsg("Building the PDF…");
    try { downloadBlob(`shutter-time-report-${localMonth(Date.now())}.pdf`, await buildPdf(batches)); setRMsg(""); }
    catch { setRMsg("Could not build the PDF."); }
  }
  useEffect(() => { if (card && cardRef.current) document.fonts.ready.then(() => cardRef.current && drawCard(cardRef.current, batches)); }, [card, batches]);

  const grp = groups(batches, group).map((r) => ({ label: group === "cam" ? r.key : group === "mon" ? monLabel(r.key) : r.key === "unknown" ? "Date not recorded" : r.key, n: r.n, s: r.s }));
  const log = batches.slice().sort((a, b) => b.at - a.at);

  return (
    <div className="wrap">
      <nav className="nav">
        <div className="brand"><span className="dot" />Shutter time tracker</div>
        <span className="ctl">
          <span className={"sync" + (tally.sync === "synced" ? " on" : "")}>{SYNC_LABEL[tally.sync]}</span>
          {user ? (
            <>
              {isPro ? <form action="/api/portal" method="post"><button className="ghost" type="submit">Manage Pro</button></form> : <form action="/api/checkout" method="post"><button className="primary" type="submit">Go Pro</button></form>}
              <form action="/auth/signout" method="post"><button className="ghost" type="submit" title={user.email}>Sign out</button></form>
            </>
          ) : accountsEnabled ? <Link className="btn" href="/login">Sign in</Link> : null}
        </span>
      </nav>
      {notice && <p className="notice">{notice}</p>}

      <div className="hero" aria-live="polite">
        <div>
          {tally.example && (
            <div className="example"><span>Example tally. Your first tap or import replaces it.</span><button type="button" onClick={tally.clearExample}>Start empty</button></div>
          )}
          <div className="lbl">Your shutter has been open for</div>
          <div className="big num"><BigTime s={sum} /></div>
          <div className="exact">{n ? `${fmt(sum)} · ${sum.toLocaleString(undefined, { maximumFractionDigits: 4 })} seconds in total` : "Tap a speed, load XML or scan a folder to begin."}</div>
          <div className="stats">
            <div><div className="num">{nf.format(n)}</div><div>frames</div></div>
            <div><div className="num">{n ? lab(sum / n) : "–"}</div><div>average exposure</div></div>
            <div><div className="num">{speeds.length ? lab(speeds[speeds.length - 1].t) : "–"}</div><div>longest</div></div>
            <div><div className="num">{speeds.length}</div><div>speeds used</div></div>
          </div>
          {find && <p className="find">{find}</p>}
        </div>
        <Iris open={irisOpen(sum)} />
      </div>

      <div className="grid">
        <div className="col">
          <section>
            <header>
              <h2>Add frames</h2>
              <span className="seg" role="group" aria-label="Speed steps">
                <button type="button" aria-pressed={!thirds} onClick={() => setThirds(false)}>Full stops</button>
                <button type="button" aria-pressed={thirds} onClick={() => setThirds(true)}>1/3 stops</button>
              </span>
            </header>
            <div className="ctl"><label htmlFor="per">Frames per tap</label><input id="per" type="number" min={1} step={1} inputMode="numeric" value={per} onChange={(e) => setPer(e.target.value)} /></div>
            <div className="keys">
              {(thirds ? THIRD_STOPS : FULL_STOPS).map((t) => (
                <button key={t} type="button" aria-label={`Add frames at ${lab(t)}`} onClick={() => tally.addFrames(t, perN, "tap")}>{lab(t)}</button>
              ))}
            </div>
            <form className="ctl" onSubmit={(e) => {
              e.preventDefault();
              const t = parseTime(bulb);
              if (!(t > 0)) { setBulbMsg("Type seconds (90), minutes:seconds (2:30) or a fraction (1/320)."); return; }
              tally.addFrames(t, perN, "bulb");
              setBulbMsg(`Added ${perN} × ${lab(t)} (${fmt(t)} each).`); setBulb("");
            }}>
              <label htmlFor="bulb">Bulb or custom</label>
              <input id="bulb" type="text" placeholder="90, 2:30 or 1/320" autoComplete="off" value={bulb} onChange={(e) => setBulb(e.target.value)} />
              <button type="submit">Add</button>
            </form>
            {bulbMsg && <p className="msg">{bulbMsg}</p>}
          </section>

          <section>
            <header><h2>Load XML data</h2></header>
            <p className="note">exiftool XML exports and XMP sidecars from Lightroom, Bridge, Capture One or exiftool. Each photo with an exposure time counts once; photos already loaded are skipped.</p>
            <DropZone accept=".xml,.xmp,.txt,text/xml,application/xml" title="Drop .xml or .xmp files" sub="or click to choose, several at once is fine" onFiles={importFiles} />
            {impMsg && <p className="msg">{impMsg}</p>}
          </section>

          <section className="pro">
            <header><h2>Build XML from a folder <span className="pill">PRO</span></h2></header>
            <ProLock user={user} isPro={isPro} accountsEnabled={accountsEnabled} what="scan a whole folder of JPEGs and raws and build the XML for you. Pro also syncs your tally across devices.">
              <FolderScan onAdd={(xml, name) => {
                const { frames } = parseXml(xml, name);
                const { batch, dup } = framesToBatch(frames, tally.seenKeys(), "scan", name);
                if (batch) tally.addBatch(batch);
                return `${nf.format(batch?.keys.length ?? 0)} photos added${dup ? `, ${nf.format(dup)} already counted` : ""}.`;
              }} />
            </ProLock>
          </section>
        </div>

        <div className="col">
          <section>
            <header><h2>Where the time went</h2></header>
            <p className="note">Bar length is each speed&apos;s share of the total open time.</p>
            <Bars rows={speedRows} total={sum} topMark />
          </section>

          <section>
            <header>
              <h2>By camera and date <span className="pill">PRO</span></h2>
              <span className="seg" role="group" aria-label="Group by">
                {(["cam", "mon", "yr"] as GroupBy[]).map((g) => (
                  <button key={g} type="button" aria-pressed={group === g} onClick={() => setGroup(g)}>{g === "cam" ? "Camera" : g === "mon" ? "Month" : "Year"}</button>
                ))}
              </span>
            </header>
            <ProLock user={user} isPro={isPro} accountsEnabled={accountsEnabled} what="see your open time per camera body, month and year.">
              <div className="grp"><Bars rows={grp} total={sum} /></div>
            </ProLock>
          </section>

          <section>
            <header><h2>Report and share <span className="pill">PRO</span></h2></header>
            <ProLock user={user} isPro={isPro} accountsEnabled={accountsEnabled} what="CSV and PDF reports, plus a share card image for social posts.">
              <div className="ctl">
                <button type="button" onClick={saveCsv}>Download CSV</button>
                <button type="button" onClick={savePdf}>Download PDF</button>
                <button type="button" className="primary" onClick={() => setCard(true)}>Make share card</button>
              </div>
              {card && (
                <div>
                  <canvas ref={cardRef} className="card" width={1080} height={1350} aria-label="Share card preview" />
                  <div className="ctl">
                    <button type="button" className="primary" onClick={() => cardRef.current?.toBlob((b) => b && downloadBlob("my-shutter-time.png", b), "image/png")}>Save image</button>
                    <button type="button" onClick={() => setCard(false)}>Close</button>
                  </div>
                </div>
              )}
              {rMsg && <p className="msg">{rMsg}</p>}
            </ProLock>
          </section>

          <section>
            <header>
              <h2>Log</h2>
              <span className="ctl">
                <button type="button" disabled={!tally.canUndo} onClick={tally.undo}>Undo</button>
                <button type="button" onClick={() => {
                  if (!armed) { setArmed(true); setTimeout(() => setArmed(false), 3000); return; }
                  setArmed(false); tally.clearAll();
                }}>{armed ? "Tap again to clear" : "Clear all"}</button>
              </span>
            </header>
            <ul className="log">
              {log.length ? log.slice(0, 200).map((b: Batch) => {
                const { n: fr, s } = batchStats(b);
                const isFile = b.kind === "xml" || b.kind === "scan";
                return (
                  <li key={b.id}>
                    <span>
                      {isFile ? b.name : Object.entries(b.counts).map(([t, c]) => `${nf.format(c)} × ${lab(+t)}`).join(", ")}
                      <small>{isFile ? `${nf.format(fr)} frames · ${fmt(s)}` : (tally.example ? b.name + " · " : "") + fmt(s)}</small>
                    </span>
                    <button type="button" onClick={() => tally.remove(b.id)}>Remove</button>
                  </li>
                );
              }) : <li className="empty">No entries yet.</li>}
            </ul>
          </section>

          <section>
            <header><h2>Other ways to get XML</h2></header>
            <h3>exiftool</h3>
            <p className="note">For a whole archive from the command line. <code>-r</code> includes subfolders.</p>
            <pre><code>exiftool -X -r -ExposureTime -Model -DateTimeOriginal /path/to/photos &gt; shots.xml</code></pre>
            <h3>Lightroom Classic</h3>
            <p className="note">Select the photos, then Metadata › Save Metadata to File (Ctrl/Cmd+S). For raw files this writes an .xmp sidecar beside each one; load those sidecars above.</p>
          </section>
        </div>
      </div>
      <footer>Exposure times are what the camera recorded. Photos are read in your browser and never uploaded.</footer>
    </div>
  );
}

function DropZone({ accept, title, sub, onFiles, directory }: { accept?: string; title: string; sub: string; onFiles: (f: File[]) => void; directory?: boolean }) {
  const [over, setOver] = useState(false);
  const extra = directory ? ({ webkitdirectory: "", directory: "" } as Record<string, string>) : {};
  return (
    <label className={"drop" + (over ? " over" : "")}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); onFiles([...e.dataTransfer.files]); }}>
      <input type="file" multiple accept={accept} {...extra} onChange={(e) => { onFiles([...(e.target.files || [])]); e.target.value = ""; }} />
      <strong>{title}</strong>
      <span className="note">{sub}</span>
    </label>
  );
}

type Scan = { rows: { p: string; r: ExifResult }[]; miss: string[]; done: number; total: number; sum: number; skipped: number; finished: boolean; xml: string };

async function walkEntry(entry: FileSystemEntry, path: string, out: { f: File; p: string }[]) {
  if (entry.isFile) {
    await new Promise<void>((r) => (entry as FileSystemFileEntry).file((f) => { out.push({ f, p: path + f.name }); r(); }, () => r()));
  } else if (entry.isDirectory) {
    const rd = (entry as FileSystemDirectoryEntry).createReader();
    let batch: FileSystemEntry[];
    do {
      batch = await new Promise<FileSystemEntry[]>((r) => rd.readEntries(r, () => r([])));
      for (const e of batch) await walkEntry(e, path + entry.name + "/", out);
    } while (batch.length);
  }
}

async function readOne(f: File) {
  let r = exifFrom(await f.slice(0, 512 * 1024).arrayBuffer());
  if (!r && f.size > 512 * 1024) r = exifFrom(await f.slice(0, 8 * 1024 * 1024).arrayBuffer());
  return r;
}

function FolderScan({ onAdd }: { onAdd: (xml: string, name: string) => string }) {
  const [scan, setScan] = useState<Scan | null>(null);
  const [msg, setMsg] = useState("");
  const stop = useRef(false);

  async function run(list: { f: File; p: string }[]) {
    const items = list.filter((x) => PHOTO_EXT.test(x.p));
    const s: Scan = { rows: [], miss: [], done: 0, total: items.length, sum: 0, skipped: list.length - items.length, finished: false, xml: "" };
    stop.current = false; setMsg("");
    setScan({ ...s });
    let i = 0, last = 0;
    const worker = async () => {
      while (i < items.length && !stop.current) {
        const it = items[i++];
        try { const r = await readOne(it.f); if (r) { s.rows.push({ p: it.p, r }); s.sum += r.t; } else s.miss.push(it.p); } catch { s.miss.push(it.p); }
        s.done++;
        if (performance.now() - last > 150) { last = performance.now(); setScan({ ...s }); }
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    s.rows.sort((a, b) => a.p.localeCompare(b.p, undefined, { numeric: true }));
    s.xml = buildXml(s.rows);
    s.finished = true;
    setScan({ ...s });
    if (s.miss.length) setMsg(`No exposure time in ${nf.format(s.miss.length)}: ${s.miss.slice(0, 5).join(", ")}${s.miss.length > 5 ? " …" : ""}.`);
  }

  const name = () => {
    const p = scan?.rows[0]?.p || "";
    return (p.includes("/") ? p.split("/")[0] : "photos").replace(/[^\w.-]+/g, "-") + "-shutter.xml";
  };

  return (
    <div>
      <p className="note">Reads each photo&apos;s exposure time in your browser and writes one exiftool-style XML file. JPEG, TIFF, HEIC and most raws: NEF, CR2, CR3, ARW, DNG, ORF, RW2, RAF, PEF, SRW.</p>
      <label className="drop"
        onDragOver={(e) => e.preventDefault()}
        onDrop={async (e) => {
          e.preventDefault();
          const entries = [...e.dataTransfer.items].map((i) => i.webkitGetAsEntry()).filter(Boolean) as FileSystemEntry[];
          const out: { f: File; p: string }[] = [];
          for (const en of entries) await walkEntry(en, "", out);
          run(out);
        }}>
        <input type="file" multiple {...({ webkitdirectory: "", directory: "" } as Record<string, string>)}
          onChange={(e) => { run([...(e.target.files || [])].map((f) => ({ f, p: f.webkitRelativePath || f.name }))); e.target.value = ""; }} />
        <strong>Drop a folder here</strong>
        <span className="note">or click to pick one</span>
      </label>
      {scan && (
        <div>
          <div className="prog"><i style={{ width: (scan.total ? (scan.done / scan.total) * 100 : 100).toFixed(1) + "%" }} /></div>
          <div className="note">{scan.total ? `${nf.format(scan.done)} of ${nf.format(scan.total)} photos read` : "No photos found"}{scan.skipped ? ` · ${nf.format(scan.skipped)} other files ignored` : ""}</div>
          <div className="chips">
            <div><div className="num">{nf.format(scan.rows.length)}</div><div>with exposure time</div></div>
            <div><div className="num">{nf.format(scan.miss.length)}</div><div>without one</div></div>
            <div><div className="num">{fmt(scan.sum)}</div><div>shutter open</div></div>
          </div>
          <div className="ctl">
            <button type="button" className="primary" disabled={!scan.finished || !scan.rows.length} onClick={() => setMsg(onAdd(scan.xml, name()))}>Add to tally</button>
            <button type="button" disabled={!scan.finished || !scan.rows.length} onClick={() => downloadBlob(name(), new Blob([scan.xml], { type: "application/xml" }))}>Save XML</button>
            <button type="button" disabled={scan.finished} onClick={() => { stop.current = true; }}>Stop</button>
          </div>
        </div>
      )}
      {msg && <p className="msg">{msg}</p>}
    </div>
  );
}
