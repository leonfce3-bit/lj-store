/**
 * Generates the complete original SVG artwork set for LJ Store.
 * Every asset is self-contained, crisp at any resolution and free of external dependencies.
 * Run: node scripts/generate-assets.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_P = path.join(ROOT, 'public', 'images', 'products');
const OUT_C = path.join(ROOT, 'public', 'images', 'categories');
fs.mkdirSync(OUT_P, { recursive: true });
fs.mkdirSync(OUT_C, { recursive: true });

const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const W = 1200;
const H = 900;

function defsCommon(accent = '#4f8cff', glow = '#3b82f6') {
  return `
  <defs>
    <radialGradient id="bg" cx="50%" cy="42%" r="78%">
      <stop offset="0" stop-color="#17263c"/><stop offset=".48" stop-color="#0b121d"/><stop offset="1" stop-color="#05070b"/>
    </radialGradient>
    <radialGradient id="halo" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="${glow}" stop-opacity=".55"/><stop offset=".5" stop-color="${glow}" stop-opacity=".16"/><stop offset="1" stop-color="${glow}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="vignette" cx="50%" cy="46%" r="72%">
      <stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".62"/>
    </radialGradient>
    <pattern id="grid" width="60" height="60" patternUnits="userSpaceOnUse">
      <path d="M60 0H0V60" fill="none" stroke="#ffffff" stroke-opacity=".045" stroke-width="1"/>
    </pattern>
    <filter id="blur32" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="32"/></filter>
    <filter id="blur14" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="14"/></filter>
    <filter id="blur6" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="6"/></filter>
    <filter id="shadow" x="-30%" y="-30%" width="160%" height="180%">
      <feDropShadow dx="0" dy="26" stdDeviation="24" flood-color="#000" flood-opacity=".6"/>
    </filter>
    <linearGradient id="sheen" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".35" stop-color="#fff" stop-opacity=".02"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="metal" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#f4f7fb"/><stop offset=".2" stop-color="#9aa6b8"/><stop offset=".55" stop-color="#5b6677"/><stop offset=".8" stop-color="#c3ccd9"/><stop offset="1" stop-color="#6b7688"/>
    </linearGradient>
    <linearGradient id="darkMetal" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#3c4758"/><stop offset=".3" stop-color="#19202b"/><stop offset=".72" stop-color="#0c1118"/><stop offset="1" stop-color="#2a3341"/>
    </linearGradient>
    <linearGradient id="whiteBody" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffffff"/><stop offset=".5" stop-color="#e7ecf4"/><stop offset="1" stop-color="#b8c2d1"/>
    </linearGradient>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${accent}"/><stop offset="1" stop-color="${glow}"/>
    </linearGradient>
  </defs>`;
}

function frame(inner, { accent = '#4f8cff', glow = '#3b82f6', defs = '' } = {}) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img">
  ${defsCommon(accent, glow)}
  ${defs}
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect width="${W}" height="${H}" fill="url(#grid)" opacity=".7"/>
  <ellipse cx="600" cy="430" rx="520" ry="350" fill="url(#halo)"/>
  ${inner}
  <rect width="${W}" height="${H}" fill="url(#vignette)"/>
  </svg>`;
}

function cropSvg(full, viewBox) {
  return full.replace(/width="1200" height="900" viewBox="0 0 1200 900"/, `width="1200" height="900" viewBox="${viewBox}"`).replace(/viewBox="0 0 1200 900" role="img">\s*<defs>/, `viewBox="0 0 1200 900" role="img">\n  <defs>`);
}

function writeProduct(name, svg, detailBox = '360 200 500 380', detailBox2 = '690 110 420 330') {
  fs.writeFileSync(path.join(OUT_P, `${name}.svg`), svg);
  fs.writeFileSync(path.join(OUT_P, `${name}-detail.svg`), cropSvg(svg, detailBox));
  fs.writeFileSync(path.join(OUT_P, `${name}-detail2.svg`), cropSvg(svg, detailBox2));
}

/* ───────────────────────────── Digital gift cards ───────────────────────────── */

function giftCard({ name, title, subtitle, kicker = 'GESCHENKKARTE', price = '', c1, c2, accent, pattern = 'rings', emblem = 'play', textColor = '#ffffff', glow }) {
  const g = glow || c1;
  const patterns = {
    rings: `<circle cx="930" cy="250" r="210" fill="none" stroke="#fff" stroke-opacity=".13" stroke-width="2"/><circle cx="930" cy="250" r="150" fill="none" stroke="#fff" stroke-opacity=".1" stroke-width="2"/><circle cx="930" cy="250" r="90" fill="none" stroke="#fff" stroke-opacity=".08" stroke-width="2"/>`,
    waves: `<path d="M560 720 C 680 560 820 820 980 600 S 1210 500 1300 620 V 900 H 520 Z" fill="#fff" fill-opacity=".08"/><path d="M600 780 C 740 650 860 860 1020 690 S 1240 640 1300 730 V 900 H 560 Z" fill="#fff" fill-opacity=".07"/>`,
    dots: `<g fill="#fff" fill-opacity=".16">${Array.from({ length: 70 }, (_, i) => `<circle cx="${650 + (i % 10) * 44}" cy="${120 + Math.floor(i / 10) * 44}" r="${i % 3 === 0 ? 7 : 3}"/>`).join('')}</g>`,
    diagonal: `<path d="M560 900 L 1180 200 L 1360 200 L 740 900 Z" fill="#fff" fill-opacity=".08"/><path d="M700 900 L 1320 200 L 1390 200 L 770 900 Z" fill="#fff" fill-opacity=".07"/>`,
    arc: `<path d="M520 860 C 620 520 900 540 1220 300 L 1220 440 C 960 640 760 640 690 900 Z" fill="#fff" fill-opacity=".08"/><path d="M650 900 C 720 700 920 650 1240 520 L 1240 600 C 980 720 840 790 800 900 Z" fill="#fff" fill-opacity=".07"/>`,
    rays: `<g stroke="#fff" stroke-opacity=".1" stroke-width="2">${Array.from({ length: 12 }, (_, i) => `<line x1="960" y1="420" x2="${960 + Math.cos((i * Math.PI) / 6) * 520}" y2="${420 + Math.sin((i * Math.PI) / 6) * 520}"/>`).join('')}</g>`,
  };
  const emblems = {
    play: `<path d="M-18 -24 L 26 0 L -18 24 Z" fill="#fff"/>`,
    wave: `<g fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round"><path d="M-34 -14 Q -22 -28 -10 -14 T 14 -14 T 38 -14"/><path d="M-34 10 Q -22 -4 -10 10 T 14 10 T 38 10"/></g>`,
    spark: `<path d="M0 -34 L 9 -9 L 34 0 L 9 9 L 0 34 L -9 9 L -34 0 L -9 -9 Z" fill="#fff"/>`,
    plus: `<rect x="-30" y="-11" width="60" height="22" rx="5" fill="#fff"/><rect x="-11" y="-30" width="22" height="60" rx="5" fill="#fff"/>`,
    x: `<path d="M-26 -26 L 26 26 M26 -26 L -26 26" stroke="#fff" stroke-width="14" stroke-linecap="round"/>`,
    triangle: `<path d="M0 -26 L 26 18 L -26 18 Z" fill="none" stroke="#fff" stroke-width="9" stroke-linejoin="round"/>`,
    circle: `<circle r="26" fill="none" stroke="#fff" stroke-width="10"/><circle r="8" fill="#fff"/>`,
    window: `<rect x="-28" y="-22" width="24" height="22" rx="3" fill="#fff"/><rect x="4" y="-22" width="24" height="22" rx="3" fill="#fff"/><rect x="-28" y="6" width="24" height="22" rx="3" fill="#fff"/><rect x="4" y="6" width="24" height="22" rx="3" fill="#fff"/>`,
    gamepad: `<path d="M-34 -14 C -30 -26 -18 -22 -8 -20 H 8 C 18 -22 30 -26 34 -14 L 40 10 C 42 24 26 28 18 16 L 10 6 H -10 L -18 16 C -26 28 -42 24 -40 10 Z" fill="#fff"/>`,
  };

  const inner = `
  <ellipse cx="600" cy="700" rx="430" ry="52" fill="#000" opacity=".55" filter="url(#blur14)"/>
  <g transform="translate(600 442) rotate(-7) translate(-600 -442)" filter="url(#shadow)">
    <rect x="232" y="206" width="736" height="472" rx="38" fill="url(#cardBg)"/>
    <rect x="232" y="206" width="736" height="472" rx="38" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="2"/>
    <clipPath id="cardClip"><rect x="232" y="206" width="736" height="472" rx="38"/></clipPath>
    <g clip-path="url(#cardClip)">
      ${patterns[pattern] || patterns.rings}
      <rect x="232" y="206" width="736" height="472" fill="url(#sheen)"/>
      <path d="M232 570 L 968 330 V 678 H 232 Z" fill="#000" fill-opacity=".14"/>
      <rect x="540" y="190" width="90" height="520" fill="#fff" fill-opacity=".05" transform="rotate(24 585 450)"/>
    </g>
    <g transform="translate(292 268)">
      <rect x="0" y="0" width="64" height="64" rx="17" fill="#fff" fill-opacity=".16"/>
      <g transform="translate(32 32) scale(.62)">${emblems[emblem] || emblems.spark}</g>
    </g>
    <text x="374" y="313" font-family="'Space Grotesk','Segoe UI',Arial,sans-serif" font-size="34" font-weight="700" fill="${textColor}" letter-spacing="-0.5">${esc(title)}</text>
    <text x="374" y="340" font-family="Inter,'Segoe UI',Arial,sans-serif" font-size="14" font-weight="600" fill="${textColor}" fill-opacity=".72" letter-spacing="3.5">${esc(subtitle)}</text>
    <rect x="294" y="398" width="66" height="50" rx="10" fill="url(#metal)" stroke="#000" stroke-opacity=".25"/>
    <g stroke="#000" stroke-opacity=".28" stroke-width="2"><line x1="294" y1="416" x2="360" y2="416"/><line x1="294" y1="432" x2="360" y2="432"/><line x1="316" y1="398" x2="316" y2="448"/><line x1="338" y1="398" x2="338" y2="448"/></g>
    <g fill="none" stroke="${textColor}" stroke-width="8" stroke-linecap="round" stroke-opacity=".9"><path d="M296 494 Q 306 480 316 494 T 336 494"/><path d="M348 494 Q 358 480 368 494 T 388 494"/><path d="M400 494 Q 410 480 420 494 T 440 494"/></g>
    <text x="906" y="330" text-anchor="end" font-family="'Space Grotesk','Segoe UI',Arial,sans-serif" font-size="15" font-weight="700" fill="${textColor}" fill-opacity=".8" letter-spacing="2.5">LJ STORE</text>
    <text x="294" y="628" font-family="'Space Grotesk','Segoe UI',Arial,sans-serif" font-size="25" font-weight="600" fill="${textColor}">${esc(kicker)}</text>
    <text x="906" y="628" text-anchor="end" font-family="Inter,'Segoe UI',Arial,sans-serif" font-size="16" font-weight="600" fill="${textColor}" fill-opacity=".72" letter-spacing="1.5">DIGITALER CODE</text>
    ${price ? `<rect x="826" y="404" width="112" height="64" rx="32" fill="#000" fill-opacity=".28"/><text x="882" y="446" text-anchor="middle" font-family="'Space Grotesk',Arial,sans-serif" font-size="28" font-weight="700" fill="${textColor}">${esc(price)}</text>` : ''}
  </g>
  <g opacity=".9">
    <circle cx="150" cy="730" r="8" fill="${accent}" filter="url(#blur6)"/>
    <circle cx="1060" cy="160" r="5" fill="#fff" opacity=".65"/>
    <circle cx="1120" cy="690" r="3" fill="${accent}"/>
  </g>`;
  const svg = frame(inner, {
    accent,
    glow: g,
    defs: `<linearGradient id="cardBg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient>`,
  });
  writeProduct(name, svg, '300 210 500 390', '610 250 330 260');
}

giftCard({ name: 'netflix-card', title: 'NETFLIX', subtitle: 'GESCHENKKARTE · DE', kicker: 'Streaming-Guthaben', c1: '#e50914', c2: '#4a0509', accent: '#ff3b45', glow: '#e50914', pattern: 'rings', emblem: 'play', price: '25 €' });
giftCard({ name: 'netflix-abo', title: 'NETFLIX', subtitle: 'PREMIUM · GESCHENK-ABO', kicker: '4K UHD · 2 Geräte', c1: '#25060a', c2: '#8c0710', accent: '#ff4650', glow: '#b20710', pattern: 'arc', emblem: 'play', price: '1 Mon.' });
giftCard({ name: 'spotify-card', title: 'Spotify', subtitle: 'PREMIUM · GESCHENKKARTE', kicker: 'Musik ohne Werbung', subtext: '', c1: '#1ed760', c2: '#075e2c', accent: '#1ed760', glow: '#1db954', pattern: 'waves', emblem: 'wave', textColor: '#04140a', price: '3 Mon.' });
giftCard({ name: 'disney-card', title: 'Disney+', subtitle: 'STANDARD · STREAMING', kicker: 'Filme & Serien', c1: '#0b1f6b', c2: '#020a26', accent: '#4f8cff', glow: '#1a3fbf', pattern: 'arc', emblem: 'spark', price: '3 Mon.' });
giftCard({ name: 'youtube-card', title: 'YouTube', subtitle: 'PREMIUM · GESCHENKKARTE', kicker: 'Werbefrei genießen', c1: '#ff0033', c2: '#4a0012', accent: '#ff4d6d', glow: '#ff0033', pattern: 'diagonal', emblem: 'play', price: '3 Mon.' });
giftCard({ name: 'gamepass-card', title: 'Xbox', subtitle: 'GAME PASS ULTIMATE', kicker: 'Hunderte Spiele', c1: '#107c10', c2: '#052b10', accent: '#3ddc84', glow: '#107c10', pattern: 'dots', emblem: 'x', price: '1 Mon.' });
giftCard({ name: 'psplus-card', title: 'PlayStation', subtitle: 'PLUS EXTRA', kicker: 'Online spielen', c1: '#0b5fd6', c2: '#04173d', accent: '#4f9dff', glow: '#0070d1', pattern: 'rays', emblem: 'triangle', price: '3 Mon.' });
giftCard({ name: 'nso-card', title: 'Nintendo', subtitle: 'SWITCH ONLINE + PAKET', kicker: 'Konsolen & Klassiker', c1: '#e60012', c2: '#3d0710', accent: '#ff5663', glow: '#e60012', pattern: 'waves', emblem: 'circle', price: '12 Mon.' });
giftCard({ name: 'm365-card', title: 'Microsoft 365', subtitle: 'FAMILY · 6 NUTZER', kicker: 'Office, Cloud & Schutz', c1: '#f97316', c2: '#7a1c05', accent: '#fb923c', glow: '#ea580c', pattern: 'dots', emblem: 'window', textColor: '#1a0d02', price: '12 Mon.' });

/* M365 has a lighter orange card; keep text dark for contrast by regenerating quickly. */

console.log('Cards written');

/* ───────────────────────────── Keyboards ───────────────────────────── */

const KEY_ROWS = [
  ['ESC', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '=', '⌫'],
  ['TAB', 'Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P', '[', ']', '\\'],
  ['CAPS', 'A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', ';', "'", 'ENTER'],
  ['SHIFT', 'Z', 'X', 'C', 'V', 'B', 'N', 'M', ',', '.', '/', 'SHIFT'],
  ['CTRL', 'WIN', 'ALT', 'SPACE', 'SPACE', 'ALT', 'FN', 'CTRL'],
];
const KEY_WIDTHS = [
  [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2],
  [1.5, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.5],
  [1.75, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2.25],
  [2.25, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.75],
  [1.25, 1.25, 1.25, 6.25, 1.25, 1.25, 1.25, 1.25],
];

function keyboard({ name, title, style = 'dark', accent = '#3b82f6', accent2 = '#22d3ee', layout = '75' }) {
  const themes = {
    dark: { top: '#2b3443', bottom: '#10151d', edge: '#070a0f', plate: '#151b25', keyTop: '#394453', keyBot: '#1c232d', legend: '#dbe5f2', accentLegend: '#ffffff' },
    white: { top: '#ffffff', bottom: '#c9d2de', edge: '#8d99aa', plate: '#dfe5ee', keyTop: '#ffffff', keyBot: '#e4e9f1', legend: '#4a5568', accentLegend: '#ffffff' },
    blue: { top: '#213a7a', bottom: '#0a1533', edge: '#050b1d', plate: '#0c1734', keyTop: '#2f4b93', keyBot: '#12214d', legend: '#e5edff', accentLegend: '#ffffff' },
  };
  const t = themes[style];
  const rows = layout === '60' ? [KEY_ROWS[0], KEY_ROWS[1], KEY_ROWS[2], KEY_ROWS[3], KEY_ROWS[4]] : KEY_ROWS;
  const widths = layout === '60' ? KEY_WIDTHS : KEY_WIDTHS;
  const plateX = 214;
  const plateY = 336;
  const plateW = 772;
  const plateH = 266;
  const gap = 7;
  const rowH = 43;
  let keys = '';
  rows.forEach((row, r) => {
    const wRow = widths[r];
    const total = wRow.reduce((a, b) => a + b, 0);
    const usable = plateW - 28 - gap * (wRow.length - 1);
    let x = plateX + 14;
    const y = plateY + 14 + r * (rowH + gap);
    row.forEach((label, k) => {
      const kw = Math.max(28, (usable * wRow[k]) / total);
      const isAccent = label === 'ESC' || label === 'ENTER';
      const isSpace = label === 'SPACE';
      const fill = isAccent ? 'url(#keyAccent)' : isSpace ? 'url(#keyAccent2)' : 'url(#keyGrad)';
      const legend = isAccent || isSpace ? '#ffffff' : t.legend;
      const fs = label.length > 2 ? 10 : 13;
      const labelY = y + rowH - 11;
      const legendText = isSpace ? '' : esc(label);
      keys += `<g>
        <rect x="${x.toFixed(1)}" y="${y}" width="${kw.toFixed(1)}" height="${rowH}" rx="8" fill="${fill}" stroke="#000" stroke-opacity=".28"/>
        <rect x="${(x + 4).toFixed(1)}" y="${y + 3}" width="${(kw - 8).toFixed(1)}" height="${(rowH - 9)}" rx="5" fill="#fff" fill-opacity="${isAccent || isSpace ? '.16' : style === 'white' ? '.55' : '.045'}"/>
        ${legendText ? `<text x="${(x + 9).toFixed(1)}" y="${labelY}" font-family="Inter,'Segoe UI',Arial,sans-serif" font-size="${fs}" font-weight="700" fill="${legend}" fill-opacity=".86" letter-spacing=".3">${legendText}</text>` : ''}
        ${isSpace ? `<rect x="${(x + kw / 2 - 34).toFixed(1)}" y="${y + rowH / 2 - 3}" width="68" height="6" rx="3" fill="#fff" fill-opacity=".5"/>` : ''}
      </g>`;
      x += kw + gap;
    });
  });
  const inner = `
  <ellipse cx="600" cy="704" rx="450" ry="54" fill="#000" opacity=".62" filter="url(#blur14)"/>
  <g transform="rotate(-5 600 470)">
    <rect x="190" y="614" width="820" height="56" rx="28" fill="${accent}" opacity=".65" filter="url(#blur32)"/>
    <rect x="190" y="614" width="820" height="30" rx="15" fill="${accent2}" opacity=".45" filter="url(#blur14)"/>
    <g filter="url(#shadow)">
      <rect x="176" y="302" width="848" height="346" rx="32" fill="url(#bodyGrad)"/>
      <rect x="176" y="302" width="848" height="346" rx="32" fill="none" stroke="url(#edgeGrad)" stroke-width="4"/>
      <path d="M208 310 H 992 C 1008 310 1016 326 1010 346 H 190 C 184 326 192 310 208 310 Z" fill="#fff" fill-opacity="${style === 'white' ? '.7' : '.07'}"/>
      <rect x="206" y="326" width="788" height="286" rx="22" fill="${t.plate}" stroke="#000" stroke-opacity=".35" stroke-width="2"/>
      ${keys}
      <rect x="190" y="620" width="820" height="12" rx="6" fill="url(#edgeGrad)"/>
      <circle cx="962" cy="326" r="4" fill="${accent2}"/>
      <text x="220" y="639" font-family="'Space Grotesk','Segoe UI',Arial,sans-serif" font-size="12" font-weight="700" fill="${style === 'white' ? '#5b6678' : '#8ea0b8'}" letter-spacing="3">${esc(title).toUpperCase()}</text>
    </g>
  </g>
  <g opacity=".85"><circle cx="165" cy="230" r="3" fill="${accent2}"/><circle cx="1038" cy="210" r="2.5" fill="#fff"/></g>`;
  const svg = frame(inner, {
    accent,
    glow: accent,
    defs: `
    <linearGradient id="bodyGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${t.top}"/><stop offset=".5" stop-color="${t.bottom}"/><stop offset="1" stop-color="${t.edge}"/></linearGradient>
    <linearGradient id="edgeGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".32"/><stop offset=".5" stop-color="#fff" stop-opacity=".05"/><stop offset="1" stop-color="#000" stop-opacity=".35"/></linearGradient>
    <linearGradient id="keyGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${t.keyTop}"/><stop offset="1" stop-color="${t.keyBot}"/></linearGradient>
    <linearGradient id="keyAccent" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${accent}"/><stop offset="1" stop-color="${accent2}"/></linearGradient>
    <linearGradient id="keyAccent2" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${accent}"/><stop offset="1" stop-color="${accent2}"/></linearGradient>`,
  });
  writeProduct(name, svg, '300 320 520 340', '650 290 390 300');
}

keyboard({ name: 'keyboard-aurora', title: 'Aurora K75 Pro', style: 'dark', accent: '#0ea5e9', accent2: '#22d3ee', layout: '75' });
keyboard({ name: 'keyboard-vortex', title: 'Vortex TKL Elite', style: 'white', accent: '#3b82f6', accent2: '#6366f1', layout: '75' });
keyboard({ name: 'keyboard-nebula', title: 'Nebula 60 HE', style: 'blue', accent: '#8b5cf6', accent2: '#22d3ee', layout: '60' });

/* ───────────────────────────── Mice ───────────────────────────── */

function mouse({ name, title, theme = 'dark', accent = '#3b82f6', accent2 = '#22d3ee', shape = 'sym', sideButtons = 0, detailTitle = '8K POLLING' }) {
  const themes = {
    dark: { top: '#313b4b', mid: '#171d27', bot: '#0a0e14', edge: '#05070b', text: '#e6eefb', btn: '#242d3a' },
    white: { top: '#ffffff', mid: '#e6ebf3', bot: '#b6c0cf', edge: '#7e8a9c', text: '#3b4658', btn: '#f6f8fb' },
    black: { top: '#242a34', mid: '#10141b', bot: '#05070a', edge: '#000', text: '#e6eefb', btn: '#1a2029' },
  };
  const t = themes[theme];
  const isErgo = shape === 'ergo';
  const isSym = shape === 'sym';
  const body = isErgo
    ? 'M622 240 C 716 238 776 302 788 392 L 804 512 C 814 610 760 696 640 700 C 520 704 462 630 452 534 C 444 458 466 360 526 292 C 552 260 582 242 622 240 Z'
    : 'M600 232 C 682 232 730 292 740 386 L 752 520 C 758 620 704 694 600 694 C 496 694 442 620 448 520 L 460 386 C 470 292 518 232 600 232 Z';
  const buttons = Array.from({ length: sideButtons }, (_, i) => {
    const y = 432 + i * 44;
    return `<rect x="756" y="${y}" width="38" height="30" rx="9" fill="${t.btn}" stroke="#000" stroke-opacity=".35"/><rect x="762" y="${y + 4}" width="20" height="5" rx="2.5" fill="${accent}" opacity=".8"/>`;
  }).join('');
  const inner = `
  <ellipse cx="600" cy="724" rx="240" ry="46" fill="#000" opacity=".65" filter="url(#blur14)"/>
  <ellipse cx="606" cy="704" rx="190" ry="26" fill="${accent}" opacity=".42" filter="url(#blur32)"/>
  <g transform="rotate(-8 600 470)">
    <g filter="url(#shadow)">
      <path d="${body}" fill="url(#mouseGrad)" stroke="url(#mouseEdge)" stroke-width="3"/>
      <path d="M600 232 C 682 232 730 292 740 386 L 752 520 C 758 620 704 694 600 694 Z" fill="#000" fill-opacity="${theme === 'white' ? '.05' : '.16'}"/>
      <path d="M600 240 C 548 240 506 280 482 346 C 518 312 556 296 600 296 Z" fill="#fff" fill-opacity="${theme === 'white' ? '.75' : '.1'}"/>
      <path d="M600 232 V 408" stroke="#000" stroke-opacity=".5" stroke-width="3"/>
      <path d="M470 388 C 520 418 680 418 730 388" fill="none" stroke="#000" stroke-opacity=".5" stroke-width="3"/>
      <path d="M486 322 C 530 348 670 348 714 322" fill="none" stroke="#fff" stroke-opacity=".12" stroke-width="2"/>
      <rect x="580" y="274" width="40" height="88" rx="20" fill="${t.btn}" stroke="#000" stroke-opacity=".4" stroke-width="2"/>
      <rect x="590" y="292" width="20" height="50" rx="10" fill="url(#wheelGrad)"/>
      <g stroke="#000" stroke-opacity=".35" stroke-width="2">${Array.from({ length: 6 }, (_, i) => `<line x1="590" y1="${300 + i * 7}" x2="610" y2="${300 + i * 7}"/>`).join('')}</g>
      <rect x="590" y="374" width="20" height="12" rx="6" fill="${accent}" opacity=".85"/>
      ${buttons}
      <path d="M600 548 L 622 578 L 600 608 L 578 578 Z" fill="url(#logoGrad)"/>
      <circle cx="600" cy="578" r="4" fill="#fff" fill-opacity=".85"/>
      <path d="M492 636 C 540 666 660 666 708 636" fill="none" stroke="${accent}" stroke-width="5" stroke-linecap="round" opacity=".9"/>
      <path d="M520 654 C 560 676 640 676 680 654" fill="none" stroke="${accent2}" stroke-width="3" stroke-linecap="round" opacity=".65"/>
      <text x="600" y="540" text-anchor="middle" font-family="'Space Grotesk',Arial,sans-serif" font-size="12" font-weight="700" fill="${t.text}" fill-opacity=".55" letter-spacing="3">${esc(detailTitle)}</text>
    </g>
  </g>
  <g opacity=".8"><circle cx="220" cy="270" r="3" fill="${accent2}"/><circle cx="1010" cy="650" r="2.5" fill="#fff"/></g>`;
  const svg = frame(inner, {
    accent,
    glow: accent,
    defs: `
    <linearGradient id="mouseGrad" x1="0" y1="0" x2="0.6" y2="1"><stop offset="0" stop-color="${t.top}"/><stop offset=".45" stop-color="${t.mid}"/><stop offset="1" stop-color="${t.bot}"/></linearGradient>
    <linearGradient id="mouseEdge" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset=".4" stop-color="#fff" stop-opacity=".04"/><stop offset="1" stop-color="#000" stop-opacity=".4"/></linearGradient>
    <linearGradient id="wheelGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${accent2}"/><stop offset="1" stop-color="${accent}"/></linearGradient>
    <linearGradient id="logoGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${accent2}"/><stop offset="1" stop-color="${accent}"/></linearGradient>`,
  });
  writeProduct(name, svg, '450 235 330 400', '540 420 360 320');
}

mouse({ name: 'mouse-phantom', title: 'Phantom X2', theme: 'dark', accent: '#3b82f6', accent2: '#60a5fa', shape: 'sym', sideButtons: 0, detailTitle: '58 G · 30K DPI' });
mouse({ name: 'mouse-titan', title: 'Titan MMO Pro', theme: 'black', accent: '#f97316', accent2: '#fbbf24', shape: 'ergo', sideButtons: 6, detailTitle: '16 PROGRAMMABLE' });
mouse({ name: 'mouse-vector', title: 'Vector 8K', theme: 'white', accent: '#0ea5e9', accent2: '#6366f1', shape: 'sym', sideButtons: 2, detailTitle: '8K POLLING' });

console.log('Keyboards & mice written');

/* ───────────────────────────── Desk mats ───────────────────────────── */

function deskmat({ name, title, bg1 = '#0f1b33', bg2 = '#060b16', accent = '#3b82f6', accent2 = '#38bdf8', mode = 'grid' }) {
  const gridLines = Array.from({ length: 16 }, (_, i) => `<line x1="${-400 + i * 50}" y1="-170" x2="${-400 + i * 50}" y2="170" stroke="${accent}" stroke-opacity="${i % 4 === 0 ? '.34' : '.14'}" stroke-width="${i % 4 === 0 ? 2 : 1}"/>`).join('');
  const gridRows = Array.from({ length: 7 }, (_, i) => `<line x1="-400" y1="${-150 + i * 50}" x2="400" y2="${-150 + i * 50}" stroke="${accent}" stroke-opacity="${i % 3 === 0 ? '.3' : '.12'}" stroke-width="${i % 3 === 0 ? 2 : 1}"/>`).join('');
  const art =
    mode === 'grid'
      ? `<g>${gridLines}${gridRows}</g>
         <circle cx="0" cy="0" r="82" fill="#070c17" fill-opacity=".82" stroke="${accent}" stroke-width="3"/>
         <path d="M-20 -26 H 14 V 26 H -20 Z M-20 -26 V 26 M14 -8 H 34 V 26" fill="none" stroke="#e6f1ff" stroke-width="7" stroke-linejoin="round"/>
         <text x="0" y="132" text-anchor="middle" font-family="'Space Grotesk',Arial,sans-serif" font-size="17" font-weight="700" fill="#b9cdf0" letter-spacing="7">MIDNIGHT GRID</text>`
      : `<g fill="none" stroke-linecap="round">
           <path d="M-310 80 C -220 -110 -90 130 0 0 S 230 -110 320 70" stroke="${accent}" stroke-width="10" stroke-opacity=".9"/>
           <path d="M-300 110 C -210 -80 -80 150 10 20 S 240 -80 330 100" stroke="${accent2}" stroke-width="4" stroke-opacity=".65"/>
           <path d="M-250 -110 L -140 -110 L -140 -30 L -250 -30 Z M-140 -70 H -40 V 10 H -140" stroke="#dbeafe" stroke-width="5" stroke-opacity=".75"/>
           <text x="220" y="40" text-anchor="middle" font-family="'Space Grotesk',Arial,sans-serif" font-size="46" font-weight="700" fill="#e8f2ff" fill-opacity=".9" letter-spacing="-1">CONTROL</text>
           <text x="220" y="70" text-anchor="middle" font-family="Inter,Arial,sans-serif" font-size="14" font-weight="700" fill="${accent2}" letter-spacing="6">PRO ESPORTS</text>
         </g>`;
  const inner = `
  <ellipse cx="600" cy="690" rx="470" ry="58" fill="#000" opacity=".6" filter="url(#blur14)"/>
  <g transform="translate(600 450) rotate(-7) skewX(-24)" filter="url(#shadow)">
    <rect x="-420" y="-188" width="840" height="376" rx="28" fill="url(#matGrad)"/>
    <rect x="-420" y="-188" width="840" height="376" rx="28" fill="none" stroke="${accent}" stroke-width="5" stroke-opacity=".9"/>
    <rect x="-406" y="-174" width="812" height="348" rx="20" fill="none" stroke="#fff" stroke-opacity=".32" stroke-width="2.5" stroke-dasharray="10 8"/>
    <clipPath id="matClip"><rect x="-404" y="-172" width="808" height="344" rx="20"/></clipPath>
    <g clip-path="url(#matClip)" transform="translate(0 12)">${art}</g>
    <rect x="-420" y="-188" width="840" height="376" rx="28" fill="url(#sheen)"/>
    <rect x="-420" y="168" width="840" height="24" rx="12" fill="#000" fill-opacity=".32"/>
  </g>
  <text x="600" y="820" text-anchor="middle" font-family="'Space Grotesk',Arial,sans-serif" font-size="20" font-weight="600" fill="#dbe7f8" letter-spacing="4">${esc(title).toUpperCase()}</text>
  <g opacity=".8"><circle cx="160" cy="190" r="3" fill="${accent2}"/><circle cx="1050" cy="650" r="2.5" fill="#fff"/></g>`;
  const svg = frame(inner, {
    accent,
    glow: accent,
    defs: `<linearGradient id="matGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${bg1}"/><stop offset="1" stop-color="${bg2}"/></linearGradient>`,
  });
  writeProduct(name, svg, '310 270 580 390', '640 300 380 290');
}

deskmat({ name: 'pad-midnight', title: 'Midnight Grid Deskmat XL', bg1: '#102449', bg2: '#050a15', accent: '#3b82f6', accent2: '#60a5fa', mode: 'grid' });
deskmat({ name: 'pad-control', title: 'Control Pro Esports Pad', bg1: '#141b27', bg2: '#05070c', accent: '#38bdf8', accent2: '#818cf8', mode: 'lines' });

/* ───────────────────────────── Headset ───────────────────────────── */

function headset({ name, title, theme = 'dark', accent = '#3b82f6', accent2 = '#22d3ee' }) {
  const dark = theme === 'dark';
  const shell = dark ? 'url(#bodyGrad)' : 'url(#whiteGrad)';
  const trim = dark ? '#202a38' : '#d7dee9';
  const inner = `
  <ellipse cx="600" cy="748" rx="300" ry="42" fill="#000" opacity=".6" filter="url(#blur14)"/>
  <ellipse cx="600" cy="600" rx="280" ry="190" fill="${accent}" opacity=".24" filter="url(#blur32)"/>
  <g transform="rotate(-6 600 460)">
    <g filter="url(#shadow)">
      <path d="M348 520 C 322 218 498 128 600 128 C 702 128 878 218 852 520" fill="none" stroke="${trim}" stroke-width="54" stroke-linecap="round"/>
      <path d="M348 520 C 322 218 498 128 600 128 C 702 128 878 218 852 520" fill="none" stroke="url(#bandGrad)" stroke-width="34" stroke-linecap="round"/>
      <path d="M414 346 C 448 246 528 206 600 206 C 672 206 752 246 786 346" fill="none" stroke="${dark ? '#0e131b' : '#aeb9c9'}" stroke-width="18" stroke-linecap="round"/>
      <g>
        <rect x="272" y="434" width="166" height="252" rx="76" fill="${shell}" stroke="#000" stroke-opacity=".3" stroke-width="3"/>
        <rect x="290" y="458" width="130" height="204" rx="62" fill="${trim}"/>
        <rect x="304" y="478" width="102" height="164" rx="51" fill="url(#cushionGrad)"/>
        <ellipse cx="355" cy="560" rx="42" ry="68" fill="none" stroke="${accent}" stroke-width="5" opacity=".85"/>
        <ellipse cx="355" cy="560" rx="22" ry="38" fill="none" stroke="${accent2}" stroke-width="3" opacity=".7"/>
        <circle cx="938" cy="560" r="98" fill="${accent}" opacity=".3" filter="url(#blur14)"/>
      </g>
      <g>
        <rect x="762" y="434" width="166" height="252" rx="76" fill="${shell}" stroke="#000" stroke-opacity=".3" stroke-width="3"/>
        <rect x="780" y="458" width="130" height="204" rx="62" fill="${trim}"/>
        <rect x="794" y="478" width="102" height="164" rx="51" fill="url(#cushionGrad)"/>
        <ellipse cx="845" cy="560" rx="42" ry="68" fill="none" stroke="${accent}" stroke-width="5" opacity=".85"/>
        <ellipse cx="845" cy="560" rx="22" ry="38" fill="none" stroke="${accent2}" stroke-width="3" opacity=".7"/>
        <circle cx="845" cy="560" r="14" fill="url(#dotGrad)"/>
      </g>
      <path d="M850 600 C 872 650 820 684 706 668" fill="none" stroke="${trim}" stroke-width="22" stroke-linecap="round"/>
      <path d="M850 600 C 865 642 826 674 730 668" fill="none" stroke="${accent}" stroke-width="4" stroke-linecap="round" opacity=".8"/>
      <rect x="630" y="648" width="92" height="40" rx="20" fill="${shell}" stroke="#000" stroke-opacity=".3" stroke-width="2" transform="rotate(8 676 668)"/>
      <path d="M100 100 H 104" stroke="${accent}"/>
      <text x="600" y="264" text-anchor="middle" font-family="'Space Grotesk',Arial,sans-serif" font-size="17" font-weight="700" fill="${dark ? '#93a7c4' : '#4b5563'}" letter-spacing="5">${esc(title).toUpperCase()}</text>
      <rect x="490" y="300" width="220" height="16" rx="8" fill="${accent}" opacity=".85"/>
    </g>
  </g>
  <g opacity=".8"><circle cx="170" cy="330" r="3.5" fill="${accent2}"/><circle cx="1040" cy="250" r="2.5" fill="#fff"/></g>`;
  const svg = frame(inner, {
    accent,
    glow: accent,
    defs: `
    <linearGradient id="bodyGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3a4658"/><stop offset=".5" stop-color="#1a212c"/><stop offset="1" stop-color="#0b0f15"/></linearGradient>
    <linearGradient id="whiteGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".5" stop-color="#e8edf5"/><stop offset="1" stop-color="#b8c2d2"/></linearGradient>
    <linearGradient id="bandGrad" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${trim}"/><stop offset=".5" stop-color="${dark ? '#3d4a5d' : '#f6f8fb'}"/><stop offset="1" stop-color="${trim}"/></linearGradient>
    <linearGradient id="cushionGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${dark ? '#1b222d' : '#eef2f8'}"/><stop offset="1" stop-color="${dark ? '#070a0f' : '#c5cedc'}"/></linearGradient>
    <linearGradient id="dotGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${accent2}"/><stop offset="1" stop-color="${accent}"/></linearGradient>`,
  });
  writeProduct(name, svg, '310 370 420 380', '720 390 360 340');
}

headset({ name: 'headset-aero', title: 'Aero Wireless Pro', theme: 'dark', accent: '#3b82f6', accent2: '#22d3ee' });

/* ───────────────────────────── Controller ───────────────────────────── */

function controller({ name, title, accent = '#3b82f6', accent2 = '#22d3ee' }) {
  const inner = `
  <ellipse cx="600" cy="694" rx="330" ry="46" fill="#000" opacity=".62" filter="url(#blur14)"/>
  <ellipse cx="600" cy="620" rx="290" ry="110" fill="${accent}" opacity=".34" filter="url(#blur32)"/>
  <g transform="rotate(-7 600 470)">
    <g filter="url(#shadow)">
      <rect x="388" y="298" width="170" height="62" rx="26" fill="#1b222d" stroke="#000" stroke-opacity=".4"/>
      <rect x="642" y="298" width="170" height="62" rx="26" fill="#1b222d" stroke="#000" stroke-opacity=".4"/>
      <rect x="376" y="290" width="168" height="34" rx="15" fill="${accent}"/>
      <rect x="656" y="290" width="168" height="34" rx="15" fill="${accent}"/>
      <path d="M360 400 C 392 328 468 344 600 352 C 732 344 808 328 840 400 C 884 494 868 638 792 644 C 738 648 706 584 646 558 H 554 C 494 584 462 648 408 644 C 332 638 316 494 360 400 Z" fill="url(#ctrlGrad)" stroke="url(#ctrlEdge)" stroke-width="4"/>
      <path d="M412 618 C 392 540 382 486 360 400 C 392 328 468 344 600 352 C 732 344 808 328 840 400 C 818 486 808 540 788 618 C 742 632 706 580 646 558 H 554 C 494 580 458 632 412 618 Z" fill="#fff" fill-opacity=".035"/>
      <path d="M366 404 C 400 350 476 356 600 364" fill="none" stroke="#fff" stroke-opacity=".25" stroke-width="3" stroke-linecap="round"/>
      <g transform="translate(456 448)">
        <rect x="-17" y="-48" width="34" height="96" rx="9" fill="#1e2632" stroke="#000" stroke-opacity=".45"/>
        <rect x="-48" y="-17" width="96" height="34" rx="9" fill="#1e2632" stroke="#000" stroke-opacity=".45"/>
        <circle r="9" fill="#4b5a70"/>
      </g>
      <g transform="translate(464 564)">
        <circle r="56" fill="#141a23" stroke="#000" stroke-opacity=".5" stroke-width="3"/>
        <circle r="44" fill="none" stroke="${accent}" stroke-width="4" opacity=".85"/>
        <circle r="34" fill="url(#stickGrad)"/>
        <circle r="20" fill="#2c3747" stroke="#000" stroke-opacity=".4"/>
      </g>
      <g transform="translate(738 562)">
        <circle r="56" fill="#141a23" stroke="#000" stroke-opacity=".5" stroke-width="3"/>
        <circle r="44" fill="none" stroke="${accent2}" stroke-width="4" opacity=".85"/>
        <circle r="34" fill="url(#stickGrad)"/>
        <circle r="20" fill="#2c3747" stroke="#000" stroke-opacity=".4"/>
      </g>
      <g transform="translate(732 436)">
        <circle cx="0" cy="-42" r="21" fill="${accent}"/><circle cx="42" cy="0" r="21" fill="${accent2}"/><circle cx="0" cy="42" r="21" fill="#22c55e"/><circle cx="-42" cy="0" r="21" fill="#f43f5e"/>
        <text x="0" y="-35" text-anchor="middle" font-family="Inter,Arial,sans-serif" font-size="19" font-weight="800" fill="#fff">Y</text>
        <text x="42" y="7" text-anchor="middle" font-family="Inter,Arial,sans-serif" font-size="19" font-weight="800" fill="#04121d">B</text>
        <text x="0" y="49" text-anchor="middle" font-family="Inter,Arial,sans-serif" font-size="19" font-weight="800" fill="#fff">A</text>
        <text x="-42" y="7" text-anchor="middle" font-family="Inter,Arial,sans-serif" font-size="19" font-weight="800" fill="#fff">X</text>
      </g>
      <circle cx="562" cy="478" r="12" fill="#1a212c" stroke="#000" stroke-opacity=".4"/><circle cx="598" cy="478" r="12" fill="#1a212c" stroke="#000" stroke-opacity=".4"/>
      <circle cx="580" cy="504" r="15" fill="url(#stickGrad)"/>
      <path d="M424 390 C 470 382 530 384 572 396" fill="none" stroke="${accent}" stroke-width="5" stroke-linecap="round" opacity=".9"/>
      <path d="M776 390 C 730 382 670 384 628 396" fill="none" stroke="${accent2}" stroke-width="5" stroke-linecap="round" opacity=".9"/>
      <text x="600" y="540" text-anchor="middle" font-family="'Space Grotesk',Arial,sans-serif" font-size="15" font-weight="700" fill="#9fb2cc" letter-spacing="5">${esc(title).toUpperCase()}</text>
      <rect x="500" y="612" width="200" height="7" rx="3.5" fill="${accent}" opacity=".8"/>
    </g>
  </g>
  <g opacity=".8"><circle cx="210" cy="260" r="3" fill="${accent2}"/><circle cx="1000" cy="690" r="2.5" fill="#fff"/></g>`;
  const svg = frame(inner, {
    accent,
    glow: accent,
    defs: `
    <linearGradient id="ctrlGrad" x1="0" y1="0" x2="0.8" y2="1"><stop offset="0" stop-color="#3a4659"/><stop offset=".45" stop-color="#1a212c"/><stop offset="1" stop-color="#090d13"/></linearGradient>
    <linearGradient id="ctrlEdge" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".38"/><stop offset=".5" stop-color="#fff" stop-opacity=".06"/><stop offset="1" stop-color="#000" stop-opacity=".5"/></linearGradient>
    <radialGradient id="stickGrad" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="#5a6a82"/><stop offset=".55" stop-color="#232d3c"/><stop offset="1" stop-color="#0d121a"/></radialGradient>`,
  });
  writeProduct(name, svg, '340 290 520 390', '650 360 360 320');
}

controller({ name: 'controller-glide', title: 'Glide Pro', accent: '#3b82f6', accent2: '#22d3ee' });

/* ───────────────────────────── Cable ───────────────────────────── */

function cable({ name, title, color = '#2a3444', highlight = '#66758c', accent = '#3b82f6', accent2 = '#22d3ee' }) {
  const loops = Array.from({ length: 9 }, (_, i) => {
    const x = 330 + i * 62;
    const rot = -16 + Math.sin(i * 1.1) * 10;
    return `<g transform="translate(${x} ${470 + Math.sin(i * 0.9) * 44}) rotate(${rot})">
      <ellipse rx="58" ry="104" fill="none" stroke="#000" stroke-opacity=".35" stroke-width="24"/>
      <ellipse rx="58" ry="104" fill="none" stroke="${color}" stroke-width="18"/>
      <path d="M-52 -70 C -66 -20 -66 20 -52 70" fill="none" stroke="${highlight}" stroke-width="5" stroke-linecap="round" opacity=".75"/>
    </g>`;
  }).join('');
  const inner = `
  <ellipse cx="600" cy="740" rx="420" ry="48" fill="#000" opacity=".6" filter="url(#blur14)"/>
  <ellipse cx="600" cy="590" rx="330" ry="120" fill="${accent}" opacity=".26" filter="url(#blur32)"/>
  <g filter="url(#shadow)">
    <path d="M238 474 C 282 454 310 468 330 486" fill="none" stroke="${color}" stroke-width="18" stroke-linecap="round"/>
    <path d="M870 486 C 902 468 930 456 962 478" fill="none" stroke="${color}" stroke-width="18" stroke-linecap="round"/>
    ${loops}
    <g transform="translate(196 458) rotate(-32)">
      <rect x="-104" y="-35" width="150" height="70" rx="20" fill="${color}" stroke="#000" stroke-opacity=".35" stroke-width="2"/>
      <rect x="-100" y="-26" width="90" height="52" rx="12" fill="url(#shade)"/>
      <rect x="36" y="-21" width="62" height="42" rx="14" fill="url(#metal)"/>
      <rect x="46" y="-20" width="10" height="40" rx="4" fill="#0b0f15" opacity=".55"/>
      <rect x="48" y="-17" width="6" height="34" rx="3" fill="#cfd8e6" opacity=".45"/>
      <circle cx="-70" cy="0" r="7" fill="${accent}"/>
    </g>
    <g transform="translate(1004 466) rotate(148)">
      <rect x="-104" y="-35" width="150" height="70" rx="20" fill="${color}" stroke="#000" stroke-opacity=".35" stroke-width="2"/>
      <rect x="-100" y="-26" width="90" height="52" rx="12" fill="url(#shade)"/>
      <rect x="36" y="-21" width="62" height="42" rx="14" fill="url(#metal)"/>
      <rect x="46" y="-20" width="10" height="40" rx="4" fill="#0b0f15" opacity=".55"/>
      <rect x="48" y="-17" width="6" height="34" rx="3" fill="#cfd8e6" opacity=".45"/>
      <circle cx="-70" cy="0" r="7" fill="${accent2}"/>
    </g>
    <rect x="566" y="366" width="68" height="64" rx="16" fill="${accent}" opacity=".92"/>
    <path d="M584 386 L 600 398 L 616 386 M600 398 V 418" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
  </g>
  <text x="600" y="806" text-anchor="middle" font-family="'Space Grotesk',Arial,sans-serif" font-size="21" font-weight="600" fill="#dbe7f8" letter-spacing="4">${esc(title).toUpperCase()}</text>
  <g opacity=".8"><circle cx="170" cy="220" r="3" fill="${accent2}"/><circle cx="1035" cy="700" r="2.5" fill="#fff"/></g>`;
  const svg = frame(inner, {
    accent,
    glow: accent,
    defs: `<linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".5" stop-color="#fff" stop-opacity=".02"/><stop offset="1" stop-color="#000" stop-opacity=".3"/></linearGradient>`,
  });
  writeProduct(name, svg, '200 300 620 470', '300 320 470 430');
}

cable({ name: 'cable-flux', title: 'Flux Coiled USB-C', color: '#242c39', highlight: '#6b7a92', accent: '#3b82f6', accent2: '#22d3ee' });

console.log('Physical products written');

/* ───────────────────────────── Category hero art ───────────────────────────── */

function categoryStreaming() {
  const inner = `
  <ellipse cx="600" cy="470" rx="540" ry="380" fill="#3b82f6" opacity=".22" filter="url(#blur32)"/>
  <g transform="translate(0 -30)">
    <g transform="translate(290 470) rotate(-20) translate(-560 -450)" filter="url(#shadow)">
      <rect x="330" y="240" width="640" height="410" rx="34" fill="url(#g1)"/>
      <rect x="330" y="240" width="640" height="410" rx="34" fill="url(#sheen)"/>
      <circle cx="870" cy="310" r="150" fill="none" stroke="#fff" stroke-opacity=".14" stroke-width="3"/>
      <circle cx="870" cy="310" r="96" fill="none" stroke="#fff" stroke-opacity=".12" stroke-width="3"/>
      <text x="390" y="380" font-family="'Space Grotesk',Arial,sans-serif" font-size="58" font-weight="700" fill="#fff">NETFLIX</text>
      <text x="392" y="420" font-family="Inter,Arial,sans-serif" font-size="15" font-weight="600" fill="#fff" fill-opacity=".7" letter-spacing="4">GESCHENKKARTE</text>
      <rect x="392" y="520" width="70" height="54" rx="10" fill="url(#metal)"/>
      <text x="392" y="620" font-family="'Space Grotesk',Arial,sans-serif" font-size="24" font-weight="600" fill="#fff">Digitaler Code</text>
    </g>
    <g transform="translate(620 430) rotate(6) translate(-500 -400)" filter="url(#shadow)">
      <rect x="220" y="200" width="600" height="390" rx="34" fill="url(#g2)"/>
      <rect x="220" y="200" width="600" height="390" rx="34" fill="url(#sheen)"/>
      <path d="M220 520 C 340 380 460 600 580 440 S 760 380 840 460 V 590 H 220 Z" fill="#fff" fill-opacity=".08"/>
      <g transform="translate(292 272)"><circle r="58" fill="#fff" fill-opacity=".16"/><path d="M-17 -26 L 26 0 L -17 26 Z" fill="#fff"/></g>
      <text x="372" y="296" font-family="'Space Grotesk',Arial,sans-serif" font-size="50" font-weight="700" fill="#fff">Spotify</text>
      <text x="294" y="530" font-family="Space Grotesk,Arial,sans-serif" font-size="24" font-weight="600" fill="#fff">Premium · 3 Monate</text>
    </g>
    <g transform="translate(940 770) rotate(-5) translate(-500 -400)" filter="url(#shadow)">
      <rect x="160" y="250" width="640" height="400" rx="34" fill="url(#g3)"/>
      <rect x="160" y="250" width="640" height="400" rx="34" fill="url(#sheen)"/>
      <circle cx="700" cy="350" r="160" fill="none" stroke="#fff" stroke-opacity=".14" stroke-width="3"/>
      <path d="M250 400 L 310 360 L 370 400 L 310 440 Z" fill="none" stroke="#fff" stroke-width="9" stroke-linejoin="round"/>
      <text x="400" y="422" font-family="'Space Grotesk',Arial,sans-serif" font-size="48" font-weight="700" fill="#fff">PlayStation</text>
      <text x="252" y="570" font-family="Space Grotesk,Arial,sans-serif" font-size="24" font-weight="600" fill="#fff">Plus Extra</text>
    </g>
  </g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900" viewBox="0 0 1200 900">
  ${defsCommon('#4f8cff', '#3b82f6')}
  <defs>
    <linearGradient id="g1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e50914"/><stop offset="1" stop-color="#3d0509"/></linearGradient>
    <linearGradient id="g2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1ed760"/><stop offset="1" stop-color="#075e2c"/></linearGradient>
    <linearGradient id="g3" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0b5fd6"/><stop offset="1" stop-color="#04173d"/></linearGradient>
  </defs>
  <rect width="1200" height="900" fill="url(#bg)"/><rect width="1200" height="900" fill="url(#grid)" opacity=".6"/>
  ${inner}
  <rect width="1200" height="900" fill="url(#vignette)"/>
  </svg>`;
}

function categoryGaming() {
  const inner = `
  <ellipse cx="600" cy="460" rx="540" ry="380" fill="#0ea5e9" opacity=".2" filter="url(#blur32)"/>
  <g transform="translate(600 430) rotate(-9) skewX(-18) translate(-600 -430)" filter="url(#shadow)">
    <rect x="252" y="150" width="700" height="320" rx="28" fill="url(#gpad)"/>
    <rect x="252" y="150" width="700" height="320" rx="28" fill="none" stroke="#38bdf8" stroke-width="4" stroke-opacity=".8"/>
    <rect x="268" y="166" width="668" height="288" rx="18" fill="none" stroke="#fff" stroke-opacity=".25" stroke-width="2" stroke-dasharray="10 8"/>
    <path d="M252 390 C 340 280 450 440 560 320 S 790 280 952 380 V 470 H 252 Z" fill="#38bdf8" fill-opacity=".12"/>
    <text x="602" y="310" text-anchor="middle" font-family="'Space Grotesk',Arial,sans-serif" font-size="82" font-weight="700" fill="#e8f3ff" letter-spacing="-2">GAMING</text>
    <text x="602" y="354" text-anchor="middle" font-family="Inter,Arial,sans-serif" font-size="17" font-weight="700" fill="#7dd3fc" letter-spacing="8">PERIPHERALS · GEAR</text>
  </g>
  <g transform="translate(175 520) rotate(-12)" filter="url(#shadow)">
    <rect x="0" y="10" width="360" height="260" rx="26" fill="#131b28" stroke="#38bdf8" stroke-opacity=".65" stroke-width="3"/>
    ${Array.from({ length: 4 }, (_, r) => Array.from({ length: 8 }, (_, c) => `<rect x="${22 + c * 41}" y="${32 + r * 54}" width="34" height="43" rx="7" fill="${r === 0 && c === 0 ? 'url(#kacc)' : '#2b3749'}" stroke="#000" stroke-opacity=".3"/>`).join('')).join('')}
    <ellipse cx="180" cy="244" rx="120" ry="14" fill="#0ea5e9" opacity=".55" filter="url(#blur6)"/>
  </g>
  <g transform="translate(850 500) rotate(16)" filter="url(#shadow)">
    <path d="M90 30 C 150 30 178 80 184 160 L 190 270 C 194 350 156 400 90 400 C 24 400 -14 350 -10 270 L -4 160 C 2 80 30 30 90 30 Z" fill="url(#mgrad)" stroke="#93c5fd" stroke-opacity=".5" stroke-width="3"/>
    <path d="M90 30 V 170 M20 170 C 50 190 130 190 160 170" fill="none" stroke="#000" stroke-opacity=".45" stroke-width="3"/>
    <rect x="76" y="64" width="28" height="64" rx="14" fill="#0f172a" stroke="#38bdf8" stroke-width="3"/>
    <path d="M50 250 L 90 290 L 130 250 L 90 210 Z" fill="#38bdf8" opacity=".85"/>
    <ellipse cx="90" cy="420" rx="100" ry="24" fill="#0ea5e9" opacity=".35" filter="url(#blur14)"/>
  </g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900" viewBox="0 0 1200 900">
  ${defsCommon('#38bdf8', '#0ea5e9')}
  <defs>
    <linearGradient id="gpad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#16253d"/><stop offset="1" stop-color="#060b14"/></linearGradient>
    <linearGradient id="kacc" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#38bdf8"/><stop offset="1" stop-color="#6366f1"/></linearGradient>
    <linearGradient id="mgrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#334155"/><stop offset=".5" stop-color="#111827"/><stop offset="1" stop-color="#030712"/></linearGradient>
  </defs>
  <rect width="1200" height="900" fill="url(#bg)"/><rect width="1200" height="900" fill="url(#grid)" opacity=".6"/>
  ${inner}
  <rect width="1200" height="900" fill="url(#vignette)"/>
  </svg>`;
}

fs.writeFileSync(path.join(OUT_C, 'streaming.svg'), categoryStreaming());
fs.writeFileSync(path.join(OUT_C, 'gaming.svg'), categoryGaming());
fs.writeFileSync(
  path.join(OUT_P, 'placeholder.svg'),
  frame(`<g filter="url(#shadow)"><rect x="340" y="300" width="520" height="320" rx="36" fill="#121a27" stroke="#3b82f6" stroke-opacity=".5" stroke-width="3"/><path d="M520 380 L 700 460 L 520 540 Z" fill="#3b82f6"/></g>`),
);
console.log('Category art & placeholder written');

export { frame, cropSvg, writeProduct, esc, fs, path, OUT_P, OUT_C };
