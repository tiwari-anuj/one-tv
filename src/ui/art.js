// Procedural poster / backdrop art. Everything is generated from a hue and a
// seed, so the UI ships with zero image assets and zero third-party artwork.

const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

export function artBackground(hue) {
  const h = Math.round(hue);
  return [
    `radial-gradient(120% 90% at 82% 8%, hsl(${h} 88% 62% / .80), transparent 56%)`,
    `radial-gradient(90% 80% at 6% 100%, hsl(${(h + 48) % 360} 78% 42% / .85), transparent 62%)`,
    `linear-gradient(158deg, hsl(${h} 58% 20%), hsl(${(h + 28) % 360} 66% 7%))`,
  ].join(',');
}

// Abstract motif layered on top of the gradient. `seedKey` picks the motif.
export function artSvg(seedKey, hue) {
  const n = hash(seedKey);
  const motif = n % 6;
  const h = Math.round(hue);
  const light = `hsl(${h} 90% 82% / .55)`;
  const mid = `hsl(${h} 80% 60% / .35)`;
  const dark = `hsl(${(h + 30) % 360} 70% 8% / .55)`;
  const r = (k, a, b) => a + ((n >>> k) % 1000) / 1000 * (b - a);
  let body = '';
  switch (motif) {
    case 0: // sun over horizon
      body = `<circle cx="${r(3, 90, 120)}" cy="${r(5, 40, 52)}" r="${r(7, 16, 24)}" fill="${light}"/>
              <path d="M0 74 Q40 ${r(9, 58, 66)} 80 72 T160 70 V90 H0Z" fill="${dark}"/>
              <path d="M0 82 Q50 ${r(11, 70, 76)} 100 82 T160 80 V90 H0Z" fill="${mid}"/>`; break;
    case 1: { // skyline
      let x = 0, s = '';
      for (let i = 0; i < 14; i++) { const w = 6 + ((n >>> i) % 9); const hh = 18 + ((n >>> (i + 3)) % 40); s += `<rect x="${x}" y="${90 - hh}" width="${w}" height="${hh}" fill="${i % 3 ? dark : mid}"/>`; x += w + 1; if (x > 160) break; }
      body = `<circle cx="${r(2, 100, 140)}" cy="26" r="11" fill="${light}"/>${s}`; break; }
    case 2: // rings
      body = [0, 1, 2, 3].map((i) => `<circle cx="${r(4, 95, 125)}" cy="${r(6, 30, 50)}" r="${10 + i * 12}" fill="none" stroke="${i % 2 ? mid : light}" stroke-width="${1.2 + i * .4}"/>`).join('') + `<path d="M0 80 H160 V90 H0Z" fill="${dark}"/>`; break;
    case 3: // waves
      body = [0, 1, 2, 3].map((i) => `<path d="M0 ${44 + i * 11} Q 20 ${36 + i * 11} 40 ${44 + i * 11} T 80 ${44 + i * 11} T 120 ${44 + i * 11} T 160 ${44 + i * 11} V90 H0Z" fill="${i % 2 ? dark : mid}"/>`).join('') + `<circle cx="${r(3, 100, 130)}" cy="22" r="9" fill="${light}"/>`; break;
    case 4: // prism / triangles
      body = `<path d="M${r(2, 70, 100)} 12 L${r(4, 120, 150)} 80 L${r(6, 40, 70)} 80Z" fill="${mid}"/>
              <path d="M${r(8, 90, 110)} 30 L${r(10, 130, 156)} 90 L${r(12, 70, 100)} 90Z" fill="${dark}"/>
              <path d="M${r(14, 100, 120)} 8 L${r(16, 118, 140)} 50 L${r(18, 86, 110)} 50Z" fill="${light}"/>`; break;
    default: // stripes / blinds
      body = Array.from({ length: 9 }, (_, i) => `<rect x="${i * 20 - 10}" y="0" width="9" height="90" fill="${i % 2 ? dark : mid}" transform="skewX(-18)"/>`).join('') + `<circle cx="${r(5, 100, 130)}" cy="${r(8, 30, 50)}" r="14" fill="${light}"/>`;
  }
  return `<svg class="art-shape" viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${body}</svg>`;
}

export const art = (key, hue) => `<div class="art" style="background:${artBackground(hue)}">${artSvg(key, hue)}</div>`;
