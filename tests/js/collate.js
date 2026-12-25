// Symbols, digits of other scripts and characters beyond the first plane between letters.
const c = new Intl.Collator('en'), pool = [...'a B9_ -$é', '٣', '3', '३', '😀', '🚀', '♯', '☂', '①', '𝄞', '🇫🇷', '一', '\u{20000}', '\ufffd', '★', '→', '👩‍🚀', '𝒜', 'Ａ'];
for (const x of pool) console.log(x, pool.map(y => '<=>'[c.compare(x, y) + 1]).join(''));
console.log(pool.slice().sort(c.compare).join(' '));
console.log(['😀b', '😀a', '😁a', '😀', 'a😀', 'a'].sort((x, y) => x.localeCompare(y)).join(' '));
