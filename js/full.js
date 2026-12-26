// Playing without the browser's bars. Where the browser allows it, one tap fills the screen. iPhones do not, so there the button explains the Home Screen icon instead.
import { tr } from './i18n.js';
const el = document.documentElement, app = navigator.standalone === true || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches, ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);
const ask = el.requestFullscreen || el.webkitRequestFullscreen, can = !!ask && !!(document.fullscreenEnabled || document.webkitFullscreenEnabled), now = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
export const fullMode = app ? '' : can ? 'tap' : ios && window.top === window ? 'icon' : '';
const label = () => now() ? 'Exit full screen' : 'Full screen';
export const fullButton = a => fullMode ? `<button data-full ${a || ''}>${label()}</button>` : '';
export function fullTap(ui) {
  if (fullMode === 'tap') { try { const p = now() ? (document.exitFullscreen || document.webkitExitFullscreen).call(document) : ask.call(el, { navigationUI: 'hide' }); p?.catch?.(() => {}); } catch { /* the browser refused: stay as we are */ } return; }
  const back = ui.app.paused; ui.modal(`<h2>Play full screen</h2><p>iPhone hides the browser bars only for games opened from the Home Screen.</p><ol class="steps"><li>Tap the Share button <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3M8 7l4-4 4 4M7 10H5v11h14V10h-2"/></svg> in your browser.</li><li>Choose Add to Home Screen. You may need to scroll down to find it.</li><li>Open Lumba Jerai from its new icon.</li></ol><p class="note">Opened this link inside WhatsApp or Facebook? Open it in Safari first.</p><p class="note">Your nickname and best times may start fresh there.</p><div class="btns" style="grid-template-columns:1fr"><button data-m="x" class="pri">Got it</button></div>`, () => { ui.close(); if (back) { ui.app.paused = false; ui.app.pause(); } });
}
if (fullMode) for (const e of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(e, () => { for (const b of document.querySelectorAll('[data-full]')) { b.textContent = label(); tr(b); } });
