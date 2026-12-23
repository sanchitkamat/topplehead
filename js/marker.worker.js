// Finds the table marker in a camera picture and sharpens its corners to a fraction of a pixel. Runs off the main thread.
importScripts('../vendor/cv.js', '../vendor/aruco.js');
const det = new AR.Detector({ dictionaryName: 'ARUCO_MIP_36h12', maxHammingDistance: 4 });
function refine(px, w, h, c) {
  const L = [], g = (x, y) => { const X = x | 0, Y = y | 0; if (X < 0 || Y < 0 || X >= w - 1 || Y >= h - 1) return -1; const a = x - X, b = y - Y, i = (Y * w + X) * 4, d = w * 4; const l = k => px[k] * .3 + px[k + 1] * .59 + px[k + 2] * .11; return (l(i) * (1 - a) + l(i + 4) * a) * (1 - b) + (l(i + d) * (1 - a) + l(i + d + 4) * a) * b; };
  for (let s = 0; s < 4; s++) {
    const A = c[s], B = c[(s + 1) % 4], dx = B.x - A.x, dy = B.y - A.y, len = Math.hypot(dx, dy), nx = dy / len, ny = -dx / len, P = [], R = Math.min(4, len * .08);
    for (let i = 2; i <= 14; i++) { const t = i / 16, x = A.x + dx * t, y = A.y + dy * t; let sum = 0, pos = 0, prev = g(x - nx * (R + .5), y - ny * (R + .5)); if (prev < 0) continue; for (let r = -R; r <= R; r += .5) { const v = g(x + nx * (r + .5), y + ny * (r + .5)); if (v < 0) { sum = 0; break; } const e = Math.abs(v - prev) ** 2; sum += e; pos += e * (r + .25); prev = v; } if (sum > 200) P.push([x + nx * pos / sum, y + ny * pos / sum]); }
    if (P.length < 5) return c; let mx = 0, my = 0; for (const p of P) { mx += p[0]; my += p[1]; } mx /= P.length; my /= P.length; let xx = 0, xy = 0, yy = 0; for (const p of P) { const a = p[0] - mx, b = p[1] - my; xx += a * a; xy += a * b; yy += b * b; } const th = .5 * Math.atan2(2 * xy, xx - yy); L.push([mx, my, Math.cos(th), Math.sin(th)]);
  }
  return c.map((_, i) => { const a = L[(i + 3) % 4], b = L[i], d = a[2] * b[3] - a[3] * b[2]; if (Math.abs(d) < .05) return c[i]; const t = ((b[0] - a[0]) * b[3] - (b[1] - a[1]) * b[2]) / d, x = a[0] + a[2] * t, y = a[1] + a[3] * t; return Math.hypot(x - c[i].x, y - c[i].y) > 6 ? c[i] : { x, y }; });
}
onmessage = e => {
  const { w, h, buf, at } = e.data, px = new Uint8ClampedArray(buf); let hit = null;
  try { const m = det.detectImage(w, h, px).find(x => x.id === 7); if (m) hit = refine(px, w, h, m.corners).map(c => [c.x / w, c.y / h]); } catch { }
  postMessage({ hit, at });
};
