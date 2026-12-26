// Names for players who leave the nickname empty. Ten characters at most, so the whole joke fits on the number plate.
const EN = ['Not a Myvi', 'Mums Car', 'On The Way', 'No Brakes', 'No Signal', 'Late Again', 'Lost Again', 'Who Am I', 'Too Shy', 'Park Where', 'Wrong Gear', 'Kopi Power'];
const MS = ['Bukan Myvi', 'Kereta Mak', 'Dah Sampai', '5 Min Lagi', 'Lupa Brek', 'Lupa Nama', 'Hang Sapa', 'Brek Mana', 'Mak Marah', 'Tumpang Je', 'Saman Lagi', 'Kopi O Kaw'];
export const funnyName = lang => { const l = lang === 'ms' ? MS : EN; return l[Math.random() * l.length | 0]; };
export const oldGuest = n => /^Guest \d{3}$/i.test(n || ''); // what the game used to hand out
