// Core shutter-time logic, shared by the browser UI and the tests.
// No DOM access here except parseXml, which takes a DOMParser-compatible constructor.

export type Counts = Record<string, number>; // shutter time in seconds (as string key) -> frames
export type Agg = Record<string, [frames: number, seconds: number]>;

export type BatchKind = "tap" | "bulb" | "xml" | "scan" | "example";

export interface Batch {
  id: string;
  kind: BatchKind;
  name: string;
  at: number; // ms since epoch
  counts: Counts;
  keys: string[]; // hashed photo identifiers, used to skip duplicates
  cams?: Agg;
  mons?: Agg; // "YYYY-MM" or "unknown"
}

export interface Frame {
  key: string;
  t: number;
  model: string;
  mon: string;
}

export const FULL_STOPS = [1 / 8000, 1 / 4000, 1 / 2000, 1 / 1000, 1 / 500, 1 / 250, 1 / 125, 1 / 60, 1 / 30, 1 / 15, 1 / 8, 1 / 4, 1 / 2, 1, 2, 4, 8, 15, 30];
export const THIRD_STOPS = [1 / 8000, 1 / 6400, 1 / 5000, 1 / 4000, 1 / 3200, 1 / 2500, 1 / 2000, 1 / 1600, 1 / 1250, 1 / 1000, 1 / 800, 1 / 640, 1 / 500, 1 / 400, 1 / 320, 1 / 250, 1 / 200, 1 / 160, 1 / 125, 1 / 100, 1 / 80, 1 / 60, 1 / 50, 1 / 40, 1 / 30, 1 / 25, 1 / 20, 1 / 15, 1 / 13, 1 / 10, 1 / 8, 1 / 6, 1 / 5, 1 / 4, 0.3, 0.4, 0.5, 0.6, 0.8, 1, 1.3, 1.6, 2, 2.5, 3.2, 4, 5, 6, 8, 10, 13, 15, 20, 25, 30];

export const NOCAM = "Camera not recorded";
export const MANUAL = "Manual entries";
export const PHOTO_EXT = /\.(jpe?g|tiff?|dng|nef|nrw|cr2|cr3|crw|arw|srf|sr2|orf|rw2|raf|pef|srw|rwl|3fr|fff|iiq|erf|mef|mos|kdc|dcr|x3f|heic|heif|hif|avif|gpr)$/i;

export const tkey = (t: number) => String(+t.toPrecision(6));
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/** 53-bit string hash (cyrb53), base36. Same algorithm as the artifact version, so keys match. */
export function hkey(str: string): string {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** Shutter speed label: 1/250, 0.5", 30". */
export function lab(t: number): string {
  if (t >= 0.3 - 1e-9) {
    const r = t >= 10 ? Math.round(t) : Math.round(t * 10) / 10;
    return r + '"';
  }
  return "1/" + Math.round(1 / t);
}

/** Human duration: 0.004 s, 12.3 s, 4 min 02.5 s, 1 h 03 min 10.0 s. */
export function fmt(s: number): string {
  if (s <= 0) return "0 s";
  if (s < 1) return (s < 0.01 ? s.toPrecision(2) : s.toFixed(3)) + " s";
  if (s < 60) return s.toFixed(s < 10 ? 2 : 1) + " s";
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const rs = (r < 10 ? "0" : "") + r.toFixed(1);
  return h ? `${h} h ${String(m).padStart(2, "0")} min ${rs} s` : `${m} min ${rs} s`;
}

export function localMonth(ts: number): string {
  const d = new Date(ts);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
}

export function monthOf(date: string | undefined): string {
  const m = String(date || "").match(/^(\d{4})[:\-](\d{2})/);
  return m && +m[2] >= 1 && +m[2] <= 12 ? m[1] + "-" + m[2] : "";
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const monLabel = (m: string) => (m === "unknown" ? "Date not recorded" : MONTHS[+m.slice(5) - 1] + " " + m.slice(0, 4));

/** Parse "1/250", "0.004", "30/1", '2.5"', "2:30", "90s" to seconds. NaN if unreadable. */
export function parseTime(v: unknown): number {
  const s = String(v).trim().replace(/(sec(onds?)?|s|″|")$/i, "").trim();
  let m: RegExpMatchArray | null;
  if ((m = s.match(/^(\d+):(\d{1,2}(?:\.\d+)?)$/))) return +m[1] * 60 + +m[2];
  if ((m = s.match(/^(-?\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/))) {
    const d = +m[2];
    return d ? +m[1] / d : NaN;
  }
  if (/^-?\d*\.?\d+(e-?\d+)?$/i.test(s)) return +s;
  return NaN;
}

const NAMES: Record<string, number> = { exposuretime: 3, exposure_time: 3, shutterspeed: 2, shutter_speed: 2, shutterspeedvalue: 1 };

function readValue(name: string, ns: string | null, raw: string): number {
  let t = parseTime(raw);
  // XMP's exif:ShutterSpeedValue is an APEX value: time = 2^-value
  if (name.toLowerCase() === "shutterspeedvalue" && /ns\.adobe\.com\/exif/i.test(ns || "") && isFinite(t)) t = 2 ** -t;
  return t;
}

/** Read frames from exiftool -X output or XMP sidecars. */
export function parseXml(text: string, fileName: string, Parser: typeof DOMParser = DOMParser): { frames: Frame[]; noTime: number } {
  const doc = new Parser().parseFromString(text, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("not valid XML");
  const out: Frame[] = [];
  let noTime = 0, idx = 0;
  const all = doc.getElementsByTagName("*");
  for (let e = 0; e < all.length; e++) {
    const el = all[e];
    let best: { p: number; name: string; ns: string | null; raw: string } | null = null;
    let model = "", date = "";
    const look = (ln: string, ns: string | null, raw: string) => {
      const l = ln.toLowerCase(), p = NAMES[l];
      if (p && (!best || p > best.p)) best = { p, name: ln, ns, raw };
      else if (l === "model" && !model) model = raw.trim();
      else if ((l === "datetimeoriginal" || l === "createdate" || l === "datetimedigitized") && (!date || l === "datetimeoriginal")) date = raw.trim();
    };
    for (let a = 0; a < el.attributes.length; a++) {
      const at = el.attributes[a];
      look(at.localName || at.name, at.namespaceURI, at.value);
    }
    for (let c = 0; c < el.children.length; c++) {
      const ch = el.children[c];
      if (!ch.children.length && (ch.textContent || "").trim()) look(ch.localName || "", ch.namespaceURI, ch.textContent || "");
    }
    if (!best) continue;
    idx++;
    const b = best as { name: string; ns: string | null; raw: string };
    const t = readValue(b.name, b.ns, b.raw);
    if (!(t > 0) || t > 86400 * 7) { noTime++; continue; }
    let id = el.getAttributeNS("http://www.w3.org/1999/02/22-rdf-syntax-ns#", "about") || el.getAttribute("about") || "";
    if (!id) {
      for (let c = 0; c < el.children.length; c++) {
        const ch = el.children[c];
        if (/^(filename|sourcefile|file|path)$/i.test(ch.localName)) { id = (ch.textContent || "").trim(); break; }
      }
    }
    if (!id) id = el.getAttribute("file") || el.getAttribute("name") || "";
    out.push({ key: id || fileName + "#" + idx, t, model, mon: monthOf(date) });
  }
  return { frames: out, noTime };
}

export interface ExifResult { t: number; num?: number; den?: number; apex?: number; model?: string; date?: string }

/** Find ExposureTime, Model and DateTimeOriginal in a TIFF structure that starts at offset o. */
function tiffAt(dv: DataView, o: number): ExifResult | null {
  if (o + 8 > dv.byteLength) return null;
  const bo = dv.getUint16(o);
  let le: boolean;
  if (bo === 0x4949) le = true; else if (bo === 0x4d4d) le = false; else return null;
  const magic = dv.getUint16(o + 2, le);
  if (![42, 0x4f52, 0x5352, 0x55].includes(magic)) return null; // TIFF, ORF, ORF, RW2
  const u16 = (p: number) => dv.getUint16(p, le), u32 = (p: number) => dv.getUint32(p, le);
  const res: Partial<ExifResult> = {};
  const ifd = (p: number, depth: number) => {
    if (depth > 3 || p < 8 || o + p + 2 > dv.byteLength) return;
    const n = u16(o + p);
    if (n > 1000) return;
    for (let i = 0; i < n; i++) {
      const e = o + p + 2 + i * 12;
      if (e + 12 > dv.byteLength) return;
      const tag = u16(e), type = u16(e + 2), cnt = u32(e + 4);
      if (tag === 0x829a && (type === 5 || type === 10) && res.num == null) {
        const v = o + u32(e + 8);
        if (v + 8 <= dv.byteLength) { res.num = u32(v); res.den = u32(v + 4); }
      } else if (tag === 0x9201 && type === 10 && res.apex == null) {
        const v = o + u32(e + 8);
        if (v + 8 <= dv.byteLength) { const d = dv.getInt32(v + 4, le); if (d) res.apex = dv.getInt32(v, le) / d; }
      } else if ((tag === 0x9003 || tag === 0x0110) && type === 2 && cnt < 128) {
        const v = cnt <= 4 ? e + 8 : o + u32(e + 8);
        if (v + cnt <= dv.byteLength) {
          let s = "";
          for (let j = 0; j < cnt; j++) { const c = dv.getUint8(v + j); if (!c) break; s += String.fromCharCode(c); }
          s = s.trim();
          if (s) { if (tag === 0x9003) res.date ??= s; else res.model ??= s; }
        }
      } else if (tag === 0x8769 && (type === 4 || type === 13)) {
        ifd(u32(e + 8), depth + 1);
      }
    }
  };
  ifd(u32(o + 4), 0);
  if (res.num! > 0 && res.den! > 0) res.t = res.num! / res.den!;
  else if (res.apex != null) res.t = 2 ** -res.apex;
  return res.t! > 0 ? (res as ExifResult) : null;
}

/** Read exposure data from the start of a JPEG, TIFF-based raw, or container (CR3, HEIC, RAF, RW2). */
export function exifFrom(buf: ArrayBuffer): ExifResult | null {
  const dv = new DataView(buf), u8 = new Uint8Array(buf), L = u8.length;
  let r = tiffAt(dv, 0);
  if (r) return r;
  if (u8[0] === 0xff && u8[1] === 0xd8) {
    let i = 2;
    while (i + 4 < L && u8[i] === 0xff) {
      const mk = u8[i + 1], len = dv.getUint16(i + 2);
      if (mk === 0xda) break;
      if (mk === 0xe1 && u8[i + 4] === 0x45 && u8[i + 5] === 0x78 && u8[i + 6] === 0x69 && u8[i + 7] === 0x66) {
        r = tiffAt(dv, i + 10);
        if (r) return r;
      }
      i += 2 + len;
    }
  }
  for (let i = 0; i + 8 < L; i++) {
    const a = u8[i];
    if (a === 0x45 && u8[i + 1] === 0x78 && u8[i + 2] === 0x69 && u8[i + 3] === 0x66 && u8[i + 4] === 0 && u8[i + 5] === 0) {
      r = tiffAt(dv, i + 6);
      if (r) return r;
    } else if ((a === 0x49 && u8[i + 1] === 0x49 && u8[i + 2] === 0x2a && u8[i + 3] === 0) || (a === 0x4d && u8[i + 1] === 0x4d && u8[i + 2] === 0 && u8[i + 3] === 0x2a)) {
      if (i) { r = tiffAt(dv, i); if (r) return r; }
    }
  }
  return null;
}

export function expStr(r: ExifResult): string {
  if (r.num! > 0 && r.den! > 0) {
    if (r.num! < r.den! && r.den! % r.num! === 0) return "1/" + r.den! / r.num!;
    if (r.num! >= r.den!) return String(+(r.num! / r.den!).toPrecision(6));
  }
  const t = r.t;
  return t < 0.25 ? "1/" + Math.round(1 / t) : String(+t.toPrecision(4));
}

/** exiftool-style RDF/XML for a list of scanned photos. */
export function buildXml(rows: { p: string; r: ExifResult }[]): string {
  const x = (s: string) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);
  const L = [
    `<?xml version='1.0' encoding='UTF-8'?>`,
    `<rdf:RDF xmlns:rdf='http://www.w3.org/1999/02/22-rdf-syntax-ns#'`,
    `  xmlns:System='http://ns.exiftool.org/File/System/1.0/'`,
    `  xmlns:IFD0='http://ns.exiftool.org/EXIF/IFD0/1.0/'`,
    `  xmlns:ExifIFD='http://ns.exiftool.org/EXIF/ExifIFD/1.0/'>`,
    `<!-- Written by Shutter time tracker: ${rows.length} photos -->`,
  ];
  for (const { p, r } of rows) {
    L.push(`<rdf:Description rdf:about='${x(p)}'>`, ` <System:FileName>${x(p.split("/").pop() || p)}</System:FileName>`);
    if (r.model) L.push(` <IFD0:Model>${x(r.model)}</IFD0:Model>`);
    L.push(` <ExifIFD:ExposureTime>${x(expStr(r))}</ExifIFD:ExposureTime>`);
    if (r.date) L.push(` <ExifIFD:DateTimeOriginal>${x(r.date)}</ExifIFD:DateTimeOriginal>`);
    L.push(`</rdf:Description>`);
  }
  L.push("</rdf:RDF>", "");
  return L.join("\n");
}

/** Build a batch from frames, skipping photos whose key is already counted. */
export function framesToBatch(frames: Frame[], seen: Set<string>, kind: BatchKind, name: string): { batch: Batch | null; dup: number } {
  const counts: Counts = {}, cams: Agg = {}, mons: Agg = {}, keys: string[] = [];
  let dup = 0;
  for (const f of frames) {
    const h = hkey(f.key);
    if (seen.has(h)) { dup++; continue; }
    seen.add(h);
    keys.push(h);
    const kt = tkey(f.t);
    counts[kt] = (counts[kt] || 0) + 1;
    const c = f.model || NOCAM, m = f.mon || "unknown";
    (cams[c] ??= [0, 0]); cams[c][0]++; cams[c][1] += f.t;
    (mons[m] ??= [0, 0]); mons[m][0]++; mons[m][1] += f.t;
  }
  return { batch: keys.length ? { id: uid(), kind, name, at: Date.now(), counts, keys, cams, mons } : null, dup };
}

const sumOf = (b: Batch) => Object.entries(b.counts).reduce((a, [t, c]) => a + +t * c, 0);
const framesOf = (b: Batch) => Object.values(b.counts).reduce((a, c) => a + c, 0);
export const batchStats = (b: Batch) => ({ n: framesOf(b), s: sumOf(b) });

export function totals(batches: Batch[]) {
  const m = new Map<number, number>();
  let n = 0, sum = 0;
  for (const b of batches) for (const [kt, c] of Object.entries(b.counts)) {
    const t = +kt;
    m.set(t, (m.get(t) || 0) + c);
    n += c;
    sum += t * c;
  }
  const speeds = [...m.entries()].sort((a, b) => a[0] - b[0]).map(([t, c]) => ({ t, n: c, s: t * c }));
  return { speeds, n, sum };
}

export type GroupBy = "cam" | "mon" | "yr";
export function groups(batches: Batch[], by: GroupBy) {
  const g = new Map<string, [number, number]>();
  for (const b of batches) {
    const fallback: Agg = by === "cam"
      ? { [b.kind === "xml" || b.kind === "scan" ? NOCAM : MANUAL]: [framesOf(b), sumOf(b)] }
      : { [localMonth(b.at)]: [framesOf(b), sumOf(b)] };
    const src = (by === "cam" ? b.cams : b.mons) || fallback;
    for (const [k0, [n, s]] of Object.entries(src)) {
      const key = by === "yr" ? (k0 === "unknown" ? k0 : k0.slice(0, 4)) : k0;
      const v = g.get(key) || [0, 0];
      v[0] += n; v[1] += s;
      g.set(key, v);
    }
  }
  const rows = [...g.entries()].map(([key, [n, s]]) => ({ key, n, s }));
  if (by === "cam") rows.sort((a, b) => b.s - a.s);
  else rows.sort((a, b) => (a.key === "unknown" ? 1 : b.key === "unknown" ? -1 : b.key.localeCompare(a.key)));
  return rows;
}

export function toCsv(batches: Batch[]): string {
  const { speeds, n, sum } = totals(batches);
  const q = (v: string | number) => (/[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v));
  const share = (s: number) => (sum ? ((s / sum) * 100).toFixed(2) : "0");
  const L = [["Section", "Item", "Frames", "Open time (s)", "Share of time (%)"].join(",")];
  L.push(["Total", "All frames", n, sum.toFixed(6), "100"].map(q).join(","));
  for (const r of speeds) L.push(["Shutter speed", lab(r.t), r.n, r.s.toFixed(6), share(r.s)].map(q).join(","));
  for (const r of groups(batches, "cam")) L.push(["Camera", r.key, r.n, r.s.toFixed(6), share(r.s)].map(q).join(","));
  for (const r of groups(batches, "mon").reverse()) L.push(["Month", monLabel(r.key), r.n, r.s.toFixed(6), share(r.s)].map(q).join(","));
  return L.join("\n") + "\n";
}
