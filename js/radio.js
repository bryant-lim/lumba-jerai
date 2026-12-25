// Car radio: RTM Radio Klasik, live. Plays in this tab wherever the page may load outside audio (any ordinary web host,
// GitHub Pages included). Pages on claude.ai may not, so there the game offers a link instead.
export const STATION = { n: 'Radio Klasik', page: 'https://radio.rtm.gov.my/station/radio-klasik', url: 'https://playerservices.streamtheworld.com/api/livestream-redirect/RADIO_KLASIKAAC.aac' };
const BOOST = 2.2;
export class Radio {
  constructor(snd, on) { this.snd = snd; this.cb = on; this.st = 'off'; this.vol = .7; }
  set(s) { if (s !== this.st) { this.st = s; this.cb?.(s); } }
  toggle() { this.st === 'off' || this.st === 'blocked' ? this.play() : this.stop(); }
  play() {
    this.stop(); this.set('tuning'); const a = this.a = new Audio(); a.crossOrigin = 'anonymous'; a.preload = 'none'; const no = () => { if (this.a === a) { this.stop(); this.set('blocked'); } }; a.onplaying = () => { clearTimeout(this.to); if (this.a === a) this.set('on'); }; a.onwaiting = () => { if (this.a === a && this.st === 'on') this.set('tuning'); }; a.onerror = no; this.to = setTimeout(no, 15000); a.src = STATION.url + '?t=' + Date.now(); // a fresh address each time, so it joins the live programme and not an old buffer
    if (this.snd.ok) try { const c = this.snd.c, s = c.createMediaElementSource(a), hp = c.createBiquadFilter(), lv = c.createDynamicsCompressor(); hp.type = 'highpass'; hp.frequency.value = 60; lv.threshold.value = -30; lv.knee.value = 12; lv.ratio.value = 4; lv.attack.value = .008; lv.release.value = .3; this.g = c.createGain(); this.g.gain.value = 0; s.connect(hp).connect(lv).connect(this.g).connect(this.snd.rbus); } catch { this.g = null; }
    a.play().catch(e => { if (e.name !== 'AbortError') no(); });
  }
  stop() { clearTimeout(this.to); const a = this.a; this.a = null; if (a) { a.onerror = a.onplaying = a.onwaiting = null; a.pause(); a.removeAttribute('src'); a.load(); } this.g?.disconnect(); this.g = null; this.set('off'); }
  get duck() { return this.st === 'on' ? Math.min(1, this.vol / .5) : 0; }
  update(mute) { if (!this.a) return; const v = this.vol * (mute ? .35 : 1); if (this.g) this.g.gain.setTargetAtTime(v * BOOST, this.snd.c.currentTime, .12); else this.a.volume = Math.min(1, v * this.snd.vol); } // same level and tone in every camera view; quieter only while paused
}
