const words = []; for (let i = 0; i < 200000; i++) words.push('w' + (i * 7919 % 1000).toString(36));
const count = new Map(); for (const w of words) count.set(w, (count.get(w) ?? 0) + 1);
const text = words.join(' '); const up = text.replace(/w([a-f]\d?)\b/g, (m, a) => a.toUpperCase());
console.log(count.size, text.length, up.length, up.slice(0, 60), JSON.stringify([...count].slice(0, 300)).length);
