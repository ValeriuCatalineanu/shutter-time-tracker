/** Blade polygons for an 8-blade aperture iris, in a -88..88 coordinate space. open: 0 (closed) to 1 (wide). */
export function irisBlades(open: number, R = 88): [number, number][][] {
  const N = 8, ra = R * (0.06 + 0.86 * open), tw = 0.55 - 0.35 * open;
  const pts: [number, number][] = [];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * 2 * Math.PI + tw;
    pts.push([ra * Math.cos(a), ra * Math.sin(a)]);
  }
  return pts.map(([x1, y1], i) => {
    const [x2, y2] = pts[(i + 1) % N];
    const dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l;
    const a = Math.atan2(y1, x1), ox = Math.cos(a), oy = Math.sin(a), F = R * 2.7;
    return [[x1, y1], [x2 + ux * F, y2 + uy * F], [x2 + ux * F + ox * F, y2 + uy * F + oy * F], [x1 + ox * F, y1 + oy * F]];
  });
}

/** Maps total open seconds to how wide the iris is drawn: about 1000 s fully open. */
export const irisOpen = (sum: number) => (sum > 0 ? Math.min(1, Math.log10(1 + sum) / 3.3) : 0);

export function drawIris(ctx: CanvasRenderingContext2D, cx: number, cy: number, R: number, open: number) {
  ctx.save();
  ctx.translate(cx, cy);
  let g = ctx.createRadialGradient(-R * 0.3, -R * 0.35, R * 0.1, 0, 0, R * 1.25);
  g.addColorStop(0, "#3a3d42"); g.addColorStop(1, "#121315");
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, R * 1.23, 0, 7); ctx.fill();
  g = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
  g.addColorStop(0, "#ff8a5c"); g.addColorStop(0.55, "#ff4a36"); g.addColorStop(1, "#5a130b");
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, R, 0, 7); ctx.fill();
  ctx.save(); ctx.beginPath(); ctx.arc(0, 0, R, 0, 7); ctx.clip();
  const s = R / 88;
  for (const p of irisBlades(open)) {
    const bg = ctx.createLinearGradient(-R, -R, R, R);
    bg.addColorStop(0, "#2b2e33"); bg.addColorStop(1, "#16181b");
    ctx.fillStyle = bg; ctx.strokeStyle = "#060708"; ctx.lineWidth = 1.4 * s;
    ctx.beginPath();
    p.forEach(([x, y], i) => (i ? ctx.lineTo(x * s, y * s) : ctx.moveTo(x * s, y * s)));
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = "#08090a"; ctx.lineWidth = 3 * s; ctx.beginPath(); ctx.arc(0, 0, R, 0, 7); ctx.stroke();
  ctx.restore();
}
