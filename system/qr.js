// Small QR code maker: text up to 106 letters, versions 1 to 6, error correction level M.
"use strict";
function qrMatrix(text) {
  const ECC = [10, 16, 26, 18, 24, 16], BLOCKS = [1, 1, 1, 2, 2, 4], DATA = [16, 28, 44, 64, 86, 108];
  const bytes = [...new TextEncoder().encode(text)], v = DATA.findIndex(d => bytes.length + 2 <= d) + 1; if (!v) throw new Error("That address is too long for the QR code.");
  const bits = []; const put = (n, len) => { for (let i = len - 1; i >= 0; i--) bits.push(n >>> i & 1); };
  put(4, 4); put(bytes.length, 8); bytes.forEach(b => put(b, 8)); const cap = DATA[v - 1] * 8; put(0, Math.min(4, cap - bits.length)); while (bits.length % 8) bits.push(0);
  for (let p = 0xec; bits.length < cap; p ^= 0xec ^ 0x11) put(p, 8);
  const data = Array.from({ length: cap / 8 }, (_, i) => bits.slice(i * 8, i * 8 + 8).reduce((a, b) => a << 1 | b, 0));
  // error correction over GF(256)
  const mul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = z << 1 ^ (z >>> 7) * 0x11d; z ^= (y >>> i & 1) * x; } return z; };
  const deg = ECC[v - 1], gen = Array(deg).fill(0); gen[deg - 1] = 1; let root = 1;
  for (let i = 0; i < deg; i++) { for (let j = 0; j < deg; j++) { gen[j] = mul(gen[j], root); if (j + 1 < deg) gen[j] ^= gen[j + 1]; } root = mul(root, 2); }
  const rest = d => { const r = Array(deg).fill(0); for (const b of d) { const f = b ^ r.shift(); r.push(0); gen.forEach((c, i) => r[i] ^= mul(c, f)); } return r; };
  const nb = BLOCKS[v - 1], size = data.length / nb, blocks = Array.from({ length: nb }, (_, i) => data.slice(i * size, i * size + size)), ecc = blocks.map(rest), all = [];
  for (let i = 0; i < size; i++) for (const b of blocks) all.push(b[i]); for (let i = 0; i < deg; i++) for (const e of ecc) all.push(e[i]);
  // the fixed patterns
  const n = v * 4 + 17, m = Array.from({ length: n }, () => Array(n).fill(false)), fixed = m.map(r => r.slice()), set = (x, y, d) => { m[y][x] = d; fixed[y][x] = true; };
  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)), x = cx + dx, y = cy + dy; if (x >= 0 && x < n && y >= 0 && y < n) set(x, y, d !== 2 && d !== 4); }
  if (v > 1) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(n - 7 + dx, n - 7 + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  const format = mask => { // level M is 00
    let rem = mask; for (let i = 0; i < 10; i++) rem = rem << 1 ^ (rem >>> 9) * 0x537; const b = (mask << 10 | rem) ^ 0x5412, at = i => (b >>> i & 1) === 1;
    for (let i = 0; i <= 5; i++) set(8, i, at(i)); set(8, 7, at(6)); set(8, 8, at(7)); set(7, 8, at(8)); for (let i = 9; i < 15; i++) set(14 - i, 8, at(i));
    for (let i = 0; i < 8; i++) set(n - 1 - i, 8, at(i)); for (let i = 8; i < 15; i++) set(8, n - 15 + i, at(i)); set(8, n - 8, true);
  };
  format(0);
  let k = 0; for (let right = n - 1; right >= 1; right -= 2) { if (right === 6) right = 5; for (let s = 0; s < n; s++) for (let j = 0; j < 2; j++) { const x = right - j, y = (right + 1 & 2) === 0 ? n - 1 - s : s; if (!fixed[y][x] && k < all.length * 8) { m[y][x] = (all[k >>> 3] >>> 7 - (k & 7) & 1) === 1; k++; } } }
  const MASK = [(x, y) => (x + y) % 2, (x, y) => y % 2, x => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2, (x, y) => x * y % 2 + x * y % 3, (x, y) => (x * y % 2 + x * y % 3) % 2, (x, y) => ((x + y) % 2 + x * y % 3) % 2];
  const flip = i => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fixed[y][x] && MASK[i](x, y) === 0) m[y][x] = !m[y][x]; };
  const score = () => { // the standard penalties: long runs, solid squares, look-alike corners, uneven shading
    let p = 0, dark = 0; const line = get => { let run = 1, s = ""; for (let i = 0; i < n; i++) { s += get(i) ? 1 : 0; if (i && get(i) === get(i - 1)) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else run = 1; } for (let i = 0; i <= n - 11; i++) { const w = s.slice(i, i + 11); if (w === "10111010000" || w === "00001011101") p += 40; } };
    for (let i = 0; i < n; i++) { line(j => m[i][j]); line(j => m[j][i]); }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { dark += m[y][x]; if (x && y && m[y][x] === m[y - 1][x] && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x - 1]) p += 3; }
    return p + Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
  };
  let best = 0, low = Infinity; for (let i = 0; i < 8; i++) { flip(i); format(i); const s = score(); if (s < low) { low = s; best = i; } flip(i); }
  flip(best); format(best); return m;
}
function qrSVG(text, title) {
  const m = qrMatrix(text), n = m.length + 8; let d = ""; m.forEach((r, y) => r.forEach((on, x) => { if (on) d += `M${x + 4} ${y + 4}h1v1h-1z`; }));
  return `<svg viewBox="0 0 ${n} ${n}" role="img" aria-label="${title}" shape-rendering="crispEdges"><rect width="${n}" height="${n}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
