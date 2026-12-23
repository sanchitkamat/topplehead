// Party networking. One phone hosts and runs the referee; the others connect straight to it (WebRTC), with a public relay as a backup.
const q = new URLSearchParams(location.search), PRE = 'topplehead-v1-';
const opts = () => { const p = q.get('peer'); if (!p) return { debug: 0 }; const [host, port] = p.split(':'); return { host, port: +port, path: '/', secure: false, debug: 0, config: { iceServers: [] } }; };
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ', newCode = () => Array.from({ length: 4 }, () => ABC[Math.random() * ABC.length | 0]).join('');
const okFace = d => typeof d === 'string' && d.length < 40000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(d);
// Backup road: a tiny MQTT client over WebSocket, used when phones cannot link directly.
const BROKERS = q.get('mq') ? [q.get('mq')] : ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
function relay(url, topic, onOpen, onMsg) {
  const E = new TextEncoder(), D = new TextDecoder(); let ws, buf = new Uint8Array(0), dead = false, ok = false, ka;
  const str = s => { const b = E.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
  const pkt = (type, body) => { let n = body.length; const l = []; do { let b = n % 128; n = n / 128 | 0; if (n) b |= 128; l.push(b); } while (n); const o = new Uint8Array(1 + l.length + body.length); o[0] = type; o.set(l, 1); o.set(body, 1 + l.length); return o; };
  const put = b => { if (ws?.readyState === 1) ws.send(b); };
  const me = { get open() { return ok && ws.readyState === 1; }, pub(to, m) { const t = str(to), p = E.encode(JSON.stringify(m)), b = new Uint8Array(t.length + p.length); b.set(t); b.set(p, t.length); put(pkt(0x30, b)); }, close() { dead = true; clearInterval(ka); try { ws.close(); } catch { } } };
  function go() {
    if (dead) return; ok = false; buf = new Uint8Array(0); try { ws = new WebSocket(url, 'mqtt'); } catch { return; } ws.binaryType = 'arraybuffer';
    ws.onopen = () => put(pkt(0x10, [...str('MQTT'), 4, 2, 0, 60, ...str('top' + Math.random().toString(36).slice(2, 14))]));
    ws.onclose = () => { ok = false; clearInterval(ka); if (!dead) setTimeout(go, 2500); }; ws.onerror = () => { };
    ws.onmessage = e => {
      const n = new Uint8Array(e.data), j = new Uint8Array(buf.length + n.length); j.set(buf); j.set(n, buf.length); buf = j;
      for (; ;) {
        let i = 1, len = 0, k = 1, b; if (buf.length < 2) return; do { if (i >= buf.length) return; b = buf[i++]; len += (b & 127) * k; k *= 128; } while (b & 128); if (buf.length < i + len) return;
        const type = buf[0] >> 4, body = buf.slice(i, i + len); buf = buf.slice(i + len);
        if (type === 2) { put(pkt(0x82, [0, 1, ...str(topic), 0])); clearInterval(ka); ka = setInterval(() => put(new Uint8Array([0xc0, 0])), 25000); }
        else if (type === 9) { ok = true; onOpen(me); }
        else if (type === 3) { const t = body[0] << 8 | body[1]; let m; try { m = JSON.parse(D.decode(body.subarray(2 + t))); } catch { continue; } if (m && typeof m === 'object') onMsg(m, me); }
      }
    };
  }
  go(); return me;
}

// me: {id, name, col, look:{castle,hat}, face} hooks: {message(m), status(text|null), fatal(text)} make(emit) returns the referee
export function hostParty(me, hooks, make) {
  return new Promise((ok, no) => {
    const code = newCode(), base = PRE + code, conns = new Map(), faces = {}; let ref, done = false, peer; if (me.face) faces[me.id] = me.face;
    const all = m => { if (m.to && m.t !== 'ev') { const c = conns.get(m.to); if (c?.open) c.send(m); return; } hooks.message(m.t === 'state' ? structuredClone(m) : m); for (const [id, c] of conns) if (c.open && !(m.t === 'eye' && m.id === id)) c.send(m); };
    const giveUp = setTimeout(() => { if (done) return; done = true; peer?.destroy(); lines.forEach(l => l.close()); no(Error('Could not reach the party server. Check your internet and try again.')); }, 20000);
    const checkRelay = () => { if (ref) ref.relayed = [...conns.values()].some(c => c.relay && c.open); };
    const face = (id, d) => { faces[id] = d; hooks.message({ t: 'face', id, d }); for (const [i, c] of conns) if (i !== id && !c.relay && c.open) c.send({ t: 'face', id, d }); }; // photos only travel on direct, encrypted links, never through the relay
    function ready() {
      if (done) return; done = true; clearTimeout(giveUp); ref = make(all); ref.S.code = code; ref.join(me.id, me.name, me.col, me.look);
      let woke = Date.now(); const beat = setInterval(() => { const n = Date.now(); if (n - woke > 5000) conns.forEach(c => c.seen = n); woke = n; for (const [id, c] of conns) if (Date.now() - c.seen > 9000) { conns.delete(id); c.close(); ref.leave(id); } checkRelay(); }, 2000);
      ok({ code, ref, send: m => m.t === 'face' ? okFace(m.d) && face(me.id, m.d) : ref.handle(me.id, m), close() { clearInterval(beat); ref.stop(); for (const c of conns.values()) if (c.open) c.send({ t: 'bye' }); setTimeout(() => { peer?.destroy(); lines.forEach(l => l.close()); }, 300); } });
    }
    function data(c, m) {
      c.seen = Date.now(); if (!m || typeof m !== 'object' || !ref) return;
      if (m.t === 'join') {
        const id = c.pid = String(m.id).slice(0, 20), old = conns.get(id); conns.set(id, c); if (old && old !== c) old.close();
        const err = ref.join(id, String(m.name || 'Player').slice(0, 12), Math.min(4, Math.max(0, m.col | 0)), { castle: m.look?.castle, hat: m.look?.hat, plan: m.look?.plan }); if (err) { conns.delete(id); c.send({ t: 'no', why: err }); return; } checkRelay(); if (!c.relay) for (const f in faces) if (f !== id) c.send({ t: 'face', id: f, d: faces[f] });
      } else if (conns.get(c.pid) !== c) return;
      else if (m.t === 'face') { if (!c.relay && okFace(m.d)) face(c.pid, m.d); }
      else if (m.t === 'quit') { conns.delete(c.pid); ref.leave(c.pid); } else if (m.t === 'hi') c.send({ t: 'yo', at: m.at }); else ref.handle(c.pid, m);
    }
    const guests = new Map(), lines = BROKERS.map((u, n) => relay(u, base + '/h', () => setTimeout(ready, 2500), (m, line) => {
      const cid = String(m.cid || '').slice(0, 24); if (!cid || !m.d) return; const key = n + cid; let c = guests.get(key);
      if (!c) { if (guests.size > 40) return; c = { relay: true, get open() { return line.open; }, seen: 0, send: d => line.pub(base + '/c/' + cid, d), close() { } }; guests.set(key, c); }
      if (m.d.t === 'knock') { if (ref) c.send({ t: 'here' }); return; } data(c, m.d);
    }));
    if (q.has('nopeer') || !window.Peer) return;
    peer = new Peer(base, opts()); peer.on('open', ready);
    peer.on('connection', c => { c.seen = Date.now(); c.on('data', m => data(c, m)); c.on('close', () => { if (c.pid && conns.get(c.pid) === c) { conns.delete(c.pid); ref.leave(c.pid); } }); });
    peer.on('disconnected', () => { if (!peer.destroyed) setTimeout(() => { try { peer.reconnect(); } catch { } }, 1500); });
    peer.on('error', () => { });
  });
}
export function joinParty(code, me, hooks) {
  return new Promise((ok, no) => {
    const base = PRE + code, cid = Math.random().toString(36).slice(2, 14); let peer, link = null, lines = [], joined = false, over = false, seen = Date.now(), tries = 0, timers = [], missing = false;
    const clean = () => { timers.forEach(clearTimeout); timers = []; try { peer?.destroy(); } catch { } peer = null; lines.forEach(l => l.close()); lines = []; link = null; };
    const fail = why => { if (over) return; over = true; clearInterval(beat); clean(); joined ? hooks.fatal(why) : no(Error(why)); };
    const again = () => { if (over) return; if (tries > (joined ? 8 : 1)) return fail(joined ? 'Lost the party. Ask the host to check their phone, then join again.' : missing ? 'No party with the code ' + code + '. Check it with the host.' : 'Could not connect to that party. Check the host still has it open, then try again.'); if (joined) hooks.status('Reconnecting…'); clean(); timers.push(setTimeout(dial, 600)); };
    function use(l) { if (over || link && !(link.relay && !l.relay)) return l.drop?.(); const up = !!link; link = l; if (up) setTimeout(() => { lines.forEach(x => x.close()); lines = []; }, 800); // moved from the backup to a direct link
      seen = Date.now(); l.send({ t: 'join', id: me.id, name: me.name, col: me.col, look: me.look }); if (me.face && !l.relay) l.send({ t: 'face', d: me.face }); }
    function got(l, m) {
      if (link !== l || !m) return; seen = Date.now(); if (m.t === 'yo') { const ms = performance.now() - m.at; api.ms = api.ms ? api.ms * .6 + ms * .4 : ms; api.relay = !!l.relay; return; } if (m.t === 'no') return fail(m.why); if (m.t === 'bye') return fail('The host closed the party.');
      if (m.t === 'state') { if (tries) { tries = 0; hooks.status(null); } if (!joined) { joined = true; ok(api); } } hooks.message(m);
    }
    function backup() {
      if (lines.length || link || over) return;
      lines = BROKERS.map(u => { let l; return relay(u, base + '/c/' + cid, line => { l ||= { relay: true, send: d => line.pub(base + '/h', { cid, d }) }; if (link !== l) l.send({ t: 'knock' }); }, m => { if (m.t === 'here') { if (link !== l) use(l); } else got(l, m); }); });
    }
    function dial() {
      tries++; seen = Date.now(); timers.push(setTimeout(backup, 2500)); direct();
    }
    function direct() {
      if (q.has('nopeer') || !window.Peer) return; try { peer?.destroy(); } catch { }
      const p = peer = new Peer(opts());
      p.on('open', () => { if (p !== peer) return; const c = p.connect(base, { reliable: true, serialization: 'json' }), l = { send: m => { if (c.open) c.send(m); }, drop: () => c.close() }; c.on('open', () => use(l)); c.on('data', m => got(l, m)); c.on('close', () => { if (link === l) again(); }); });
      p.on('error', e => { if (p !== peer) return; if (e.type === 'peer-unavailable') missing = true; if (!link) backup(); });
    }
    let beats = 0;
    const beat = setInterval(() => { link?.send({ t: 'hi', at: performance.now() }); if (link?.relay && ++beats % 8 === 0) direct(); if (Date.now() - seen > (link ? 7000 : 10000)) again(); }, 2000);
    const api = { code, ms: 0, relay: false, send: m => link?.send(m), close() { over = true; clearInterval(beat); link?.send({ t: 'quit' }); setTimeout(clean, 300); } };
    dial();
  });
}
export function solo(me, hooks, make) { const ref = make(m => { if (!m.to || m.t === 'ev') hooks.message(m.t === 'state' ? structuredClone(m) : m); }); ref.S.code = 'SOLO'; ref.S.solo = true; ref.join(me.id, me.name, me.col, me.look); return { code: 'SOLO', ref, ms: 0, send: m => { if (m.t !== 'face') ref.handle(me.id, m); }, close() { ref.stop(); } }; }
