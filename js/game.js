// The referee: runs the physics on the host phone and decides what counts. No page code in here, so it can be tested on its own.
import { SHAPES, MATS, SHAPE_IDS, MAT_IDS, CASTLES, LEVELS, CUSTOM, build, level, levelInfo, cleanPlan, today } from './castles.js?v=1';
export const MAX = 5, BOARD = 13, RING = 7.7, G = 20, TABLE = -1.5;
export const MODES = {
  topple: { name: 'Topple', text: 'Knock heads to the floor. Castles come back. Most points when time runs out wins, and the last 30 seconds count double.' },
  last: { name: 'Last head up', text: 'Three lives each. The last head still up wins.' },
  turns: { name: 'Take turns', text: 'One shot each, in order. Two lives. Good for a small table and big thinkers.' },
  siege: { name: 'Siege', text: 'All of you against the grumps. Share the stones and clear 12 levels, or try today’s tower.' },
};
export const STONES = {
  marble: { name: 'Marble', text: 'Unlimited. Aim at the bottom.', r: .5, d: 3.4, ready: 900 },
  scatter: { name: 'Scatter', text: 'Six small marbles at once.', r: .32, d: 3.4, n: 6 },
  cracker: { name: 'Cracker', text: 'Bursts where it lands and throws blocks.', r: .5, d: 1.6 },
  top: { name: 'Spinning top', text: 'Lands, then drives itself into a castle.', r: .72, d: 3.2 },
  ghee: { name: 'Ghee pot', text: 'Makes blocks slippery for 7 seconds.', r: .62, d: 1.2 },
  magnet: { name: 'Magnet', text: 'Drags blocks in, then flips and flings them out.', r: .55, d: 2.4 },
};
export const POWERS = Object.keys(STONES).slice(1), KINDS = ['b', 'h', 's', 'g'], STONE_IDS = Object.keys(STONES);
const STEP = 1 / 60, FLOOR = 1, CB = i => 2 << i, SB = i => 64 << i, DB = i => 2048 << i, ALLC = 62, ALLS = 1984, ALLD = 63488, grp = (m, f) => ((m << 16) | f) >>> 0;
export const slotAngle = (slot, n) => slot / Math.max(2, n) * Math.PI * 2;
export function local(slot, n, [x, y, z]) { // castle space to board space
  const a = slotAngle(slot, n), cx = Math.sin(a), cz = Math.cos(a), d = RING - z; return [cx * d + cz * x, y, cz * d - cx * x];
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), num = (v, a, b) => clamp(Number.isFinite(+v) ? +v : 0, a, b);
export function solve(o, t, elev) { // speed that lands a stone thrown at this angle on the target
  const dx = t[0] - o[0], dz = t[2] - o[2], d = Math.hypot(dx, dz) || 1, h = t[1] - o[1], c = Math.cos(elev), k = d * Math.tan(elev) - h; if (k <= 0) return null;
  const v = Math.sqrt(G * d * d / (2 * c * c * k)); return [dx / d * c * v, Math.sin(elev) * v, dz / d * c * v];
}
const BOTS = ['Chintu', 'Motu', 'Bablu', 'Pinky'], SKILL = { easy: [3.2, 4200], normal: [1.7, 3300], hard: [.8, 2500] };

export function createGame(R, emit) {
  const S = { code: '', phase: 'lobby', mode: 'topple', mins: 3, guide: 'full', skill: 'normal', players: [], left: 0, turn: null, level: 0, shots: 0, pool: {}, grumps: 0, stars: 0, winner: null, crown: null, rush: false, seed: today() };
  let world, q, bodies = new Map(), byCol = new Map(), floors = new Set(), nextId = 1, tickNo = 0, acc = 0, endAt = 0, now = 0, add = [], del = [], hits = [], later = [], priv = {}, dirty = true, lastState = 0, lastSnap = 0, turnAt = 0, turnShot = 0, kites = [], kiteAt = 0, slowUntil = 0, over = false, relayed = false, domes = new Map(), gone = 0;
  const P = id => S.players.find(p => p.id === id), ev = (e, o = {}) => emit({ t: 'ev', e, ...o }), live = () => S.players.filter(p => p.on), after = (ms, f) => later.push([now + ms, f]);
  const slots = () => S.players.length;

  function fresh() {
    world?.free(); q?.free(); world = new R.World({ x: 0, y: -G, z: 0 }); world.timestep = STEP; q = new R.EventQueue(true);
    bodies = new Map(); byCol = new Map(); floors = new Set(); add = []; del = []; hits = []; later = []; kites = []; domes = new Map(); acc = 0;
    const f = world.createRigidBody(R.RigidBodyDesc.fixed()), fl = grp(FLOOR, 65535);
    floors.add(world.createCollider(R.ColliderDesc.cylinder(.75, BOARD).setTranslation(0, -.75, 0).setFriction(.9).setCollisionGroups(fl), f).handle);
    floors.add(world.createCollider(R.ColliderDesc.cuboid(60, 1, 60).setTranslation(0, TABLE - 1, 0).setFriction(.9).setCollisionGroups(fl), f).handle);
  }
  function put(e, body, cols) { e.id = nextId++; if (nextId > 60000) nextId = 1; e.b = body; e.cols = cols.map(c => c.handle); for (const h of e.cols) byCol.set(h, e); e.v = 0; e.sent = null; bodies.set(e.id, e); add.push(desc(e)); return e; }
  function desc(e) { const p = e.b.translation(), r = e.b.rotation(); return [e.id, KINDS.indexOf(e.k), e.shape ?? 0, e.mat ?? 0, e.slot ?? -1, ...[p.x, p.y, p.z, r.x, r.y, r.z, r.w].map(v => +v.toFixed(4)), e.n || 0]; }
  function drop(e) { if (!bodies.delete(e.id)) return; for (const h of e.cols) byCol.delete(h); world.removeRigidBody(e.b); del.push(e.id); }
  const quat = a => ({ x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) });

  function block(part, pos, yaw, slot, member) {
    const sh = SHAPES[part.s], m = MATS[part.m], b = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(...pos).setRotation(quat(yaw)).setAngularDamping(.25).setLinearDamping(.02));
    const cd = sh.box ? R.ColliderDesc.cuboid(...sh.box) : sh.cyl ? R.ColliderDesc.cylinder(sh.cyl[1], sh.cyl[0]) : R.ColliderDesc.cone(sh.cone[1], sh.cone[0]);
    const c = world.createCollider(cd.setDensity(m.d).setFriction(m.f).setRestitution(.05).setCollisionGroups(grp(member, FLOOR | ALLC | (slot < 0 ? ALLS : ALLS & ~SB(slot)))).setActiveEvents(R.ActiveEvents.COLLISION_EVENTS), b);
    return put({ k: 'b', shape: SHAPE_IDS.indexOf(part.s), mat: MAT_IDS.indexOf(part.m), slot, home: { p: pos, r: quat(yaw) }, c }, b, [c]);
  }
  function headBody(pos, yaw, slot, member, k) {
    const b = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(...pos).setRotation(quat(yaw)).setAngularDamping(.8)), g = grp(member, FLOOR | ALLC | (slot < 0 ? ALLS : ALLS & ~SB(slot)));
    const base = world.createCollider(R.ColliderDesc.cylinder(.45, .62).setTranslation(0, .45, 0).setDensity(1.7).setFriction(.95).setCollisionGroups(g).setActiveEvents(R.ActiveEvents.COLLISION_EVENTS), b);
    const top = world.createCollider(R.ColliderDesc.ball(.74).setTranslation(0, 1.5, 0).setDensity(.45).setFriction(.7).setCollisionGroups(g), b);
    return put({ k, slot, home: { p: pos, r: quat(yaw) } }, b, [base, top]);
  }
  function raise(p) { // build this player's castle
    const n = slots(), a = slotAngle(p.slot, n), { parts, head } = build(p.castle, priv[p.id].plan), m = CB(p.slot);
    for (const e of [...bodies.values()]) if ((e.k === 'b' || e.k === 'h') && e.slot === p.slot) drop(e);
    for (const s of parts) block(s, local(p.slot, n, s.p), a + Math.PI + s.r, p.slot, m);
    const h = headBody(local(p.slot, n, head), a + Math.PI, p.slot, m, 'h'); h.pid = p.id; const v = priv[p.id]; v.head = h; v.by = null; v.safe = now + 1500; p.up = true; dirty = true;
  }
  function siege() {
    S.seed = today(); const { parts, grumps } = level(S.level, S.seed), L = levelInfo(S.level, S.seed); for (const s of parts) block(s, s.p, s.r, -1, ALLC); for (const g of grumps) headBody(g, 0, -1, ALLC, 'g');
    S.shots = S.maxShots = L.shots; S.pool = { ...L.pool }; S.grumps = S.allGrumps = grumps.length; S.stars = 0;
  }
  function start() {
    if (S.phase !== 'lobby' && S.phase !== 'end') return; S.players = S.players.filter(p => p.on || p.bot); if (S.mode === 'siege') S.players = S.players.filter(p => !p.bot);
    fresh(); over = false; gone = 0; S.winner = S.turn = S.crown = null; S.rush = false; S.players.forEach((p, i) => { p.slot = i; p.score = 0; p.run = 0; p.lives = S.mode === 'last' ? 3 : S.mode === 'turns' ? 2 : 0; p.out = false; p.up = false; p.dome = false; priv[p.id] = { ...priv[p.id], last: 0, by: null, bot: 0, domeAt: 0, rew: 1 }; });
    if (S.mode === 'siege') siege(); else S.players.forEach(raise);
    emit({ t: 'clear' }); flush(); S.phase = 'count'; endAt = now + (S.quick ? 3600 : 7000); kiteAt = now + 16000; push();
  }
  function play() {
    S.phase = 'play'; endAt = now + (S.mode === 'topple' ? S.mins * 60000 : S.mode === 'siege' ? 9e8 : 8 * 60000);
    S.players.forEach(p => { priv[p.id].bot = now + 1500 + Math.random() * 2500; }); if (S.mode === 'turns') turn(S.players[Math.random() * S.players.length | 0].id); ev('go'); push();
  }
  function turn(id) { S.turn = id; turnAt = now + 20000; turnShot = 0; S.turnLeft = 20000; const p = P(id); if (p?.bot) priv[id].bot = now + 1600; dirty = true; }
  function nextTurn() { const L = S.players, i = L.findIndex(p => p.id === S.turn); for (let k = 1; k <= L.length; k++) { const p = L[(i + k) % L.length]; if (p.on && !p.out && p.up) return turn(p.id); } }
  function finish(winner, slow = true) {
    if (over) return; over = true; if (slow) slowUntil = now + 1500; S.winner = winner; ev('final', { to: winner }); after(slow ? 2600 : 900, () => { S.phase = 'end'; S.turn = null; push(); });
  }
  function best() { const t = Math.max(...S.players.map(p => p.score)), w = S.players.filter(p => p.score === t); return w.length === 1 ? w[0].id : null; }

  function fire(pid, m) {
    const p = P(pid), v = priv[pid]; if (!p || S.phase !== 'play' || over || p.out) return; let kind = STONES[m.k] ? m.k : 'marble';
    if (S.mode === 'turns' && (S.turn !== pid || turnShot)) return;
    if (S.mode === 'siege') { if (S.shots <= 0) return; if (kind !== 'marble') { if (!(S.pool[kind] > 0)) kind = 'marble'; else S.pool[kind]--; } S.shots--; dirty = true; }
    if (now - v.last < 500) return; v.last = now; turnShot = now;
    const o = [0, 1, 2].map(i => num(m.o?.[i], -70, 70)), u = [0, 1, 2].map(i => num(m.v?.[i], -45, 45)), s = STONES[kind], n = s.n || 1, all = [...bodies.values()].filter(e => e.k === 's'); if (all.length > 26) drop(all[0]);
    for (let i = 0; i < n; i++) {
      const j = n > 1 ? i / n * 6.283 : 0, w = n > 1 ? .5 : 0, side = [Math.cos(j) * w, Math.sin(j) * w, Math.cos(j + 2) * w];
      const b = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(o[0] + side[0], o[1] + side[1], o[2] + side[2]).setLinvel(u[0] + side[0] * 1.5, u[1] + side[1] * 1.5, u[2] + side[2] * 1.5).setAngvel({ x: 0, y: kind === 'top' ? 22 : 2, z: 0 }).setCcdEnabled(true).setAngularDamping(kind === 'top' ? .1 : .5));
      const c = world.createCollider(R.ColliderDesc.ball(s.r).setDensity(s.d).setFriction(kind === 'top' ? .15 : .7).setRestitution(kind === 'marble' ? .22 : .05).setCollisionGroups(grp(SB(p.slot), FLOOR | (ALLC & ~CB(p.slot)) | ALLS | (ALLD & ~DB(p.slot)))).setActiveEvents(R.ActiveEvents.COLLISION_EVENTS), b);
      const e = put({ k: 's', shape: STONE_IDS.indexOf(kind), slot: p.slot, pid, kind, born: now, hit: 0, n: i ? 0 : m.n | 0 }, b, [c]);
      if (S.mode === 'siege') c.setCollisionGroups(grp(SB(p.slot), 65535 & ~ALLD));
    }
    ev('fire', { from: pid, k: kind, at: o.map(x => +x.toFixed(1)) }); return true;
  }
  const mark = (e, pid) => { if (e.slot >= 0) { const p = S.players[e.slot]; if (p && p.id !== pid) { priv[p.id].by = pid; priv[p.id].byT = now; } } };
  function boom(at, pid, r = 4.4, k = 15, name = 'boom') {
    ev(name, { at: at.map(v => +v.toFixed(2)) }); const me = P(pid);
    for (const e of [...bodies.values()]) { if (e.k === 's' || me && e.slot === me.slot) continue; const p = e.b.translation(), y = e.k === 'h' || e.k === 'g' ? .9 : 0, d = [p.x - at[0], p.y + y - at[1], p.z - at[2]], l = Math.hypot(...d); if (l > r) continue;
      if (e.mat === 2 && e.k === 'b' && l < r * .7) { shatter(e); continue; } const f = k * (1 - l / r * .8), m = e.b.mass() ** .75; e.b.applyImpulse({ x: d[0] / (l || 1) * f * m, y: (Math.max(0, d[1] / (l || 1)) + .35) * f * m * .7, z: d[2] / (l || 1) * f * m }, true); mark(e, pid); }
  }
  function shatter(e) { if (!bodies.has(e.id)) return; const p = e.b.translation(); ev('glass', { at: [p.x, p.y, p.z].map(v => +v.toFixed(2)), s: e.shape }); drop(e); }
  function ghee(at, pid) {
    const ids = []; for (const e of bodies.values()) { if (e.k === 's' || e.slot === P(pid)?.slot) continue; const p = e.b.translation(); if (Math.hypot(p.x - at[0], p.y - at[1], p.z - at[2]) > 3.8) continue; ids.push(e.id); mark(e, pid);
      for (const h of e.cols) { const c = world.getCollider(h); c.setFriction(.015); c.setFrictionCombineRule(R.CoefficientCombineRule.Min); } e.b.applyImpulse({ x: (p.x - at[0]) * e.b.mass() * .9, y: 0, z: (p.z - at[2]) * e.b.mass() * .9 }, true); }
    ev('ghee', { at: at.map(v => +v.toFixed(2)), ids }); after(7000, () => { for (const id of ids) { const e = bodies.get(id); if (e) for (const h of e.cols) { const c = world.getCollider(h); c.setFriction(e.k === 'b' ? MATS[MAT_IDS[e.mat]].f : .95); c.setFrictionCombineRule(R.CoefficientCombineRule.Average); } } ev('dry', { ids }); });
  }
  function impact(a, b, floor) {
    for (const [s, o] of [[a, b], [b, a]]) {
      if (s?.k === 's') {
        const p = s.b.translation(), at = [p.x, p.y, p.z]; if (o && o.k !== 's') { mark(o, s.pid); if (o.k === 'b' && o.mat === 2 && s.v > 6) shatter(o); if (o.k === 'h' || o.k === 'g') ev('bonk', { id: o.id, from: s.pid, v: +s.v.toFixed(1) }); }
        if (!s.hit) { s.hit = now; if (s.kind === 'cracker') { boom(at, s.pid); drop(s); } if (s.kind === 'ghee') { ghee(at, s.pid); drop(s); } if (s.kind === 'magnet') { s.b.setBodyType(R.RigidBodyType.Fixed, true); ev('magnet', { id: s.id, at: at.map(v => +v.toFixed(2)) }); } }
      } else if (s?.k === 'b' && s.mat === 2 && s.v > 6.5 && bodies.has(s.id)) shatter(s);
    }
    const e = a && a.v > (b?.v || 0) ? a : b || a, v = Math.max(a?.v || 0, b?.v || 0); if (e && v > 1.6 && hits.length < 7 && bodies.has(e.id)) { const p = e.b.translation(), g = a?.k === 's' || b?.k === 's'; hits.push([+p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1), +Math.min(30, v).toFixed(1), g ? 1 : 0]); }
  }
  function pullIn(e, p) { // everything loose nearby is dragged to the magnet
    const me = P(e.pid); for (const o of bodies.values()) { if (o.k === 's' || me && o.slot === me.slot || o.from) continue; const c = o.b.translation(), y = o.k === 'b' ? 0 : .9, d = [p.x - c.x, p.y - c.y - y, p.z - c.z], l = Math.hypot(...d); if (l > 5.4 || l < .9) continue; const f = o.b.mass() * (1.5 - l * .16); o.b.applyImpulse({ x: d[0] / l * f, y: (Math.max(0, d[1] / l) * .5 + .2) * f, z: d[2] / l * f }, true); mark(o, e.pid); }
  }
  function onFloor(e) { let t = false; for (const h of e.cols) for (const f of floors) { const c = world.getCollider(h), g = world.getCollider(f); if (c && g) world.contactPair(c, g, m => { if (m.numContacts() > 0) t = true; }); } return t || e.b.translation().y < -1; }
  function toppled(p) {
    const v = priv[p.id], by = v.by && now - v.byT < 12000 ? P(v.by) : null; p.up = false; v.head.down = true; dirty = true; let pts = 0;
    if (by) { pts = S.mode === 'topple' ? (S.crown === p.id ? 2 : 1) * (S.rush ? 2 : 1) : 1; by.score += pts; by.run++; } p.run = 0;
    if (S.mode === 'topple') { const had = S.crown, c = P(had); if (had === p.id) S.crown = null; if (by && by.run > 1 && by.run > (S.crown ? c.run : 1)) S.crown = by.id; if (S.crown && S.crown !== had) ev('crown', { to: S.crown }); }
    if (p.lives) { p.lives--; if (!p.lives) p.out = true; }
    ev('topple', { to: p.id, from: by?.id || null, id: v.head.id, out: p.out, pts });
    if (S.mode === 'last' || S.mode === 'turns') { const L = S.players.filter(x => !x.out && x.on); if (L.length < 2) return finish(L[0]?.id || null); }
    if (!p.out) after(S.mode === 'turns' ? 3000 : 4200, () => { if (S.phase === 'play' && !over && P(p.id)) { ev('rise', { to: p.id }); raise(p); } });
  }
  function dome(pid) { const p = P(pid), v = priv[pid]; if (!p?.up || S.phase !== 'play' || S.mode === 'siege' || now < v.domeAt || p.dome) return; v.domeAt = now + 15000; p.dome = true; dirty = true;
    const at = local(p.slot, slots(), [0, 3, 0]), b = world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(...at)), c = world.createCollider(R.ColliderDesc.capsule(2, 4).setRestitution(.9).setCollisionGroups(grp(DB(p.slot), ALLS & ~SB(p.slot))), b); domes.set(c.handle, p.id); ev('dome', { to: pid });
    after(3600, () => { domes.delete(c.handle); if (world.getRigidBody(b.handle)) world.removeRigidBody(b); const x = P(pid); if (x) x.dome = false; dirty = true; }); }
  function rewind(pid) { const p = P(pid), v = priv[pid]; if (!p?.up || S.phase !== 'play' || !(v.rew > 0) || S.mode === 'siege') return; v.rew--; ev('rewind', { to: pid }); v.safe = now + 1200;
    for (const e of bodies.values()) if (e.slot === p.slot && e.home) { const t = e.b.translation(), r = e.b.rotation(); e.from = { p: [t.x, t.y, t.z], r: { x: r.x, y: r.y, z: r.z, w: r.w }, t: now }; e.b.setBodyType(R.RigidBodyType.KinematicPositionBased, true); } }
  function gift(pid) { const L = S.mode === 'turns' ? POWERS : [...POWERS, 'rewind'], k = L[Math.random() * L.length | 0]; if (k === 'rewind') priv[pid].rew++; if (S.mode === 'siege') { if (k === 'rewind') S.shots++; else S.pool[k] = (S.pool[k] || 0) + 1; dirty = true; } ev('gift', { to: pid, k }); }

  function bots() {
    for (const p of S.players) { if (!p.bot || p.out || !p.up && S.mode !== 'topple') continue; const v = priv[p.id]; if (now < v.bot || S.mode === 'turns' && (S.turn !== p.id || turnShot)) continue; const [err, gap] = SKILL[S.skill] || SKILL.normal; v.bot = now + gap * (.75 + Math.random() * .6);
      const T = S.players.filter(x => x !== p && x.up && !x.out); if (!T.length) continue; const t = T[Math.random() * T.length | 0], h = priv[t.id].head.b.translation(), a = slotAngle(p.slot, slots()) + .35, o = [Math.sin(a) * 21, 10, Math.cos(a) * 21];
      const g = () => (Math.random() + Math.random() - 1) * err, vel = solve(o, [h.x + g(), Math.max(.6, h.y * (.35 + Math.random() * .7)) + g() * .5, h.z + g()], .15 + Math.random() * .5); if (vel) fire(p.id, { k: Math.random() < .22 ? POWERS[Math.random() * POWERS.length | 0] : 'marble', o, v: vel });
      if (Math.random() < .12) dome(p.id); }
  }
  function kite() {
    const d = Math.random() < .5 ? 1 : -1; kites.push({ id: nextId++, t0: now, d, z: (Math.random() - .5) * 9, a: Math.random() * 6.28, c: Math.random() * 5 | 0 }); const k = kites[kites.length - 1]; ev('kite', { id: k.id, a: +k.a.toFixed(3), z: +k.z.toFixed(2), c: k.c });
  }
  function step() {
    tickNo++; now += STEP * 1000;
    for (const e of bodies.values()) { if (e.b.isSleeping()) { e.v = 0; continue; } const v = e.b.linvel(); e.v = Math.hypot(v.x, v.y, v.z);
      if (e.from) { const k = Math.min(1, (now - e.from.t) / 850), s = k * k * (3 - 2 * k), f = e.from, h = e.home, l = i => f.p[i] + (h.p[i] - f.p[i]) * s; e.b.setNextKinematicTranslation({ x: l(0), y: l(1) + Math.sin(k * Math.PI) * .6 * Math.min(1, Math.hypot(f.p[0] - h.p[0], f.p[2] - h.p[2])), z: l(2) }); e.b.setNextKinematicRotation(slerp(f.r, h.r, s)); if (k >= 1 && now - f.t > 950) { e.from = null; e.b.setBodyType(R.RigidBodyType.Dynamic, true); e.b.setLinvel({ x: 0, y: 0, z: 0 }, true); e.b.setAngvel({ x: 0, y: 0, z: 0 }, true); } }
      if (e.k === 's') {
        const p = e.b.translation(); if (e.kind === 'top' && e.hit && now - e.hit < 4200) spin(e, p); if (e.kind === 'magnet' && e.hit) { if (now - e.hit > 1700) { drop(e); boom([p.x, p.y - .4, p.z], e.pid, 4.2, 7, 'flip'); continue; } pullIn(e, p); } if (p.y < -9 || now - e.born > (e.kind === 'top' ? 7500 : 6500) || e.hit && now - e.hit > 2600 && e.v < .6) { drop(e); continue; }
        for (const k of kites) if (!k.hit) { const [x, y, z] = kitePos(k, now); if (Math.hypot(p.x - x, p.y - y, p.z - z) < 1.9) { k.hit = true; ev('pop', { id: k.id, at: [x, y, z].map(v => +v.toFixed(1)), from: e.pid }); gift(e.pid); } }
      } }
    world.step(q);
    const pairs = []; q.drainCollisionEvents((a, b, on) => { if (on) pairs.push([a, b]); });
    for (const [a, b] of pairs) { const A = byCol.get(a), B = byCol.get(b), d = domes.get(a) || domes.get(b); if (d) { const s = A || B; if (s) { const p = s.b.translation(); s.hit ||= now; ev('ting', { to: d, at: [p.x, p.y, p.z].map(v => +v.toFixed(1)) }); if (s.kind === 'cracker' || s.kind === 'ghee') drop(s); } continue; } if (A && !bodies.has(A.id) || B && !bodies.has(B.id)) continue; if (A || B) impact(A, B, floors.has(a) || floors.has(b)); }
    if (S.phase === 'play' && tickNo % 4 === 0) {
      if (S.mode === 'siege') { for (const e of [...bodies.values()]) if (e.k === 'g' && !e.down && onFloor(e)) { e.down = true; S.grumps--; dirty = true; ev('topple', { to: null, id: e.id }); after(1600, () => drop(e)); if (!S.grumps) { const left = S.shots; S.stars = left >= S.maxShots / 2 ? 3 : left >= S.maxShots / 4 ? 2 : 1; finish('party'); } } }
      else if (!over) for (const p of S.players) if (p.up) { const v = priv[p.id]; if (now > v.safe && !v.head.from && onFloor(v.head)) toppled(p); }
    }
    for (let i = later.length - 1; i >= 0; i--) if (later[i][0] <= now) { const f = later[i][1]; later.splice(i, 1); f(); }
  }
  function spin(e, p) { // the top looks for the nearest castle that is not its owner's
    let t = null, bd = 1e9; for (const o of bodies.values()) if (o.k === 'b' && o.slot !== e.slot && !o.down) { const c = o.b.translation(), d = Math.hypot(c.x - p.x, c.z - p.z); if (c.y < 1.4 && d < bd) { bd = d; t = c; } } if (!t || p.y > 2.5) return;
    const dx = t.x - p.x, dz = t.z - p.z, l = Math.hypot(dx, dz) || 1, m = e.b.mass(), w = now / 160; e.b.applyImpulse({ x: (dx / l + Math.cos(w) * .5) * m * .62, y: 0, z: (dz / l + Math.sin(w) * .5) * m * .62 }, true); const v = e.b.linvel(), s = Math.hypot(v.x, v.z); if (s > 9) e.b.setLinvel({ x: v.x * 9 / s, y: v.y, z: v.z * 9 / s }, true);
  }
  function settle() { // siege: out of stones and everything has stopped
    if (over || S.phase !== 'play') return; if (S.shots > 0 || now - turnShot < 3500) return; if ([...bodies.values()].some(e => e.k === 's' || !e.down && e.v > .4) && now - turnShot < 9000) return; if (S.grumps) finish('grumps', false);
  }
  const I = new Int16Array(8 * 400), U8 = new Uint8Array(I.buffer);
  function flush() {
    if (del.length || add.length) { const gone = new Set(del); emit({ t: 'set', del, add: add.filter(a => !gone.has(a[0])) }); del = []; add = []; }
    if (hits.length) { emit({ t: 'hits', h: hits }); hits = []; }
    let n = 0; for (const e of bodies.values()) { if (n >= 400) break; const p = e.b.translation(), s = e.sent; if (s && Math.abs(p.x - s[0]) + Math.abs(p.y - s[1]) + Math.abs(p.z - s[2]) < .004) { if (e.b.isSleeping()) { if (s[3]) continue; s[3] = 1; } else { const r = e.b.rotation(); if (Math.abs(r.x - s[4]) + Math.abs(r.y - s[5]) + Math.abs(r.z - s[6]) < .004) continue; } }
      const r = e.b.rotation(), i = n++ * 8; I[i] = e.id; I[i + 1] = clamp(p.x * 400, -32767, 32767); I[i + 2] = clamp(p.y * 400, -32767, 32767); I[i + 3] = clamp(p.z * 400, -32767, 32767); I[i + 4] = r.x * 32767; I[i + 5] = r.y * 32767; I[i + 6] = r.z * 32767; I[i + 7] = r.w * 32767; e.sent = [p.x, p.y, p.z, e.b.isSleeping() ? 1 : 0, r.x, r.y, r.z]; }
    if (n) { let s = ''; const b = U8.subarray(0, n * 16); for (let i = 0; i < b.length; i += 4096) s += String.fromCharCode(...b.subarray(i, i + 4096)); emit({ t: 'snap', at: Math.round(now), b: btoa(s) }); }
  }
  function push() { dirty = false; lastState = now; S.left = Math.max(0, Math.round(endAt - now)); if (S.turn) S.turnLeft = Math.max(0, Math.round(turnAt - now)); emit({ t: 'state', S }); }
  function tick(dt) { // dt in ms of real time
    dt = Math.min(dt, 250); if (now < slowUntil) dt *= .35; if (!world || S.phase === 'lobby') { now += dt; if (dirty || now - lastState > 2000) push(); return; }
    acc += dt; let n = 0; while (acc >= STEP * 1000 && n++ < 5) { acc -= STEP * 1000; step(); } if (acc > 80) acc = 0;
    if (S.phase === 'count' && now >= endAt) play();
    if (S.phase === 'play' && !over) {
      bots(); if (now > kiteAt) { kiteAt = now + 11000 + Math.random() * 6000; kite(); } kites = kites.filter(k => now - k.t0 < 12000 && !k.hit);
      if (S.mode === 'siege') settle();
      if (S.mode === 'turns') { const p = P(S.turn); if (!p || !p.on || p.out || now > turnAt && !turnShot || turnShot && now - turnShot > 2600 && (now - turnShot > 8000 || ![...bodies.values()].some(e => e.k === 's' || e.v > .5)) && S.players.every(x => x.up || x.out)) nextTurn(); }
      if (S.mode !== 'siege') { const L = S.players.filter(p => p.on && !p.out); if (L.length < 2 && now - gone > 9000) { if (gone) finish(L[0]?.id || null, false); else gone = now; } else if (L.length > 1) gone = 0; }
      if (S.mode === 'topple' && !S.rush && endAt - now < 30000 && S.mins >= 1) { S.rush = dirty = true; ev('rush'); } if (now >= endAt) finish(best(), false);
    }
    if (now - lastSnap >= (relayed ? 130 : 64)) { lastSnap = now; flush(); } if (dirty || now - lastState > 1500) push();
  }
  function join(id, name, col, o = {}) {
    let p = P(id); if (p) { p.on = true; p.name = name; p.col = col; push(); sync(id); return; } if (S.players.length >= MAX) return 'That party is full. Five players is the most.';
    if (S.phase !== 'lobby' && S.phase !== 'end') return 'A match is on. Try again when it ends.'; while (S.players.some(x => x.col === col)) col = (col + 1) % 5;
    S.players.push({ id, name, col, castle: num(o.castle, 0, cleanPlan(o.plan) ? CUSTOM : CASTLES.length - 1) | 0, hat: num(o.hat, 0, 9) | 0, bot: !!o.bot, on: true, slot: S.players.length, score: 0, lives: 0, up: false, out: false, dome: false }); priv[id] = { plan: cleanPlan(o.plan) }; push();
  }
  function sync(to) { emit({ t: 'clear', to }); const L = [...bodies.values()].map(desc); for (let i = 0; !i || i < L.length; i += 100) emit({ t: 'set', to, del: [], add: L.slice(i, i + 100) }); } // state first, or a phone that has just loaded throws the castles away
  function leave(id) { const p = P(id); if (!p) return; if (S.phase === 'lobby' || S.phase === 'end') S.players = S.players.filter(x => x !== p); else p.on = false; push(); }
  function handle(id, m) {
    const p = P(id); if (!p || !m) return;
    if (m.t === 'fire') fire(id, m); else if (m.t === 'dome') dome(id); else if (m.t === 'rewind') rewind(id); else if (m.t === 'say') ev('say', { from: id, i: num(m.i, 0, 3) | 0 });
    else if (m.t === 'look' && S.phase === 'lobby' || m.t === 'look' && S.phase === 'end') { if (m.plan) priv[id].plan = cleanPlan(m.plan) || priv[id].plan; if (m.castle != null) p.castle = num(m.castle, 0, priv[id].plan ? CUSTOM : CASTLES.length - 1) | 0; if (m.hat != null) p.hat = num(m.hat, 0, 9) | 0; if (m.col != null) { const c = num(m.col, 0, 4) | 0; if (!S.players.some(x => x !== p && x.col === c)) p.col = c; } push(); }
    else if (m.t === 'eye' && Array.isArray(m.p)) emit({ t: 'eye', id, p: m.p.slice(0, 3).map(v => +num(v, -90, 90).toFixed(1)) });
  }
  fresh();
  return { S, tick, join, leave, handle, start, bodies: () => bodies, get now() { return now; }, set relayed(v) { relayed = v; },
    set(k, v) { S[k] = v; push(); }, addBot() { const used = S.players.map(p => p.name), n = BOTS.find(b => !used.includes(b)); if (n) return join('bot' + n, n, S.players.length, { bot: true, castle: Math.random() * CASTLES.length | 0, hat: 1 + Math.random() * 4 | 0 }); }, removeBot() { const b = S.players.findLast(p => p.bot); if (b) leave(b.id); },
    lobby() { S.phase = 'lobby'; S.players = S.players.filter(p => p.on); S.turn = null; over = false; push(); }, next(d = 1) { S.level = (S.level + d + LEVELS.length) % LEVELS.length; push(); },
    pose(id) { const e = bodies.get(id); return e ? [e.b.translation(), e.b.rotation()] : null; }, debug: { boom, drop, priv, world: () => world, onFloor }, stop() { S.phase = 'lobby'; world?.free(); world = null; } };
}
export function kitePos(k, now) { const t = (now - k.t0) / 12000, u = -19 + t * 38, c = Math.cos(k.a), s = Math.sin(k.a), y = 9.5 + Math.sin(t * 14) * .8; return [u * c - k.z * s, y, u * s + k.z * c]; }
function slerp(a, b, t) { let d = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w, s = 1; if (d < 0) { d = -d; s = -1; } let k0 = 1 - t, k1 = t; if (d < .9995) { const h = Math.acos(d), n = Math.sin(h); k0 = Math.sin(k0 * h) / n; k1 = Math.sin(k1 * h) / n; } k1 *= s; const q = { x: a.x * k0 + b.x * k1, y: a.y * k0 + b.y * k1, z: a.z * k0 + b.z * k1, w: a.w * k0 + b.w * k1 }, l = Math.hypot(q.x, q.y, q.z, q.w); q.x /= l; q.y /= l; q.z /= l; q.w /= l; return q; }
