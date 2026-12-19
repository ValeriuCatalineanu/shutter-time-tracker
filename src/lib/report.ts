import { Batch, fmt, groups, lab, monLabel, totals } from "./shutter";
import { drawIris, irisOpen } from "./iris";

export function reportData(batches: Batch[]) {
  const { speeds, n, sum } = totals(batches);
  const known = groups(batches, "mon").map((r) => r.key).filter((k) => k !== "unknown").sort();
  const period = known.length ? (known[0] === known[known.length - 1] ? monLabel(known[0]) : `${monLabel(known[0])} to ${monLabel(known[known.length - 1])}`) : "";
  return {
    n, sum, period,
    speeds: speeds.map((r) => ({ label: lab(r.t), n: r.n, s: r.s })),
    cams: groups(batches, "cam").map((r) => ({ label: r.key, n: r.n, s: r.s })),
    mons: groups(batches, "mon").reverse().map((r) => ({ label: monLabel(r.key), n: r.n, s: r.s })),
  };
}

export function bigText(s: number) {
  if (s < 60) return (s < 1 ? s.toFixed(3) : s.toFixed(s < 10 ? 2 : 1)) + " s";
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = Math.floor(s % 60);
  return h ? `${h} h ${m} min` : `${m} min ${r} s`;
}

/** 1080×1350 share image. */
export function drawCard(c: HTMLCanvasElement, batches: Batch[]) {
  const x = c.getContext("2d")!, W = 1080, H = 1350, d = reportData(batches);
  c.width = W; c.height = H;
  const g = x.createRadialGradient(W * 0.75, H * 0.32, 40, W * 0.6, H * 0.4, W * 1.1);
  g.addColorStop(0, "#3a1712"); g.addColorStop(0.45, "#131416"); g.addColorStop(1, "#0a0b0c");
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.strokeStyle = "rgba(255,255,255,.04)"; x.lineWidth = 2;
  for (let i = 0; i < W; i += 54) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, H); x.stroke(); }
  for (let i = 0; i < H; i += 54) { x.beginPath(); x.moveTo(0, i); x.lineTo(W, i); x.stroke(); }
  drawIris(x, W / 2, 430, 250, irisOpen(d.sum));
  const font = getComputedStyle(document.documentElement).getPropertyValue("--font-grotesk").trim() || "'Space Grotesk'";
  const fam = `${font}, Inter, system-ui, sans-serif`;
  x.textAlign = "left";
  if (d.period) { x.font = `500 34px ${fam}`; x.fillStyle = "#d8dadc"; x.fillText(d.period, 80, 110, W - 160); }
  x.fillStyle = "#a3a8ae"; x.font = `500 40px ${fam}`; x.fillText("My shutter has been open for", 80, 820);
  x.fillStyle = "#f3f3f1"; x.font = `600 150px ${fam}`; x.fillText(bigText(d.sum), 72, 975, W - 150);
  x.fillStyle = "rgba(255,255,255,.08)"; x.fillRect(80, 1030, W - 160, 2);
  const stats: [string, string][] = [[d.n.toLocaleString(), "frames"], [d.n ? lab(d.sum / d.n) : "–", "average"], [d.speeds.length ? d.speeds[d.speeds.length - 1].label : "–", "longest"]];
  stats.forEach(([v, l], i) => {
    const sx = 80 + i * 310;
    x.fillStyle = "#f3f3f1"; x.font = `600 64px ${fam}`; x.fillText(v, sx, 1120);
    x.fillStyle = "#a3a8ae"; x.font = `400 34px ${fam}`; x.fillText(l, sx, 1168);
  });
  x.fillStyle = "#ff4a36"; x.beginPath(); x.arc(92, 1262, 12, 0, 7); x.fill();
  x.fillStyle = "#d8dadc"; x.font = `500 32px ${fam}`; x.fillText("Shutter time tracker", 118, 1273);
}

export async function buildPdf(batches: Batch[]): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const d = reportData(batches), doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = 595, M = 48;
  doc.setFillColor(14, 15, 17); doc.rect(0, 0, W, 150, "F");
  doc.setFillColor(255, 74, 54); doc.circle(M + 6, 50, 6, "F");
  doc.setTextColor(243, 243, 241); doc.setFont("helvetica", "bold"); doc.setFontSize(13); doc.text("Shutter time report", M + 20, 54);
  doc.setFont("helvetica", "normal"); doc.setFontSize(10); doc.setTextColor(160, 166, 172);
  doc.text(new Date().toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" }) + (d.period ? "  ·  Photos from " + d.period : ""), M, 78);
  doc.setTextColor(243, 243, 241); doc.setFont("helvetica", "bold"); doc.setFontSize(34); doc.text(fmt(d.sum), M, 118);
  doc.setFont("helvetica", "normal"); doc.setFontSize(11); doc.setTextColor(160, 166, 172);
  doc.text(`${d.n.toLocaleString()} frames  ·  average ${d.n ? lab(d.sum / d.n) : "-"}  ·  ${d.speeds.length} shutter speeds`, M, 138);
  let y = 184;
  const table = (title: string, rows: { label: string; n: number; s: number }[]) => {
    if (!rows.length) return;
    if (y > 720) { doc.addPage(); y = 60; }
    doc.setTextColor(20, 20, 22); doc.setFont("helvetica", "bold"); doc.setFontSize(13); doc.text(title, M, y); y += 18;
    doc.setFontSize(9); doc.setTextColor(110, 115, 120);
    doc.text("Item", M, y); doc.text("Frames", 330, y, { align: "right" }); doc.text("Open time", 430, y, { align: "right" }); doc.text("Share", W - M, y, { align: "right" });
    y += 6; doc.setDrawColor(220); doc.line(M, y, W - M, y); y += 14;
    const mx = Math.max(...rows.map((r) => r.s));
    doc.setFont("helvetica", "normal"); doc.setFontSize(10);
    for (const r of rows) {
      if (y > 790) { doc.addPage(); y = 60; }
      doc.setTextColor(20, 20, 22); doc.text(String(doc.splitTextToSize(r.label, 170)[0]), M, y);
      const top = r.s === mx;
      doc.setFillColor(top ? 255 : 200, top ? 74 : 204, top ? 54 : 210); doc.rect(M + 178, y - 7, Math.max(1, mx ? (r.s / mx) * 80 : 1), 8, "F");
      doc.text(r.n.toLocaleString(), 330, y, { align: "right" }); doc.text(fmt(r.s), 430, y, { align: "right" });
      doc.setTextColor(110, 115, 120); doc.text(d.sum ? ((r.s / d.sum) * 100).toFixed(1) + "%" : "0%", W - M, y, { align: "right" });
      y += 16;
    }
    y += 18;
  };
  table("By shutter speed", d.speeds); table("By camera", d.cams); table("By month", d.mons);
  doc.setFontSize(8); doc.setTextColor(140); doc.text("Exposure times as recorded by the camera. Made with Shutter time tracker.", M, 820);
  return doc.output("blob");
}

export function downloadBlob(name: string, blob: Blob) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
