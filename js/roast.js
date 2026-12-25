// Results for anyone who let the car do the driving. Lines are [English, Bahasa Melayu]; {n} is the player, {p} the share Self Drive drove, {q} the rest.
import { lang } from './i18n.js';
const ALL = [
  ['Great time, {n}. Shame the car did all the work.', 'Masa yang hebat, {n}. Sayangnya, kereta yang buat semua kerja.'],
  ['Outstanding sitting, {n}. Truly world class.', 'Cara duduk yang cemerlang, {n}. Memang bertaraf dunia.'],
  ['{n} bravely watched the whole thing happen.', '{n} dengan beraninya tengok sahaja dari mula sampai habis.'],
  ['The Bezza thanks {n} for not touching anything.', 'Bezza ucap terima kasih kepada {n} sebab tak sentuh apa-apa.'],
  ['Driver: Self Drive. Passenger with a licence: {n}.', 'Pemandu: Pandu Sendiri. Penumpang yang ada lesen: {n}.'],
  ['Good result, with a little help from Self Drive. All of it.', 'Keputusan bagus, dengan sedikit bantuan Pandu Sendiri. Semuanya.']];
const MAD = [
  ['Self Drive drifted the hairpins. {n} supplied the screaming.', 'Pandu Sendiri yang drift. {n} tukang menjerit.'],
  ['Sideways to the summit. {n} helped by holding on.', 'Mengiring sampai ke puncak. {n} tolong pegang kuat-kuat.'],
  ['Sideways to the bottom. {n} helped by holding on.', 'Mengiring sampai ke kaki gunung. {n} tolong pegang kuat-kuat.'],
  ['Amazing car control, {n}. Oh wait, that was Self Drive.', 'Hebat kawalan kereta, {n}. Eh, Pandu Sendiri rupanya.']];
const MOST = [
  ['{p}% Self Drive, {q}% {n}. Guess which part was faster.', '{p}% Pandu Sendiri, {q}% {n}. Teka bahagian mana lebih laju.'],
  ['Team effort: Self Drive drove {p}%, {n} took the credit.', 'Kerja berpasukan: {p}% Pandu Sendiri, tapi {n} yang dapat nama.']];
const SOME = [
  ['{n} drove. Self Drive did {p}% and will never let it go.', '{n} yang pandu. Pandu Sendiri buat {p}% pun nak mengungkit.'],
  ['All {n}, except the {p}% where Self Drive held the wheel.', 'Semuanya usaha {n}, kecuali {p}% Pandu Sendiri.']];
const HEAD = { best: ['New personal best. The car\u2019s, not yours.', 'Rekod peribadi baharu. Kereta punya, bukan anda.'], first: ['The car made it. You were there too.', 'Kereta dah sampai. Anda pun ada sekali.'], none: ['Finished, technically', 'Tamat, secara teknikalnya'] };
const L = a => a[lang === 'ms' ? 1 : 0];
export function roast(r, pick = Math.random()) { // r.fsd: share of the distance driven by Self Drive, r.mad: share in Insane
  const set = r.fsd >= .9 ? (r.mad > .5 ? MAD.filter((_, i) => i !== (r.down ? 1 : 2)) : ALL) : r.fsd >= .5 ? MOST : SOME, p = Math.max(1, Math.min(r.fsd < .9 ? 99 : 100, Math.round(r.fsd * 100))), v = { n: r.nick || L(['the driver', 'pemandu']), p, q: 100 - p };
  return L(set[Math.min(set.length - 1, Math.floor(pick * set.length))]).replace(/\{(\w)\}/g, (_, k) => v[k]);
}
export const roastHead = b => L(HEAD[!b.best ? 'none' : b.old ? 'best' : 'first']);
