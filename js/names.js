// Names for players who leave the nickname empty: a funny word and a number, like a real plate. Words have six letters at most, so the whole thing fits.
const EN = ['Blur', 'Noob', 'Oops', 'Lost', 'Late', 'Snail', 'Sleepy', 'Hungry', 'Panic', 'Kiasu', 'Lepak', 'Alamak'];
const MS = ['Alamak', 'Sesat', 'Siput', 'Lapar', 'Kantoi', 'Semput', 'Pening', 'Tapau', 'Lepak', 'Kopi O', 'Malu', 'Blur'];
export const funnyName = lang => { const l = lang === 'ms' ? MS : EN; return l[Math.random() * l.length | 0] + ' ' + (100 + Math.random() * 900 | 0); };
export const oldGuest = n => /^Guest \d{3}$/i.test(n || ''); // what the game used to hand out
