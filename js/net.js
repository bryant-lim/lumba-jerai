// Rooms: friends race over direct browser-to-browser connections (WebRTC). The player who creates the room is the hub:
// everyone connects to them, they own the settings, the start signal and the results, and they pass car positions on.
// PeerJS's public server only introduces the browsers to each other. No game data goes through it.
// Everything that arrives here was sent by someone else's browser, so all of it is checked before use.
const VER = 1, PRE = `lumba-jerai-${VER}-`, ABC = '23456789ABCDEFGHJKMNPQRSTUVWXYZ', DEAD = 12000, KEEP = 45000; // ms without a sign of life before a link counts as lost, and how long a lost player's place is kept
export const MAX = 6, CODE_LEN = 6;
export const cleanCode = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LEN);
export const cleanNick = s => String(s ?? '').replace(/[^\p{L}\p{N} _.\-]/gu, '').slice(0, 16).trim();
const rand = n => Array.from(crypto.getRandomValues(new Uint32Array(n)), v => ABC[v % ABC.length]).join('');
const num = (v, a, b, d = a) => { v = Number(v); return Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d; };
const profile = m => ({ nick: cleanNick(m?.nick) || 'Player', color: /^#[0-9a-f]{6}$/i.test(m?.color) ? m.color : '#d8dadb', metal: num(m?.metal, 0, 1, .4), finish: m?.finish === 'matte' ? 'matte' : 'gloss' });
const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? new URLSearchParams(location.search).get('peer') : null; // test server, only on a developer's own machine
const OPT = local ? { host: 'localhost', port: +local, path: '/', secure: false, config: { iceServers: [] } } : {};
let lib; const load = () => lib ||= new Promise((ok, no) => { if (window.Peer) return ok(); const s = document.createElement('script'); s.src = new URL('./lib/peerjs.min.js', import.meta.url); s.onload = ok; s.onerror = () => { lib = null; no(new Error('lib')); }; document.head.append(s); });
const why = e => ({ 'peer-unavailable': 'No open room has this code. Check the code, or ask the host if the room is still open.', 'browser-incompatible': 'This browser cannot connect to other players. Try Chrome, Safari or Firefox.' })[e?.type] || (window.claude?.use || window !== top ? 'This page is not allowed to connect to other players. Play at lumba-jerai.aidaya.my instead.' : 'Could not reach the service that connects players. Check your internet and try again.');
const NO_PATH = 'Your two networks would not connect directly. Try the same Wi-Fi, switch between Wi-Fi and mobile data, or turn off any VPN.';

const ASLEEP = 'The host is not answering. Ask them to go back to the game, then try again.', WAIT = 'No room is answering to this code. Check it, or if your friend is still sending it, ask them to go back to the game. Trying again…', CLOSED = 'The host closed the room.';

export class Room {
  // on(event, data): 'room' something changed, 'pos' (id, numbers), 'wait' (text) trying to reach the host, 'back' reached again, 'end' (reason) the room is over for us
  constructor(me, set, on) { this.meP = profile(me); this.on = on; this.set = set; this.phase = 'lobby'; this.race = { n: 0, at: 0, grid: [] }; this.res = []; this.players = []; this.links = new Map(); this.keys = new Map(); this.off = 0; this.sm = []; this.dateOff = 0; this.next = 1; }
  now() { return performance.now() + this.off; } // the host's clock, in ms
  get me() { return this.players.find(p => p.id === this.id); }
  async open(id) {
    await load(); return new Promise((ok, no) => {
      const p = this.peer = new window.Peer(id, { debug: 0, ...OPT }), t = setTimeout(() => no({ type: 'network' }), 15000);
      p.on('open', () => { clearTimeout(t); ok(p); }); p.on('error', e => { clearTimeout(t); no(e); this.fail?.(e); });
      if (this.host) { const re = () => { if (!this.over && p === this.peer && p.disconnected && !p.destroyed && !document.hidden) try { p.reconnect(); } catch { } }; p.on('disconnected', () => setTimeout(re, 1500)); document.addEventListener('visibilitychange', re); clearInterval(this.wake); this.wake = setInterval(re, 6000); } // only stops new players from joining; running connections stay up
    });
  }
  // ---- host ----
  async create() {
    this.host = true; this.id = 0; for (let i = 0; ; i++) { this.code = rand(CODE_LEN); try { await this.open(PRE + this.code); break; } catch (e) { this.peer?.destroy(); if (e?.type !== 'unavailable-id' || i > 3) throw new Error(why(e)); } }
    if (this.over) { this.peer.destroy(); return this; } this.players = [{ id: 0, ...this.meP, st: 'lobby', ping: 0 }]; this.peer.on('connection', c => this.accept(c)); this.beat = setInterval(() => { const t = performance.now(), slept = t - (this.was ?? t) > 6000; this.was = t; /* our own page was asleep: give everyone a fresh start */ for (const l of [...this.links.values()]) if (slept) l.seen = t; else if (t - l.seen > DEAD) this.drop(l); for (const p of [...this.players]) if (p.away && t > p.away) this.gone(p); }, 2000); return this;
  }
  accept(c) {
    const l = { c, seen: performance.now(), id: null }; const bye = setTimeout(() => { if (l.id == null) c.close(); }, 20000);
    c.on('data', m => {
      if (!m || typeof m !== 'object') return; l.seen = performance.now(); const p = this.players.find(q => q.id === l.id);
      if (m.k === 'ping') { this.tell(l, { k: 'pong', t: num(m.t, 0, 1e13), T: performance.now() }); if (p) p.ping = num(m.r, 0, 9999, 0); return; }
      if (m.k === 'hello' && l.id == null) { clearTimeout(bye); const old = typeof m.key === 'string' && m.key ? this.players.find(q => this.keys.get(q.id) === m.key) : null; if (m.v === VER && old) { const was = this.links.get(old.id); if (was) { was.gone = true; try { was.c.close(); } catch { } } l.id = old.id; this.links.set(l.id, l); old.away = 0; Object.assign(old, profile(m)); this.fast(l, a => { const s = pos(a); if (s) { this.on('pos', { id: l.id, s }); this.relay(l.id, s); } }); this.tell(l, { k: 'you', id: l.id, key: m.key }); this.push(); return; } const no = m.v !== VER ? 'old' : this.players.length >= MAX ? 'full' : null; if (no) { this.tell(l, { k: 'no', no }); setTimeout(() => c.close(), 800); return; }
        l.id = this.next++; this.links.set(l.id, l); this.fast(l, a => { const s = pos(a); if (s) { this.on('pos', { id: l.id, s }); this.relay(l.id, s); } }); this.players.push({ id: l.id, ...profile(m), st: 'lobby', ping: 0 }); if (this.phase === 'race' && this.set.mode === 'free') this.race.grid.push(l.id); const key = rand(20); this.keys.set(l.id, key); this.tell(l, { k: 'you', id: l.id, key }); this.push(); return; }
      if (!p) return; if (m.k === 'me') { Object.assign(p, profile(m)); this.push(); } else if (m.k === 'fin' && m.n === this.race.n) this.done(p.id, num(m.t, 1, 36000, 36000), m.c); else if (m.k === 'in' && m.n === this.race.n) { p.st = 'race'; this.push(); } else if (m.k === 'out') this.gaveUp(p.id); else if (m.k === 'bye') this.drop(l, true);
    });
    c.on('close', () => this.drop(l)); c.on('error', () => this.drop(l));
  }
  drop(l, left) { // left on purpose, or lost: then their place is kept for a while
    if (l.gone) return; l.gone = true; try { l.c.close(); } catch { } if (l.id == null || this.links.get(l.id) !== l) return; this.links.delete(l.id); const p = this.players.find(q => q.id === l.id); if (!p) return; if (left) this.gone(p); else { p.away = performance.now() + KEEP; this.push(); }
  }
  gone(p) { if (this.phase === 'race') this.gaveUp(p.id, true); this.keys.delete(p.id); this.players = this.players.filter(q => q !== p); this.push(); }
  kick(id) { const l = this.links.get(id), p = this.players.find(q => q.id === id); if (!l) { if (p && id) this.gone(p); return; } this.tell(l, { k: 'no', no: 'kick' }); setTimeout(() => this.drop(l, true), 300); }
  done(id, t, c) { const p = this.players.find(q => q.id === id); if (this.phase !== 'race' || !p || !this.race.grid.includes(id) || this.res.some(r => r.id === id)) return; p.st = 'done'; this.res.push({ id, nick: p.nick, t, c: ['fsd', 'drift'].includes(c) ? c : 'std' }); this.push(); }
  gaveUp(id, quiet) { const p = this.players.find(q => q.id === id); if (!p) return; if (this.phase === 'race' && this.set.mode !== 'free' && this.race.grid.includes(id) && !this.res.some(r => r.id === id)) this.res.push({ id, nick: p.nick, t: null, c: 'std' }); p.st = 'lobby'; if (!quiet) this.push(); }
  go() { this.res = []; this.phase = 'race'; this.race = { n: this.race.n + 1, at: Math.round(this.now() + (this.set.mode === 'free' ? 0 : 5200)), grid: this.players.map(p => p.id).sort((a, b) => (hash(a, this.race.n) - hash(b, this.race.n))) }; for (const p of this.players) p.st = 'race'; this.push(); }
  lobby() { this.phase = 'lobby'; for (const p of this.players) p.st = 'lobby'; this.push(); }
  push() { if (!this.host || this.over) return; const m = { k: 'room', players: this.players, set: this.set, phase: this.phase, race: this.race, res: this.res, date: Date.now() }; for (const l of this.links.values()) this.tell(l, m); this.on('room'); }
  relay(from, s) { const m = JSON.stringify([from, ...s]); for (const l of this.links.values()) if (l.id !== from) this.fling(l, m); }
  // ---- guest ----
  async join(code) { this.code = code; try { await this.dial(performance.now() + KEEP, true); } catch (e) { this.leave(); throw e; } return this; }
  // Try until `until`. Sending a code over WhatsApp puts the host's page to sleep for a while, so silence is not the end.
  async dial(until, first) {
    let last; for (let i = 0; !this.over; i++) {
      try { if (!this.peer || this.peer.destroyed || this.peer.disconnected) { this.peer?.destroy(); await this.open(`lumba-jerai-g-${rand(16)}`); } await this.link(); return; }
      catch (e) { last = e; if (e?.final || e?.type === 'browser-incompatible' || first && !this.reached && !e?.quiet && e?.type !== 'peer-unavailable') break; }
      if (performance.now() > until) break; this.on('wait', first ? WAIT : 'Connection lost. Reconnecting…'); await new Promise(r => setTimeout(r, 2500));
    }
    if (!this.over) throw new Error(last?.final || (last?.quiet ? ASLEEP : last?.path ? NO_PATH : why(last)));
  }
  link() { // one attempt to reach the host
    return new Promise((ok, no) => {
      const c = this.peer.connect(PRE + this.code, { reliable: true, serialization: 'json' }), l = this.hub = { c, seen: performance.now() }; let up = false, dead = false;
      const stop = e => { if (dead) return; dead = true; clearTimeout(t); clearInterval(this.beat); this.fail = null; try { c.close(); } catch { } if (!up) no(e); else if (e?.final) this.end(e.final); else if (!this.over) this.again(); };
      const t = setTimeout(() => stop(c.peerConnection?.remoteDescription ? { path: true } : { quiet: true }), 15000); // no answer at all: the host's page is asleep. An answer but no link: the networks refuse it
      this.fail = e => { if (!up) stop(e); }; c.on('error', () => stop({ path: true })); c.on('close', () => stop({ path: true }));
      c.on('open', () => {
        this.reached = true; this.sm = []; this.tell(l, { k: 'hello', v: VER, key: this.key, ...this.meP }); this.fast(l, a => { const id = a.shift(), s = pos(a); if (s && Number.isInteger(id) && id !== this.id) this.on('pos', { id, s }); }); let i = 0; const ping = () => this.tell(l, { k: 'ping', t: performance.now(), r: Math.round(this.rtt || 0) }), q = setInterval(() => { ping(); if (++i > 6 || dead) clearInterval(q); }, 150);
        let was = performance.now(); clearInterval(this.beat); this.beat = setInterval(() => { const n = performance.now(); if (n - was > 6000) l.seen = n; was = n; ping(); if (n - l.seen > DEAD) stop({}); }, 1500);
      });
      c.on('data', m => {
        if (!m || typeof m !== 'object' || dead) return; l.seen = performance.now();
        if (m.k === 'pong') { const t1 = performance.now(), r = t1 - num(m.t, 0, 1e13); if (r < 0 || r > 5000) return; this.sm.push([r, num(m.T, 0, 1e13) + r / 2 - t1]); if (this.sm.length > 12) this.sm.shift(); const b = this.sm.reduce((a, q) => q[0] < a[0] ? q : a); this.off = b[1]; this.rtt = b[0]; } // the quickest reply gives the truest clock
        else if (m.k === 'no') stop({ final: { full: 'This room is full.', old: 'You and the host have different versions of the game. Reload the page on both sides.', kick: 'The host removed you from the room.' }[m.no] || CLOSED });
        else if (m.k === 'bye') stop({ final: CLOSED }); else if (m.k === 'you') { this.id = num(m.id, 1, 1e6); this.key = String(m.key || '').slice(0, 40); }
        else if (m.k === 'room' && this.id != null) {
          this.players = (Array.isArray(m.players) ? m.players : []).slice(0, MAX).map(p => ({ id: num(p?.id, 0, 1e6), ...profile(p), st: ['race', 'done'].includes(p?.st) ? p.st : 'lobby', ping: num(p?.ping, 0, 9999, 0), away: !!p?.away })); this.set = m.set && typeof m.set === 'object' ? m.set : {}; this.phase = m.phase === 'race' ? 'race' : 'lobby';
          this.race = { n: num(m.race?.n, 0, 1e6), at: num(m.race?.at, 0, 1e13), grid: (Array.isArray(m.race?.grid) ? m.race.grid : []).slice(0, 64).map(Number) }; this.res = (Array.isArray(m.res) ? m.res : []).slice(0, 64).map(r => ({ id: num(r?.id, 0, 1e6), nick: cleanNick(r?.nick) || 'Player', t: r?.t == null ? null : num(r.t, 0, 36000), c: ['fsd', 'drift'].includes(r?.c) ? r.c : 'std' })); this.dateOff = num(m.date, 0, 9e15, Date.now()) - Date.now();
          if (!up) { up = true; clearTimeout(t); if (this.owed) { this.tell(l, this.owed); } ok(); } this.on('room');
        }
      });
    });
  }
  async again() { this.lost = true; this.on('wait', 'Connection lost. Reconnecting…'); try { await this.dial(performance.now() + KEEP); this.lost = false; this.on('back'); this.on('room'); } catch { this.end('The connection to the host was lost.'); } }
  // ---- both ----
  // positions go through a second channel that never waits for lost packets: only the newest one matters
  fast(l, got) { try { const ch = l.f = l.c.peerConnection.createDataChannel('pos', { negotiated: true, id: 100, ordered: false, maxRetransmits: 0 }); ch.onmessage = e => { if (typeof e.data !== 'string' || e.data.length > 400) return; l.seen = performance.now(); try { const a = JSON.parse(e.data); if (Array.isArray(a)) got(a); } catch { } }; } catch { l.f = null; } }
  fling(l, m) { const f = l.f; if (f?.readyState === 'open' && f.bufferedAmount < 20000) try { f.send(m); } catch { } }
  tell(l, m) { try { if (l.c.open) l.c.send(m); } catch { } }
  pos(s) { if (this.host) this.relay(0, s); else if (this.hub) this.fling(this.hub, JSON.stringify(s)); }
  // our own name or paint changed, or (host) the settings did
  update(me, set) { const p = profile(me), a = JSON.stringify(p) !== JSON.stringify(this.meP), b = this.host && JSON.stringify(set) !== JSON.stringify(this.set); if (a) { this.meP = p; if (this.host) Object.assign(this.players[0], p); else this.tell(this.hub, { k: 'me', ...p }); } if (b) this.set = set; if (this.host && (a || b)) this.push(); }
  fin(t, c) { if (this.host) this.done(0, t, c); else { this.owed = { k: 'fin', n: this.race.n, t, c }; this.tell(this.hub, this.owed); } }
  enter() { if (this.host) { this.players[0].st = 'race'; this.push(); } else this.tell(this.hub, { k: 'in', n: this.race.n }); }
  out() { if (this.host) this.lobby(); else this.tell(this.hub, { k: 'out' }); }
  // everyone still in the race or finished, best first; people on the road have no time yet
  table() { const on = this.players.filter(p => this.race.grid.includes(p.id) && !this.res.some(r => r.id === p.id)).map(p => ({ id: p.id, nick: p.nick, on: true })); return [...this.res.filter(r => r.t != null).sort((a, b) => a.t - b.t), ...on, ...this.res.filter(r => r.t == null)]; }
  end(r) { if (this.over) return; this.leave(); this.on('end', r); }
  leave() { if (this.over) return; this.over = true; clearInterval(this.beat); clearInterval(this.wake); if (this.host) for (const l of this.links.values()) this.tell(l, { k: 'bye' }); else if (this.hub) this.tell(this.hub, { k: 'bye' }); const p = this.peer; setTimeout(() => p?.destroy(), 250); }
}
const hash = (a, n) => ((a + 1) * 7919 + (n + 1) * 104729) % 97; // shuffles the grid for each race
// one car: [time, x, z, yaw, velocity x, velocity z, turn rate, steering, road position, flags]
const LIM = [[0, 1e13], [-3e4, 3e4], [-3e4, 3e4], [-1e4, 1e4], [-90, 90], [-90, 90], [-9, 9], [-1.2, 1.2], [0, 13000], [0, 255]];
const pos = a => { if (a.length !== LIM.length) return null; for (let i = 0; i < a.length; i++) { if (typeof a[i] !== 'number' || !(a[i] >= LIM[i][0] && a[i] <= LIM[i][1])) return null; } return a; };
