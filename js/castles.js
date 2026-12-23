// Blueprints. Everything is plain data so every phone and the referee agree. Local space: x right, y up, z towards the middle of the board.
export const SHAPES = { // half sizes, or [radius, half height]
  cube: { box: [.5, .5, .5] }, brick: { box: [1, .5, .5] }, beam: { box: [1.5, .25, .5] }, long: { box: [2.5, .25, .5] }, slab: { box: [1.6, .2, 1.6] },
  pillar: { cyl: [.36, 1] }, drum: { cyl: [.75, .5] }, disc: { cyl: [1.5, .25] }, cone: { cone: [.62, .55] },
};
export const MATS = { wood: { d: .75, f: .75 }, stone: { d: 2, f: .85 }, glass: { d: .9, f: .55, glass: true } };
export const SHAPE_IDS = Object.keys(SHAPES), MAT_IDS = Object.keys(MATS);
const H = s => (SHAPES[s].box || [0, (SHAPES[s].cyl || SHAPES[s].cone)[1]])[1];
function kit() { // stacks parts by their lowest point, so blueprints read like instructions
  const out = [], k = {
    out, put(s, m, x, y, z, yaw = 0, c) { out.push({ s, m, p: [x, y + H(s), z], r: yaw, c }); return y + H(s) * 2; },
    pile(list, x, y, z, yaw = 0) { for (const [s, m] of list) y = k.put(s, m, x, y, z, yaw); return y; },
    four(s, m, d, y, e = d) { let t; for (const a of [-1, 1]) for (const b of [-1, 1]) t = k.put(s, m, a * d, y, b * e); return t; },
    head(x, y, z) { k.top = [x, y, z]; }, grump(x, y, z) { (k.grumps ||= []).push([x, y, z]); },
  }; return k;
}
const T = Math.PI / 2;
export const CASTLES = [
  { id: 'haveli', name: 'Haveli', text: 'Two open floors. Lose a pillar and it leans.', make(k) { let y = k.four('pillar', 'wood', 1.15, 0); y = k.put('slab', 'stone', 0, y, 0); let t = k.four('pillar', 'wood', 1.15, y); k.put('drum', 'stone', 0, y, 0); y = k.put('slab', 'wood', 0, t, 0); k.head(0, y, 0); } },
  { id: 'stepwell', name: 'Stepwell', text: 'Low and heavy. Hard to shift, easy to reach.', make(k) { let y; for (const z of [-1, 0, 1]) for (const x of [-1, 1]) y = k.put('brick', 'stone', x, 0, z); for (const z of [-.5, .5]) y = k.put('beam', 'stone', 0, 1, z); for (const z of [-.5, .5]) y = k.put('brick', 'wood', 0, 1.5, z); y = k.put('drum', 'stone', 0, y, 0); k.head(0, y, 0); } },
  { id: 'minar', name: 'Minar', text: 'Tall and thin. Hard to hit, falls in one go.', make(k) { let y = k.put('disc', 'stone', 0, 0, 0); y = k.pile([['drum', 'stone'], ['drum', 'wood'], ['drum', 'stone'], ['drum', 'wood'], ['drum', 'wood'], ['disc', 'wood']], 0, y, 0); k.head(0, y, 0); } },
  { id: 'fort', name: 'Fort', text: 'High walls in front, a short tower behind.', make(k) { for (const x of [-1.55, 1.55]) { let y = k.pile([['cube', 'stone'], ['cube', 'wood'], ['cube', 'stone'], ['cube', 'wood']], x, 0, 1.5); k.put('cone', 'wood', x, y, 1.5); y = k.pile([['cube', 'stone'], ['cube', 'wood']], x, 0, -1.2); k.put('cone', 'wood', x, y, -1.2); } let y = 0; for (let i = 0; i < 3; i++) y = k.put('brick', i % 2 ? 'wood' : 'stone', 0, y, 1.5); k.put('beam', 'wood', 0, y, 1.5); y = k.pile([['drum', 'stone'], ['drum', 'wood'], ['drum', 'stone']], 0, 0, -.45); k.head(0, y, -.45); } },
  { id: 'bridge', name: 'Bridge', text: 'Your head sits on a plank between two towers.', make(k) { let y; for (const x of [-1.9, 1.9]) y = k.pile([['cube', 'stone'], ['cube', 'wood'], ['cube', 'stone'], ['cube', 'wood']], x, 0, 0); const b = y; y = k.put('long', 'wood', 0, b, 0); for (const x of [-1.9, 1.9]) k.put('cone', 'wood', x, y, 0); k.pile([['drum', 'wood'], ['drum', 'wood'], ['drum', 'wood']], 0, 0, 0); k.head(0, y, 0); } },
  { id: 'mirror', name: 'Mirror palace', text: 'Glass takes the first hits, then it shatters.', make(k) { let y = k.pile([['drum', 'stone'], ['drum', 'wood'], ['drum', 'stone'], ['drum', 'wood']], 0, 0, 0); const h = y; k.four('pillar', 'glass', 1.35, 0); y = k.four('pillar', 'glass', 1.35, 2); y = k.put('slab', 'wood', 0, h, 0); k.put('beam', 'glass', 0, 0, 1.9); k.put('beam', 'glass', 0, .5, 1.9); k.head(0, y, 0); } },
];

// A castle the player built: a short list of [shape, material, x, z, turned], x and z in quarter units. Heights follow from the order, so every phone gets the same castle.
export const CUSTOM = CASTLES.length, PLAN_MAX = 24, BUDGET = 30, REACH = 3; export const costOf = m => m === 1 ? 2 : 1; export const castleName = i => i === CUSTOM ? 'Own design' : CASTLES[i].name;
const half = (s, turn) => { const d = SHAPES[SHAPE_IDS[s]]; return d.box ? turn ? [d.box[2], d.box[0]] : [d.box[0], d.box[2]] : [(d.cyl || d.cone)[0], (d.cyl || d.cone)[0]]; }, isRound = s => !SHAPES[SHAPE_IDS[s]].box;
export function clampPart(p) { const [a, b] = half(p[0], p[4]), c = (v, h) => { const m = Math.floor((REACH - h) * 4 + .01); return Math.max(-m, Math.min(m, Math.round(v))); }; return [p[0], p[1], c(p[2], a), c(p[3], b), p[4] ? 1 : 0]; }
function touching(a, b) { const [aw, ad] = half(a[0], a[4]), [bw, bd] = half(b[0], b[4]), dx = Math.abs(a[2] - b[2]) / 4, dz = Math.abs(a[3] - b[3]) / 4, e = .06; if (isRound(a[0]) && isRound(b[0])) return Math.hypot(dx, dz) < aw + bw - e; if (isRound(a[0]) || isRound(b[0])) { const r = isRound(a[0]) ? aw : bw, w = isRound(a[0]) ? bw : aw, d = isRound(a[0]) ? bd : ad; return Math.hypot(Math.max(0, dx - w), Math.max(0, dz - d)) < r - e; } return dx < aw + bw - e && dz < ad + bd - e; }
export function restOn(plan, part) { let y = 0; plan.forEach((q, i) => { if (touching(q, part)) y = Math.max(y, plan.tops[i]); }); return y; } // height the part lands at
export function planParts(plan) { const out = [], tops = plan.tops = []; let head = [0, 0, 0]; plan.forEach((p, i) => { const s = SHAPE_IDS[p[0]], y = restOn(Object.assign(plan.slice(0, i), { tops }), p), t = y + H(s) * 2; tops.push(t); out.push({ s, m: MAT_IDS[p[1]], p: [p[2] / 4, y + H(s), p[3] / 4], r: p[4] ? Math.PI / 2 : 0 }); if (s !== 'cone' && t >= head[1]) head = [p[2] / 4, t, p[3] / 4]; }); return { parts: out, head }; }
export function cleanPlan(p) { if (!Array.isArray(p) || !p.length || p.length > PLAN_MAX) return null; let cost = 0; const out = []; for (const a of p) { if (!Array.isArray(a) || a.length !== 5 || !a.every(Number.isInteger) || a[0] < 0 || a[0] >= SHAPE_IDS.length || a[1] < 0 || a[1] >= MAT_IDS.length) return null; cost += costOf(a[1]); out.push(clampPart(a)); } return cost <= BUDGET ? out : null; }
export function build(i, plan) { if (i === CUSTOM && plan) return planParts(plan); const k = kit(); (CASTLES[i] || CASTLES[0]).make(k); return { parts: k.out, head: k.top }; }

// Siege levels: knock every grump to the floor. shots = stones for the party, pool = specials.
const tower = (k, x, z, list, g = true) => { const y = k.pile(list, x, 0, z); if (g) k.grump(x, y, z); return y; };
const D = 'drum', C = 'cube', W = 'wood', S = 'stone', G = 'glass';
export const LEVELS = [
  { name: 'First knock', shots: 3, pool: {}, make(k) { tower(k, 0, 0, [[D, W], [D, W], [D, W]]); } },
  { name: 'Two of a kind', shots: 4, pool: { scatter: 1 }, make(k) { tower(k, -3, 0, [[D, W], [D, W]]); tower(k, 3, 0, [[D, W], [D, S], [D, W]]); } },
  { name: 'The gate', shots: 4, pool: { cracker: 1 }, make(k) { let y; for (const x of [-1.9, 1.9]) y = k.pile([[C, S], [C, W], [C, W]], x, 0, 0); y = k.put('long', W, 0, y, 0); k.grump(0, y, 0); k.grump(0, k.put('disc', W, 0, 0, -3.5), -3.5); } },
  { name: 'Glass house', shots: 4, pool: { cracker: 1 }, make(k) { let y = k.four('pillar', G, 1.2, 0); y = k.put('slab', W, 0, y, 0); k.grump(0, y, 0); tower(k, 0, -3.8, [[D, S], ['disc', W]]); for (const x of [-1, 1]) k.pile([[C, G], [C, G]], x, 0, 2.8); } },
  { name: 'Spin class', shots: 4, pool: { top: 2 }, make(k) { for (const x of [-4, 0, 4]) tower(k, x, x ? 1 : -2, [['pillar', W], ['disc', W]]); } },
  { name: 'Long bridge', shots: 4, pool: { cracker: 1, ghee: 1 }, make(k) { let y; for (const x of [-4, 0, 4]) y = k.pile([[C, S], [C, W], [C, S]], x, 0, 0); for (const x of [-2, 2]) { const t = k.put('beam', W, x, y, 0); k.pile([[D, W], [D, W]], x, 0, 0); k.grump(x, t, 0); } for (const x of [-4, 0, 4]) k.put(C, W, x, y, 0); } },
  { name: 'Slippery stairs', shots: 6, pool: { ghee: 2 }, make(k) { for (let i = 0; i < 4; i++) tower(k, -5 + i * 3.3, 0, Array.from({ length: (i + 1) * 2 }, (_, n) => ['disc', n % 2 ? S : W])); } },
  { name: 'The old haveli', shots: 5, pool: { cracker: 1, top: 1 }, make(k) { let y = k.four('pillar', W, 1.2, 0); y = k.put('slab', S, 0, y, 0); k.grump(0, y, 0); for (const x of [-4.2, 4.2]) { const t = k.pile([[D, S], [D, W]], x, 0, 1.5); k.grump(x, t, 1.5); } k.pile([['brick', S], ['brick', W]], 0, 0, 3); } },
  { name: 'Mirror hall', shots: 4, pool: { scatter: 2, cracker: 1 }, make(k) { for (const x of [-3.4, 0, 3.4]) { for (const z of [-1.4, 1.4]) k.put('pillar', G, x, 0, z); k.grump(x, k.put('long', x ? W : S, x, 2, 0, T), 0); } for (const x of [-1.7, 1.7]) k.pile([[C, G], [C, G]], x, 0, 3); } },
  { name: 'Three towers', shots: 4, pool: { magnet: 1, ghee: 1, top: 1 }, make(k) { tower(k, -4.4, -1, [[D, S], [D, W], [D, S], [D, W]]); tower(k, 4.4, -1, [[D, S], [D, W], [D, S], [D, W]]); tower(k, 0, 1.5, [['disc', S], [D, W], [D, S], [D, W], [D, W], ['disc', W]]); } },
  { name: 'Fort grump', shots: 7, pool: { cracker: 2, top: 1 }, make(k) { for (const x of [-3, 3]) for (const z of [-3, 3]) { const y = k.pile([[C, S], [C, W], [C, S]], x, 0, z); k.put('cone', W, x, y, z); } for (const z of [-3, 3]) for (let i = 0; i < 2; i++) for (const x of [-1.05, 1.05]) k.put('brick', i ? W : S, x, i, z); for (const x of [-3, 3]) for (let i = 0; i < 2; i++) for (const z of [-1.05, 1.05]) k.put('brick', i ? S : W, x, i, z, T); for (const [x, z] of [[-1.2, -1], [1.2, -1], [0, 1.2]]) k.grump(x, k.pile([[D, S]], x, 0, z), z); } },
  { name: 'King grump', shots: 7, pool: { cracker: 2, magnet: 1, ghee: 1, top: 1 }, make(k) { let y = k.four('pillar', S, 1.2, 0); k.pile([[D, S], [D, W]], 0, 0, 0); y = k.put('slab', S, 0, y, 0); let t = k.four('pillar', W, 1.15, y); k.put(D, W, 0, y, 0); y = k.put('slab', W, 0, t, 0); y = k.put(D, S, 0, y, 0); k.grump(0, y, 0); for (const [x, z] of [[-4.6, 2], [4.6, 2], [-4.6, -2.5], [4.6, -2.5]]) k.grump(x, k.pile([[D, S], [D, W]], x, 0, z), z); } },
];

// A new tower every day, worked out from the date, so everyone gets the same one.
export const DAILY = LEVELS.length; export const today = () => { const d = new Date(); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
const SPOTS = [[[-4, -1], [0, 1], [4, -1]], [[-3, 2.5], [3, 2.5], [0, -3]], [[-4.4, 0], [0, -3], [4.4, 0], [0, 2.8]], [[-3.2, -3], [3.2, -3], [-3.2, 3], [3.2, 3]], [[0, 0], [-4.8, 1], [4.8, 1]]], FIRST = ['The crooked street', 'The windy roof', 'The sleepy bazaar', 'The tall idea', 'The grumpy corner', 'The wobbly court', 'The last bus stop'];
function daily(k, seed) { let a = seed * 2654435761 >>> 0; const r = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }, any = L => L[r() * L.length | 0], spots = any(SPOTS); let big = 0;
  for (const [x, z] of spots) { const kind = r(); if (kind < .24) { let y = k.four('pillar', any([W, W, G]), 1.15, 0); y = k.put('slab', any([W, S]), 0, y, 0); const n = k.out.slice(-5); for (const p of n) { p.p[0] += x; p.p[2] += z; } if (r() < .5) y = k.pile([[D, W]], x, y, z); k.grump(x, y, z); } else { const n = 2 + (r() * 4 | 0), L = [['disc', S]]; for (let i = 0; i < n; i++) L.push([r() < .75 ? D : 'disc', r() < .6 ? W : S]); if (r() < .4) L.push(['disc', W]); big = Math.max(big, n); k.grump(x, k.pile(L, x, 0, z), z); } }
  for (const s of [-1, 1]) if (r() < .55) k.pile([[any([C, 'brick']), any([W, G])], [C, any([W, G])]], s * 2, 0, 5.4); return { name: FIRST[seed % 7], shots: spots.length + 2, pool: { [any(['cracker', 'magnet', 'top'])]: 1, [any(['scatter', 'ghee'])]: 1 } }; }
export function levelInfo(i, seed) { return i === DAILY ? daily(kit(), seed) : LEVELS[i]; }
export function level(i, seed) { const k = kit(); i === DAILY ? daily(k, seed) : LEVELS[i].make(k); return { parts: k.out, grumps: k.grumps }; }
