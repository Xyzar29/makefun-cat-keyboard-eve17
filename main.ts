// Deny Everything: The Cat on the Keyboard
// One-frame procedural picture, Node stdlib only, deterministic.
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const W = 1024, H = 1024, SS = 2; // supersample 2x for anti-aliasing
const SW = W * SS, SH = H * SS;
const buf = new Float32Array(SW * SH * 3);

type C = [number, number, number];
const hex = (s: string): C => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
function mix(a: C, b: C, t: number): C { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }

function paint(x0: number, y0: number, x1: number, y1: number, fn: (x: number, y: number) => C | null) {
  const ix0 = Math.max(0, Math.floor(x0 * SS)), ix1 = Math.min(SW - 1, Math.ceil(x1 * SS));
  const iy0 = Math.max(0, Math.floor(y0 * SS)), iy1 = Math.min(SH - 1, Math.ceil(y1 * SS));
  for (let iy = iy0; iy <= iy1; iy++) for (let ix = ix0; ix <= ix1; ix++) {
    const c = fn((ix + 0.5) / SS, (iy + 0.5) / SS);
    if (!c) continue;
    const i = (iy * SW + ix) * 3;
    buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2];
  }
}
const rect = (x: number, y: number, w: number, h: number, c: C) =>
  paint(x, y, x + w, y + h, (px, py) => (px >= x && px < x + w && py >= y && py < y + h ? c : null));
function rrect(x: number, y: number, w: number, h: number, r: number, c: C | ((px: number, py: number) => C)) {
  paint(x, y, x + w, y + h, (px, py) => {
    const qx = Math.max(x + r, Math.min(px, x + w - r)), qy = Math.max(y + r, Math.min(py, y + h - r));
    return (px - qx) ** 2 + (py - qy) ** 2 <= r * r || (px >= x + r && px <= x + w - r && py >= y && py <= y + h) || (py >= y + r && py <= y + h - r && px >= x && px <= x + w)
      ? (typeof c === "function" ? c(px, py) : c) : null;
  });
}
const ell = (cx: number, cy: number, rx: number, ry: number, c: C | ((px: number, py: number) => C), rot = 0) => {
  const R = Math.max(rx, ry) + 2, cs = Math.cos(rot), sn = Math.sin(rot);
  paint(cx - R, cy - R, cx + R, cy + R, (px, py) => {
    const dx = px - cx, dy = py - cy, u = dx * cs + dy * sn, v = -dx * sn + dy * cs;
    return (u / rx) ** 2 + (v / ry) ** 2 <= 1 ? (typeof c === "function" ? c(px, py) : c) : null;
  });
};
const circ = (cx: number, cy: number, r: number, c: C) => ell(cx, cy, r, r, c);
function ring(cx: number, cy: number, rx: number, ry: number, thick: number, c: C, rot = 0) {
  const R = Math.max(rx, ry) + thick + 2, cs = Math.cos(rot), sn = Math.sin(rot);
  paint(cx - R, cy - R, cx + R, cy + R, (px, py) => {
    const dx = px - cx, dy = py - cy, u = dx * cs + dy * sn, v = -dx * sn + dy * cs;
    const d = Math.sqrt((u / rx) ** 2 + (v / ry) ** 2);
    return Math.abs(d - 1) * Math.min(rx, ry) <= thick / 2 ? c : null;
  });
}
function poly(pts: [number, number][], c: C | ((px: number, py: number) => C)) {
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  paint(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), (px, py) => {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside ? (typeof c === "function" ? c(px, py) : c) : null;
  });
}
function capsule(x1: number, y1: number, x2: number, y2: number, w: number, c: C) {
  const r = w / 2, dx = x2 - x1, dy = y2 - y1, L2 = dx * dx + dy * dy || 1;
  paint(Math.min(x1, x2) - r, Math.min(y1, y2) - r, Math.max(x1, x2) + r, Math.max(y1, y2) + r, (px, py) => {
    let t = ((px - x1) * dx + (py - y1) * dy) / L2; t = Math.max(0, Math.min(1, t));
    const qx = x1 + t * dx, qy = y1 + t * dy;
    return (px - qx) ** 2 + (py - qy) ** 2 <= r * r ? c : null;
  });
}
function arc(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, w: number, c: C) {
  const R = Math.max(rx, ry) + w;
  paint(cx - R, cy - R, cx + R, cy + R, (px, py) => {
    const u = (px - cx) / rx, v = (py - cy) / ry, d = Math.sqrt(u * u + v * v);
    let a = Math.atan2(v, u); if (a < 0) a += Math.PI * 2;
    let s = a0, e = a1; if (e < s) e += Math.PI * 2;
    const aa = a < s ? a + Math.PI * 2 : a;
    return Math.abs(d - 1) * Math.min(rx, ry) <= w / 2 && aa >= s && aa <= e ? c : null;
  });
}
// tiny 5x7 bitmap font for gibberish + key labels
const FONT: Record<string, string[]> = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"], S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"], F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01111"], H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"], K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"], Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001"], E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"], T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"], U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"], O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"], N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  ";": ["00000", "01100", "01100", "00000", "01100", "00100", "01000"], "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "?": ["01110", "10001", "00001", "00010", "00100", "00000", "00100"], " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
};
function text(s: string, x: number, y: number, scale: number, c: C) {
  let cx = x;
  for (const ch of s.toUpperCase()) {
    const g = FONT[ch] || FONT[" "];
    for (let r = 0; r < 7; r++) for (let col = 0; col < 5; col++)
      if (g[r][col] === "1") rect(cx + col * scale, y + r * scale, scale, scale, c);
    cx += 6 * scale;
  }
  return cx - x;
}

// ---------- palette ----------
const NAVY = hex("#141b3d"), NAVY2 = hex("#232c5e"), BEZEL = hex("#10142e");
const SCREEN = hex("#9fe8ff"), SCREEN2 = hex("#3fa7d6"), INK = hex("#0b3a5c");
const ORANGE = hex("#f59a2e"), ORANGE_D = hex("#d97706"), ORANGE_L = hex("#ffb84d");
const CREAM = hex("#fff1d6"), PINK = hex("#ff8fab"), PINK_D = hex("#e75480");
const DARK = hex("#2b1608"), WHITE = hex("#ffffff"), GOLD = hex("#ffd23f");
const KEY = hex("#2e3566"), KEY_L = hex("#454f8f"), RED = hex("#ff4757");

// ---------- room + monitor glow ----------
for (let y = 0; y < H; y += 16) rect(0, y, W, 16, mix(NAVY2, NAVY, y / H));
ell(512, 330, 560, 380, hex("#27336e"));
ell(512, 330, 470, 310, hex("#2c3a7d"));
// monitor
rrect(56, 36, 912, 560, 36, BEZEL);
rrect(84, 62, 856, 508, 22, SCREEN2);
rrect(84, 62, 856, 330, 22, SCREEN);
rrect(84, 62, 856, 190, 22, hex("#c4f1ff"));
// screen top bar + sent dot
rrect(84, 62, 856, 54, 22, hex("#dff7ff"));
circ(128, 89, 13, RED); circ(168, 89, 13, GOLD); circ(208, 89, 13, hex("#2ed573"));
text("SENT!", 742, 74, 5, RED);
// gibberish rows (chunky, readable at thumbnail)
const rowsL = ["ASDF;", "QWER!", "ASDF;", "JKL;;"];
const rowsR = ["JKL;;", "UIOP!", ";;;;!", "ASDF;"];
rowsL.forEach((r, i) => text(r, 112, 142 + i * 66, 7, i % 2 ? hex("#ffffff") : INK));
rowsR.forEach((r, i) => text(r, 724, 142 + i * 66, 7, i % 2 ? INK : hex("#ffffff")));
rect(112, 142 + 4 * 66, 34, 48, INK);

// (tail tucked behind the keyboard, out of the gag's way)

// ---------- ears ----------
poly([[238, 300], [196, 96], [420, 196]], ORANGE_D);          // left ear (slightly back)
poly([[262, 272], [238, 150], [378, 212]], PINK);
poly([[786, 300], [828, 96], [604, 196]], ORANGE_D);          // right ear
poly([[762, 272], [786, 150], [646, 212]], PINK);

// ---------- body ----------
ell(512, 800, 360, 300, ORANGE);
ell(512, 830, 215, 235, CREAM); // chest

// ---------- head (huge) ----------
ell(512, 452, 348, 302, ORANGE);
ell(512, 392, 320, 252, ORANGE_L);
// cheek fluff
poly([[176, 520], [96, 580], [196, 620]], ORANGE);
poly([[848, 520], [928, 580], [828, 620]], ORANGE);
// forehead stripes
for (const [x, len] of [[420, 74], [512, 92], [604, 74]] as const)
  capsule(x, 196, x + (x - 512) * 0.12, 196 + len, 30, ORANGE_D);
// cheek stripes
capsule(196, 470, 292, 492, 24, ORANGE_D);
capsule(828, 470, 732, 492, 24, ORANGE_D);

// ---------- halo, tilted (the denial) ----------
ring(512, 104, 148, 38, 20, hex("#b8860b"), -0.2);
ring(512, 99, 148, 38, 14, GOLD, -0.2);

// ---------- face: innocent, caught ----------
ell(512, 600, 205, 140, CREAM); // muzzle
// raised brows (worried innocence)
arc(372, 356, 92, 62, Math.PI * 1.12, Math.PI * 1.88, 17, DARK);
arc(652, 356, 92, 62, Math.PI * 1.12, Math.PI * 1.88, 17, DARK);
// huge wide eyes, pupils slid sideways (looking away = denying)
for (const ex of [372, 652]) {
  ell(ex, 448, 96, 112, WHITE);
  ell(ex - 34, 430, 40, 56, hex("#1d7a4f"));       // iris, slid left
  ell(ex - 34, 430, 21, 38, DARK);                  // pupil
  circ(ex - 48, 406, 13, WHITE);                    // sparkle
  circ(ex - 18, 452, 6, WHITE);
}
// nose + tiny "o" mouth
poly([[478, 572], [546, 572], [512, 606]], PINK_D);
ell(512, 646, 30, 36, hex("#7a2e1d"));
ell(512, 640, 19, 24, hex("#4a1a10"));
// blush
ell(282, 590, 52, 28, PINK); ell(742, 590, 52, 28, PINK);
// whiskers
for (const s of [-1, 1]) for (const [dy, tilt] of [[-26, -34], [4, 0], [34, 34]] as const)
  capsule(512 + s * 150, 596 + dy, 512 + s * 372, 596 + dy + tilt, 9, WHITE);
// sweat drop (caught!)
poly([[856, 300], [818, 386], [894, 386]], hex("#54c8ff"));
circ(856, 392, 38, hex("#54c8ff"));
circ(842, 380, 11, WHITE);
// popped keycap stuck on cheek
poly([[742, 636], [826, 612], [848, 692], [764, 718]], hex("#f5f6fa"));
poly([[756, 644], [814, 628], [830, 684], [772, 702]], KEY_L);
text("?", 782, 644, 5, WHITE);

// ---------- raised paw: "not me!" gesture (left) ----------
capsule(300, 820, 176, 640, 118, ORANGE);
ell(168, 586, 88, 104, ORANGE_L);
ell(168, 610, 46, 54, PINK);                       // main pad
for (const [tx, ty] of [[104, 500], [158, 478], [214, 492], [246, 536]] as const) {
  ell(tx, ty, 30, 40, ORANGE_L);
  ell(tx, ty + 6, 16, 22, PINK);                   // toe beans
}

// ---------- keyboard foreground: cat is sitting ON it ----------
poly([[0, 1024], [0, 820], [1024, 736], [1024, 1024]], hex("#161b3d"));
poly([[0, 1024], [0, 848], [1024, 764], [1024, 1024]], hex("#2a3163"));
// chunky light keys with letters, perspective rows
const keyRows: [number, number, number, string][] = [
  [782, 56, 112, "QWERTYUI"], [856, 64, 124, "ASDFGHJK"], [942, 72, 138, "ZXCVBNM;"],
];
keyRows.forEach(([ky, kh, kw, letters], r) => {
  for (let i = 0; i < 8; i++) {
    const kx = -24 + i * (kw + 14) + r * 30, yy = ky - i * 8;
    const glow = (r === 0 && i === 1) || (r === 1 && i === 4);
    rrect(kx, yy, kw, kh, 15, glow ? hex("#d9a400") : hex("#39427a"));
    rrect(kx + 7, yy + 5, kw - 14, kh - 16, 12, glow ? GOLD : hex("#e8ecff"));
    text(letters[i], kx + kw / 2 - 14, yy + kh / 2 - 20, 6, glow ? hex("#7a5200") : hex("#39427a"));
  }
});
// one hind leg + foot planted on the keys (sitting on it!)
capsule(330, 796, 268, 916, 108, ORANGE);
ell(252, 952, 100, 60, ORANGE_D);
ell(252, 942, 94, 54, ORANGE_L);
for (const tx of [182, 252, 322]) {
  ell(tx, 978, 36, 28, ORANGE_D);
  ell(tx, 972, 32, 24, ORANGE_L);
  capsule(tx, 982, tx, 998, 8, ORANGE_D);
}
// big red ENTER key, label clear of the paw
rrect(700, 852, 306, 150, 22, hex("#8e2418"));
rrect(712, 860, 282, 128, 18, RED);
text("ENTER", 762, 934, 7, WHITE);

// ---------- planted paw ON the ENTER key (foreground, right) ----------
capsule(676, 736, 800, 838, 126, ORANGE);
ell(812, 884, 112, 78, ORANGE_D);            // paw shadow/outline
ell(812, 874, 106, 72, ORANGE_L);
for (const [tx, ty] of [[730, 916], [798, 934], [866, 928], [922, 900]] as const) {
  ell(tx, ty, 38, 32, ORANGE_D);
  ell(tx, ty - 5, 34, 28, ORANGE_L);
  capsule(tx, ty + 8, tx, ty + 26, 8, ORANGE_D);
}
// impact starburst around the pressing paw only
for (const [sx, sy, ex2, ey2] of [[668, 856, 626, 836], [700, 796, 672, 756], [948, 800, 982, 766], [966, 876, 1006, 866]] as const)
  capsule(sx, sy, ex2, ey2, 14, GOLD);
// waving arcs beside the raised "not me" paw
arc(184, 580, 126, 140, Math.PI * 0.72, Math.PI * 1.28, 13, WHITE);
arc(184, 580, 156, 172, Math.PI * 0.78, Math.PI * 1.22, 11, hex("#9fe8ff"));

// ---------- downsample + PNG encode ----------
const raw = Buffer.alloc(H * (1 + W * 3));
for (let y = 0; y < H; y++) {
  raw[y * (1 + W * 3)] = 0;
  for (let x = 0; x < W; x++) {
    for (let ch = 0; ch < 3; ch++) {
      let s = 0;
      for (let dy = 0; dy < SS; dy++) for (let dx = 0; dx < SS; dx++)
        s += buf[((y * SS + dy) * SW + x * SS + dx) * 3 + ch];
      raw[y * (1 + W * 3) + 1 + x * 3 + ch] = Math.round(s / (SS * SS));
    }
  }
}
const crcTable = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
function crc32(b: Buffer): number { let c = -1; for (const byte of b) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8); return (c ^ -1) >>> 0; }
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8; ihdr[9] = 2; // 8-bit RGB
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);
const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "entry.png"), png);
console.log(`wrote ${join(outDir, "entry.png")} ${png.length} bytes`);
