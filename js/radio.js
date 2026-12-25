// Car radio: RTM Radio Klasik, live. Plays in this tab wherever the page may load outside audio (any ordinary web host,
// GitHub Pages included). Pages on claude.ai may not, so there the game offers a link instead.
export const STATION = { n: 'Radio Klasik', page: 'https://radio.rtm.gov.my/station/radio-klasik', url: 'https://playerservices.streamtheworld.com/api/livestream-redirect/RADIO_KLASIKAAC.aac' };
export class Radio {
  constructor(snd, on) { this.snd = snd; this.cb = on; this.st = 'off'; this.vol = .7; }
  set(s) { if (s !== this.st) { this.st = s; this.cb?.(s); } }
  toggle() { this.st === 'off' || this.st === 'blocked' ? this.play() : this.stop(); }
  play() {
    this.stop(); this.set('tuning'); const a = this.a = new Audio(); a.crossOrigin = 'anonymous'; a.preload = 'none'; const no = () => { if (this.a === a) { this.stop(); this.set('blocked'); } }; a.onplaying = () => { clearTimeout(this.to); if (this.a === a) this.set('on'); }; a.onwaiting = () => { if (this.a === a && this.st === 'on') this.set('tuning'); }; a.onerror = no; this.to = setTimeout(no, 15000); a.src = STATION.url + '?t=' + Date.now(); // a fresh address each time, so it joins the live programme and not an old buffer
    if (this.snd.ok) try { const c = this.snd.c, s = c.createMediaElementSource(a); this.hp = c.createBiquadFilter(); this.hp.type = 'highpass'; this.hp.frequency.value = 110; this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 9000; this.g = c.createGain(); this.g.gain.value = 0; s.connect(this.hp).connect(this.lp).connect(this.g).connect(this.snd.out); } catch { this.g = null; }
    a.play().catch(e => { if (e.name !== 'AbortError') no(); });
  }
  stop() { clearTimeout(this.to); const a = this.a; this.a = null; if (a) { a.onerror = a.onplaying = a.onwaiting = null; a.pause(); a.removeAttribute('src'); a.load(); } this.g?.disconnect(); this.g = null; this.set('off'); }
  update(inside, dist, mute) { if (!this.a) return; const v = (inside ? this.vol : this.vol * .16 / (1 + Math.max(0, dist - 5) * .12)) * (mute ? .35 : 1); if (this.g) { const n = this.snd.c.currentTime; this.g.gain.setTargetAtTime(v, n, .12); this.lp.frequency.setTargetAtTime(inside ? 9000 : 650, n, .12); } else this.a.volume = Math.min(1, v * this.snd.vol); } // through closed windows only the low end gets out
}
