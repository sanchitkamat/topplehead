// Camera, motion sensor and table marker, turned into one thing: where this phone is above the board, and which way it looks.
// Two ways to pin the board: "free" (motion sensor only, the board stays at a fixed distance) and "marker" (a printed or on-screen marker, so you can walk around it).
import { BOARD, TABLE } from './game.js?v=1';
const video = document.getElementById('cam'), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), now = () => performance.now(), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
export const ar = { mode: 'free', size: 1, gyro: false, found: 0, locked: false, placed: false, light: [1, 1, 1], lum: .6, pos: [0, 13, 21], rot: [0, 0, 0, 1], F: 900, aimUp: .12 };
let stream, wake, W = 1, H = 1;

/* ---------- camera ---------- */
export async function openCamera(facing = 'environment') {
  const motion = facing === 'environment' && typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission ? DeviceOrientationEvent.requestPermission().catch(() => 'denied') : Promise.resolve('granted'); // must start inside the tap on iPhone
  if (!navigator.mediaDevices?.getUserMedia) throw Error('This browser has no camera access. Open the link in Safari on iPhone or Chrome on Android.');
  await Promise.race([motion, new Promise(r => setTimeout(r, 20000))]);
  if (stream?.active && stream.facing === facing) return; closeCamera(); let bad;
  for (const v of [{ facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }, { facingMode: facing }, true]) {
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: v }); bad = null; break; } catch (e) { bad = e; if (e.name === 'NotAllowedError') break; await new Promise(r => setTimeout(r, 300)); }
  }
  if (bad) throw Error(bad.name === 'NotAllowedError' ? 'The game needs your camera to put the board in your room. In Safari tap the page menu next to the address, open Website Settings, set Camera to Allow, then try again.' : `Could not start the camera (${bad.name}). Close other apps that use it and try again.`);
  stream.facing = facing; video.srcObject = stream; video.classList.toggle('mirror', facing === 'user'); await Promise.race([video.play().catch(() => { }), new Promise(r => setTimeout(r, 2500))]); keepAwake();
}
export function closeCamera() { stream?.getTracks().forEach(t => t.stop()); stream = null; video.srcObject = null; wake?.release?.().catch(() => { }); }
async function keepAwake() { try { wake = await navigator.wakeLock?.request('screen'); } catch { } }
document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible' || !stream) return; keepAwake(); if (stream.getTracks().some(t => t.readyState === 'ended')) { const f = stream.facing; stream = null; openCamera(f).catch(() => { }); } else video.play().catch(() => { }); });
export const cameraOn = () => !!stream?.active;

/* ---------- motion sensor: columns right, up, back in a world with y up ---------- */
let basis = null; const trail = [];
addEventListener('deviceorientation', e => {
  if (e.alpha == null || e.beta == null) return; ar.gyro = true;
  const k = Math.PI / 180, a = e.alpha * k, b = e.beta * k, c = e.gamma * k, cA = Math.cos(a), sA = Math.sin(a), cB = Math.cos(b), sB = Math.sin(b), cG = Math.cos(c), sG = Math.sin(c);
  const X = [cA * cG - sA * sB * sG, cG * sA + cA * sB * sG, -cB * sG], Y = [-cB * sA, cA * cB, sB], Z = [cG * sA * sB + cA * sG, sA * sG - cA * cG * sB, cB * cG];
  const t = (window.screen.orientation?.angle ?? window.orientation ?? 0) * k, co = Math.cos(t), si = Math.sin(t), up = v => [v[0], v[2], -v[1]];
  basis = [up(X.map((x, i) => co * x - si * Y[i])), up(X.map((x, i) => si * x + co * Y[i])), up(Z)]; trail.push([now(), basis]); if (trail.length > 90) trail.shift();
});
const basisAt = t => { for (let i = trail.length - 1; i >= 0; i--) if (trail[i][0] <= t) return trail[i][1]; return basis; };
const turnY = (v, a) => { const c = Math.cos(a), s = Math.sin(a); return [c * v[0] + s * v[2], v[1], -s * v[0] + c * v[2]]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
function quat([r, u, b]) { // rotation matrix columns to quaternion
  const [a, d, g] = r, [e, f, h] = u, [i, j, k] = b, t = a + f + k; let q;
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(h - j) / s, (i - g) / s, (d - e) / s, s / 4]; } else if (a > f && a > k) { const s = Math.sqrt(1 + a - f - k) * 2; q = [s / 4, (e + d) / s, (i + g) / s, (h - j) / s]; } else if (f > k) { const s = Math.sqrt(1 + f - a - k) * 2; q = [(e + d) / s, s / 4, (j + h) / s, (i - g) / s]; } else { const s = Math.sqrt(1 + k - a - f) * 2; q = [(i + g) / s, (j + h) / s, s / 4, (d - e) / s]; } return q;
}

/* ---------- free mode: a seat around the board ---------- */
let psi = 0, seat = 0, seatTo = 0, dist = 24, pitch = -.58, fake = [0, 0]; // psi turns the sensor world into board space
let DIST = 28; export const range = d => { DIST = d; };
export function place(angle) { // put the board straight ahead of the phone, with this seat behind its own castle
  const B = basis || [[1, 0, 0], [0, Math.cos(.55), -Math.sin(.55)], [0, Math.sin(.55), Math.cos(.55)]], k = ar.aimUp * H / ar.F, f = unit(B[2].map((v, i) => B[1][i] * k - v)); pitch = clamp(Math.asin(clamp(f[1], -1, 1)), -1.05, -.42); seat = seatTo = angle;
  const level = Math.hypot(f[0], f[2]) > .2 ? f : B[1]; psi = wrap(angle + Math.PI - Math.atan2(level[0], level[2])); fake = [0, 0]; ar.placed = true;
}
export function walk(d) { seatTo += d; }
export const seatNow = () => seat;
function freePose(dt) {
  const d = (seatTo - seat) * Math.min(1, dt * 7); seat += d; psi += d; const D = DIST * ar.size, c = Math.cos(pitch), p = [Math.sin(seat) * c * D, -Math.sin(pitch) * D, Math.cos(seat) * c * D];
  let B; if (basis) B = basis.map(v => turnY(v, psi)); else { const a = seat + Math.PI + fake[0], q = pitch + fake[1], f = [Math.sin(a) * Math.cos(q), Math.sin(q), Math.cos(a) * Math.cos(q)], r = unit(cross(f, [0, 1, 0])); B = [r, cross(r, f), f.map(v => -v)]; }
  return [p, B];
}
export function nudge(dx, dy) { if (!basis) { fake[0] = clamp(fake[0] + dx, -.9, .9); fake[1] = clamp(fake[1] + dy, -.5, .8); } }

/* ---------- marker mode ---------- */
let worker, busy = false, grab, gctx, lastAsk = 0, norm = null, mark = null, posM = null, posT = 0, turnM = null; // mark: marker axes in the sensor world
const UNIT = 5.4; // one marker side is this many board units, so the board is about five markers wide
export function useMarker(on) { ar.mode = on ? 'marker' : 'free'; if (on) { mark = null; posM = null; turnM = null; ar.locked = false; ar.found = 0; if (!worker) { worker = new Worker('js/marker.worker.js?v=1'); worker.onmessage = e => { busy = false; if (e.data.hit) seen(e.data.hit, e.data.at); }; worker.onerror = () => { busy = false; }; } } }
function ask(t) {
  if (busy || !worker || t - lastAsk < (ar.locked ? 55 : 40) || !video.videoWidth) return; lastAsk = t; busy = true; const k = 640 / Math.max(video.videoWidth, video.videoHeight), w = Math.round(video.videoWidth * k), h = Math.round(video.videoHeight * k);
  if (!grab || grab.width !== w || grab.height !== h) { grab = document.createElement('canvas'); grab.width = w; grab.height = h; gctx = grab.getContext('2d', { willReadFrequently: true }); } gctx.drawImage(video, 0, 0, w, h); const d = gctx.getImageData(0, 0, w, h); worker.postMessage({ w, h, buf: d.data.buffer, at: t }, [d.data.buffer]);
}
const LATE = 60; // the picture is about this much older than the sensor
export function seen(hit, at) { // hit: marker corners as fractions of the picture, clockwise from the marker's top left
  const vw = video.videoWidth || 1280, vh = video.videoHeight || 720, f = Math.max(vw, vh) / 1.25, rays = hit.map(([x, y]) => [(x - .5) * vw / f, -(y - .5) * vh / f, -1]); ar.found = now();
  const Q = [[-.5, .5], [.5, .5], [.5, -.5], [-.5, -.5]], h = homography(Q, rays.map(r => [r[0], r[1]])); if (!h) return; // plane (x right, y up on the marker) to picture at depth 1
  let a = [h[0], h[3], -h[6]], b = [h[1], h[4], -h[7]], t = [h[2], h[5], -h[8]]; const s = (Math.hypot(...a) + Math.hypot(...b)) / 2, sg = t[2] < 0 ? 1 : -1; a = a.map(v => v / s * sg); b = b.map(v => v / s * sg); t = t.map(v => v / s * sg); a = unit(a); b = unit(b.map((v, i) => v - a[i] * dot(a, b))); const n = cross(a, b);
  const B = basisAt(at - LATE), toW = v => [0, 1, 2].map(i => B[0][i] * v[0] + B[1][i] * v[1] + B[2][i] * v[2]);
  if (!B) { // no motion sensor: trust the picture alone, marker lying flat
    const up = unit(n), x = a, z = cross(x, up), P = t.map(v => -v * UNIT), g = v => [dot(x, v), dot(up, v), dot(z, v)]; posM = mix(posM, g(P), .4); posT = at; mark = { flat: [g([1, 0, 0]), g([0, 1, 0]), g([0, 0, 1])] }; ar.locked = ar.placed = true; return;
  }
  const xw = toW(a), nw = toW(n); if (!mark || mark.flat) mark = { x: xw, n: nw, c: 1 }; else { const off = dot(mark.n, nw) < .8 || dot(mark.x, xw) < .8; if (off) { mark.bad = (mark.bad || 0) + 1; if (mark.bad > 12) mark = { x: xw, n: nw, c: 1 }; return; } mark.bad = 0; mark.c = Math.min(ar.locked ? 40 : 12, mark.c + 1); const k = 1 / mark.c; mark.x = unit(mark.x.map((v, i) => v + (xw[i] - v) * k)); mark.n = unit(mark.n.map((v, i) => v + (nw[i] - v) * k)); }
  const N = mark.n[1] > .88 ? [0, 1, 0] : mark.n, X = unit(mark.x.map((v, i) => v - N[i] * dot(N, mark.x))), Y = cross(N, X), ps = -Math.atan2(-X[2], X[0]); // board x runs along the marker's top edge
  // With the direction known, the position is a small, very steady least squares problem.
  const A = [0, 0, 0, 0, 0, 0], r0 = [0, 0, 0]; for (let i = 0; i < 4; i++) { const d = unit(toW(rays[i])), P = X.map((v, j) => (v * Q[i][0] + Y[j] * Q[i][1]) * UNIT), k = dot(d, P); for (let j = 0; j < 3; j++) r0[j] += P[j] - d[j] * k; A[0] += 1 - d[0] * d[0]; A[1] -= d[0] * d[1]; A[2] -= d[0] * d[2]; A[3] += 1 - d[1] * d[1]; A[4] -= d[1] * d[2]; A[5] += 1 - d[2] * d[2]; }
  const [p, q, r, u, v, w] = A, D = p * (u * w - v * v) - q * (q * w - v * r) + r * (q * v - u * r); if (Math.abs(D) < 1e-6) return;
  const c = [(r0[0] * (u * w - v * v) - q * (r0[1] * w - v * r0[2]) + r * (r0[1] * v - u * r0[2])) / D, (p * (r0[1] * w - v * r0[2]) - r0[0] * (q * w - v * r) + r * (q * r0[2] - r0[1] * r)) / D, (p * (u * r0[2] - r0[1] * v) - q * (q * r0[2] - r0[1] * r) + r0[0] * (q * v - u * r)) / D];
  if (![...c].every(Number.isFinite)) return; turnM = turnM == null ? ps : turnM + wrap(ps - turnM) * .25; const cb = turnY(c, turnM); if (cb[1] < .5) return; const jump = posM ? Math.hypot(...cb.map((x, i) => x - posM[i])) : 0; posM = mix(posM, cb, !posM ? 1 : clamp(.18 + jump * .22, .18, .8)); posT = at; if (mark.c > 8 && !ar.locked) { ar.locked = ar.placed = true; }
}
const mix = (a, b, k) => a ? a.map((v, i) => v + (b[i] - v) * k) : b;
function homography(P, q) { const M = []; for (let i = 0; i < 4; i++) { const [x, y] = P[i], [u, v] = q[i]; M.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]); } for (let c = 0; c < 8; c++) { let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; if (Math.abs(M[p][c]) < 1e-9) return null; [M[c], M[p]] = [M[p], M[c]]; for (let r = 0; r < 8; r++) if (r !== c) { const k = M[r][c] / M[c][c]; for (let j = c; j < 9; j++) M[r][j] -= k * M[c][j]; } } const h = M.map((r, i) => r[8] / r[i]); return [...h, 1]; }
let smooth = null;
function markPose(dt) { if (!posM || !(basis && turnM != null || mark?.flat)) return null; const k = 1 - Math.exp(-dt * 16), S = ar.size; smooth = mix(smooth, posM, k); return [smooth.map((v, i) => v * S + (i === 1 ? TABLE : 0)), mark.flat || basis.map(v => turnY(v, turnM))]; }

/* ---------- once per drawn frame ---------- */
let lastLight = 0, lc;
export function size(w, h) { W = w; H = h; }
export function frame(dt, t) {
  const vw = video.videoWidth || W, vh = video.videoHeight || H; ar.F = Math.max(vw, vh) * Math.max(W / vw, H / vh) / 1.25;
  if (ar.mode === 'marker') ask(t); let p = ar.mode === 'marker' ? markPose(dt) : null; ar.seeing = now() - ar.found < 600; if (!p) p = freePose(dt); ar.pos = p[0]; ar.basis = p[1]; ar.rot = quat(p[1]);
  if (t - lastLight > 1200 && video.videoWidth) { lastLight = t; lc ||= Object.assign(document.createElement('canvas'), { width: 8, height: 8 }).getContext('2d', { willReadFrequently: true }); lc.drawImage(video, 0, 0, 8, 8); const d = lc.getImageData(0, 0, 8, 8).data, s = [0, 0, 0]; for (let i = 0; i < 256; i += 4) for (let j = 0; j < 3; j++) s[j] += d[i + j] / 64 / 255; const l = Math.max(.05, (s[0] + s[1] + s[2]) / 3); ar.lum += (l - ar.lum) * .4; ar.light = ar.light.map((v, j) => v + (clamp(1 + (s[j] / l - 1) * .55, .7, 1.35) - v) * .4); }
}
export const forward = () => ar.basis[2].map(v => -v);
export { BOARD };
