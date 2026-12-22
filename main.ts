// The Cat Clearly Did Not Knock Over That Mug
//
// One square, wordless picture, drawn deterministically with shapes only
// (Node standard library, hand-rolled PNG encoder). The gag is staged for
// a thumbnail read: a large orange tabby sits bolt upright at a kitchen
// table, halo overhead, eyes rolled innocently up and away, lips pursed
// in a whistle — while a tipped mug, a spreading coffee puddle, a drip
// falling off the table edge and a trail of coffee paw prints all lead
// straight back to its still-raised paw.

import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";

const W = 1024;
const H = 1024;
const px = new Uint8Array(W * H * 4);
type Color = [number, number, number];

const C = {
  ink: [43, 32, 38] as Color,
  wallTop: [252, 226, 183] as Color,
  wallLow: [244, 199, 148] as Color,
  tile: [238, 186, 138] as Color,
  windowFrame: [120, 84, 62] as Color,
  sky: [170, 216, 238] as Color,
  sun: [255, 214, 92] as Color,
  leaf: [96, 168, 104] as Color,
  leafDark: [62, 128, 78] as Color,
  tableTop: [172, 112, 72] as Color,
  tableEdge: [128, 78, 50] as Color,
  tableFront: [104, 62, 42] as Color,
  woodLine: [146, 90, 58] as Color,
  cat: [246, 166, 84] as Color,
  catDark: [214, 122, 50] as Color,
  catCream: [253, 231, 196] as Color,
  pink: [244, 150, 158] as Color,
  nose: [222, 104, 116] as Color,
  white: [255, 255, 255] as Color,
  halo: [255, 205, 64] as Color,
  mug: [62, 150, 178] as Color,
  mugDark: [40, 112, 140] as Color,
  mugLight: [132, 204, 224] as Color,
  coffee: [92, 52, 30] as Color,
  coffeeDark: [64, 34, 20] as Color,
  coffeeLight: [140, 88, 52] as Color,
  red: [216, 84, 80] as Color,
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
function mix(a: Color, b: Color, t: number): Color {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}
function setPx(x: number, y: number, color: Color, alpha = 1): void {
  const xi = Math.round(x);
  const yi = Math.round(y);
  if (xi < 0 || xi >= W || yi < 0 || yi >= H) return;
  const i = (yi * W + xi) * 4;
  const a = clamp(alpha, 0, 1);
  px[i] = Math.round(px[i] * (1 - a) + color[0] * a);
  px[i + 1] = Math.round(px[i + 1] * (1 - a) + color[1] * a);
  px[i + 2] = Math.round(px[i + 2] * (1 - a) + color[2] * a);
  px[i + 3] = 255;
}
function rect(x: number, y: number, w: number, h: number, color: Color, alpha = 1): void {
  for (let yy = Math.floor(y); yy < y + h; yy++)
    for (let xx = Math.floor(x); xx < x + w; xx++) setPx(xx, yy, color, alpha);
}
function ellipse(cx: number, cy: number, rx: number, ry: number, color: Color, alpha = 1): void {
  for (let y = Math.floor(cy - ry); y <= cy + ry; y++)
    for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      if (dx * dx + dy * dy <= 1) setPx(x, y, color, alpha);
    }
}
function circle(cx: number, cy: number, r: number, color: Color, alpha = 1): void {
  ellipse(cx, cy, r, r, color, alpha);
}
/** Ellipse with a bold ink outline, for the main actors. */
function outlinedEllipse(cx: number, cy: number, rx: number, ry: number, color: Color, outline = 7): void {
  ellipse(cx, cy, rx + outline, ry + outline, C.ink);
  ellipse(cx, cy, rx, ry, color);
}
function line(x0: number, y0: number, x1: number, y1: number, width: number, color: Color, alpha = 1): void {
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
  for (let i = 0; i <= steps; i++)
    circle(x0 + (x1 - x0) * (i / steps), y0 + (y1 - y0) * (i / steps), width / 2, color, alpha);
}
function polygon(points: Array<[number, number]>, color: Color, alpha = 1): void {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  for (let y = Math.floor(Math.min(...ys)); y <= Math.max(...ys); y++)
    for (let x = Math.floor(Math.min(...xs)); x <= Math.max(...xs); x++) {
      let inside = false;
      for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const [xi, yi] = points[i];
        const [xj, yj] = points[j];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)
          inside = !inside;
      }
      if (inside) setPx(x, y, color, alpha);
    }
}
function arc(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, width: number, color: Color, alpha = 1): void {
  const steps = Math.max(8, Math.ceil(Math.abs(a1 - a0) * Math.max(rx, ry)));
  for (let i = 0; i <= steps; i++) {
    const a = a0 + (a1 - a0) * (i / steps);
    circle(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, width / 2, color, alpha);
  }
}
/** One coffee paw print: a pad plus four toe beans, rotated by `rot`. */
function pawPrint(cx: number, cy: number, scale: number, rot: number, alpha: number): void {
  const place = (dx: number, dy: number, r: number) => {
    const x = cx + (dx * Math.cos(rot) - dy * Math.sin(rot)) * scale;
    const y = cy + (dx * Math.sin(rot) + dy * Math.cos(rot)) * scale;
    ellipse(x, y, r * scale, r * 0.78 * scale, C.coffeeDark, alpha);
  };
  place(0, 6, 17);
  place(-24, -14, 8);
  place(-8, -22, 8);
  place(9, -22, 8);
  place(24, -13, 8);
}

// --- Kitchen backdrop ---------------------------------------------------------
for (let y = 0; y < 700; y++) rect(0, y, W, 1, mix(C.wallTop, C.wallLow, y / 700));
for (let x = 0; x <= W; x += 128) rect(x, 470, 3, 230, C.tile, 0.55);
for (let y = 470; y <= 700; y += 76) rect(0, y, W, 3, C.tile, 0.55);

// Window with morning sun, top right — nobody saw anything.
rect(688, 64, 272, 300, C.windowFrame);
rect(706, 82, 236, 264, C.sky);
circle(862, 158, 42, C.sun);
arc(862, 158, 58, 58, 0, Math.PI * 2, 6, C.sun, 0.7);
ellipse(770, 150, 52, 22, C.white, 0.9);
ellipse(806, 136, 40, 20, C.white, 0.9);
rect(816, 82, 10, 264, C.windowFrame);
rect(706, 206, 236, 10, C.windowFrame);
rect(672, 356, 304, 20, C.windowFrame);
// Plant on the sill, leaning away from the scene.
polygon([[724, 356], [786, 356], [774, 304], [736, 304]], C.red);
for (const [x, y, r] of [[730, 282, 26], [762, 262, 30], [792, 286, 24]] as Array<[number, number, number]>)
  circle(x, y, r, C.leaf);
circle(758, 276, 16, C.leafDark);

// Shelf with untouched jars, top left.
rect(56, 250, 300, 18, C.windowFrame);
for (const [x, w, h, col] of [
  [84, 54, 92, C.mugLight],
  [160, 66, 116, C.red],
  [248, 54, 84, C.leaf],
] as Array<[number, number, number, Color]>) {
  rect(x, 250 - h, w, h, col);
  rect(x - 4, 250 - h - 16, w + 8, 18, C.windowFrame);
  rect(x + 8, 250 - h + 12, 12, h - 28, C.white, 0.35);
}

// --- Table ---------------------------------------------------------------------
polygon([[0, 700], [W, 700], [W, 880], [0, 880]], C.tableTop);
for (let i = 0; i < 6; i++) line(0, 726 + i * 28, W, 718 + i * 28, 4, C.woodLine, 0.5);
rect(0, 880, W, 26, C.tableEdge);
rect(0, 906, W, 118, C.tableFront);
for (let i = 0; i < 4; i++) rect(0, 932 + i * 26, W, 3, C.tableEdge, 0.6);

// Soft shadows under cat and mug.
ellipse(352, 852, 238, 40, C.ink, 0.18);
ellipse(772, 838, 210, 36, C.ink, 0.18);

// --- Coffee spill (under the mug, over the table) ------------------------------
ellipse(742, 824, 196, 44, C.coffeeDark);
ellipse(730, 816, 178, 38, C.coffee);
ellipse(668, 806, 96, 24, C.coffeeLight, 0.55);
ellipse(846, 832, 84, 20, C.coffee, 0.9);
for (const [x, y, r] of [[560, 806, 13], [596, 842, 9], [918, 798, 11], [950, 836, 8], [884, 764, 7]] as Array<[number, number, number]>)
  ellipse(x, y, r * 1.6, r * 0.6, C.coffee);
// Drip escaping over the front edge.
line(806, 852, 806, 936, 13, C.coffee);
ellipse(806, 952, 13, 19, C.coffee);
ellipse(802, 946, 5, 8, C.coffeeLight, 0.8);

// Paw prints: from the puddle, straight to the suspect.
pawPrint(612, 792, 0.9, -0.5, 0.85);
pawPrint(540, 824, 0.95, -0.2, 0.8);
pawPrint(476, 798, 0.9, 0.25, 0.75);

// --- The mug, freshly tipped ----------------------------------------------------
// Body lying on its side, mouth facing left toward the cat.
polygon([[648, 716], [852, 690], [878, 806], [676, 834]], C.ink);
polygon([[656, 722], [846, 698], [870, 800], [682, 826]], C.mug);
polygon([[656, 722], [846, 698], [854, 736], [664, 762]], C.mugLight, 0.75);
polygon([[682, 788], [864, 764], [870, 800], [682, 826]], C.mugDark, 0.85);
// Open mouth: dark coffee ellipse at the left end.
ellipse(666, 774, 30, 56, C.ink);
ellipse(666, 774, 23, 48, C.coffeeDark);
ellipse(660, 752, 10, 20, C.coffeeLight, 0.8);
// Handle, now pointing up like a surrender flag.
arc(872, 716, 58, 62, -Math.PI * 0.55, Math.PI * 0.62, 30, C.ink);
arc(872, 716, 58, 62, -Math.PI * 0.55, Math.PI * 0.62, 19, C.mug);
// A heart on the mug, because of course it was the favourite mug.
circle(748, 752, 17, C.white, 0.92);
circle(780, 752, 17, C.white, 0.92);
polygon([[733, 760], [795, 760], [764, 800]], C.white);
// Steam still rising from the spill.
for (const x of [700, 768, 832]) {
  arc(x, 656, 20, 34, Math.PI * 0.15, Math.PI * 1.15, 8, C.white, 0.65);
  arc(x + 6, 596, 16, 28, Math.PI * 1.1, Math.PI * 2.05, 7, C.white, 0.45);
}

// --- The cat, sitting calmly, innocent ------------------------------------------
// Tail curled around the far side, tip twitching.
arc(176, 782, 108, 66, Math.PI * 0.35, Math.PI * 1.55, 52, C.ink);
arc(176, 782, 108, 66, Math.PI * 0.35, Math.PI * 1.55, 40, C.cat);
for (const a of [0.7, 1.05, 1.4])
  line(176 + Math.cos(a) * 88, 782 + Math.sin(a) * 50, 176 + Math.cos(a) * 126, 782 + Math.sin(a) * 80, 13, C.catDark);
circle(104, 706, 27, C.ink);
circle(104, 706, 21, C.catCream);

// Body: a plump sitting loaf with a cream chest.
outlinedEllipse(356, 692, 178, 168, C.cat, 8);
ellipse(356, 724, 104, 122, C.catCream);
for (const [x, y] of [[222, 624], [214, 690], [492, 624], [500, 692]] as Array<[number, number]>)
  arc(x, y, 30, 44, Math.PI * 1.15, Math.PI * 1.85, 15, C.catDark, 0.85);
// Haunches and front paws planted neatly together.
outlinedEllipse(232, 806, 74, 52, C.cat, 7);
outlinedEllipse(486, 806, 74, 52, C.cat, 7);
outlinedEllipse(322, 836, 52, 30, C.catCream, 6);
outlinedEllipse(398, 836, 52, 30, C.catCream, 6);
for (const x of [306, 338, 382, 414]) line(x, 820, x, 848, 5, C.catDark);
// The right paw is still raised mid-push, dripping coffee. It was never here.
line(492, 668, 584, 724, 62, C.ink);
line(492, 668, 584, 724, 48, C.cat);
outlinedEllipse(600, 734, 44, 38, C.catCream, 6);
for (const [x, y] of [[578, 716], [602, 708], [624, 718]] as Array<[number, number]>)
  circle(x, y, 11, C.pink);
ellipse(600, 742, 17, 13, C.pink);
line(606, 766, 606, 796, 7, C.coffee);
ellipse(606, 806, 8, 12, C.coffee);

// Head, held high, looking anywhere but at the mug.
polygon([[238, 372], [272, 238], [352, 330]], C.ink);
polygon([[248, 358], [276, 262], [338, 328]], C.cat);
polygon([[266, 338], [282, 284], [320, 326]], C.pink);
polygon([[474, 372], [440, 238], [360, 330]], C.ink);
polygon([[464, 358], [436, 262], [374, 328]], C.cat);
polygon([[446, 338], [430, 284], [392, 326]], C.pink);
outlinedEllipse(356, 432, 158, 142, C.cat, 8);
ellipse(356, 492, 96, 74, C.catCream);
// Forehead stripes.
for (const [x, len] of [[316, 44], [356, 56], [396, 44]] as Array<[number, number]>)
  line(x, 306, x, 306 + len, 13, C.catDark);
for (const [x, y] of [[214, 452], [498, 452]] as Array<[number, number]>)
  arc(x, y, 26, 38, Math.PI * 1.2, Math.PI * 1.8, 12, C.catDark, 0.8);

// Innocent face: wide eyes rolled up-left, raised brows, whistling lips.
for (const cx of [292, 420]) {
  outlinedEllipse(cx, 428, 40, 46, C.white, 6);
  circle(cx - 16, 408, 19, C.ink); // pupils parked in the far corner
  circle(cx - 22, 400, 6, C.white);
  arc(cx, 362, 42, 24, Math.PI * 1.12, Math.PI * 1.88, 9, C.ink); // brows up
}
polygon([[340, 482], [372, 482], [356, 500]], C.nose);
ellipse(356, 528, 15, 19, C.ink); // the whistle
ellipse(356, 528, 8, 11, C.nose);
circle(250, 500, 24, C.pink, 0.55);
circle(462, 500, 24, C.pink, 0.55);
for (const s of [-1, 1]) {
  line(356 + s * 62, 486, 356 + s * 168, 466, 5, C.ink, 0.75);
  line(356 + s * 62, 504, 356 + s * 172, 508, 5, C.ink, 0.75);
  line(356 + s * 60, 520, 356 + s * 160, 546, 5, C.ink, 0.75);
}
// Whistle notes drifting up, casual as anything.
for (const [x, y, s] of [[452, 492, 1], [510, 430, 1.25], [560, 356, 1.5]] as Array<[number, number, number]>) {
  ellipse(x, y, 15 * s, 11 * s, C.ink);
  line(x + 13 * s, y - 2, x + 13 * s, y - 52 * s, 7 * s, C.ink);
  polygon(
    [[x + 13 * s, y - 52 * s], [x + 42 * s, y - 40 * s], [x + 13 * s, y - 24 * s]],
    C.ink,
  );
}
// The halo. Earned, obviously.
arc(356, 196, 104, 30, 0, Math.PI * 2, 17, C.halo);
arc(356, 196, 104, 30, Math.PI * 1.08, Math.PI * 1.72, 17, C.white, 0.65);

// Warm vignette.
for (let i = 0; i < 22; i++) {
  const t = i / 22;
  rect(0, i * 4, W, 4, C.ink, 0.1 * (1 - t));
  rect(0, H - (i + 1) * 4, W, 4, C.ink, 0.14 * (1 - t));
}

// --- PNG encoding (zlib + CRC32, standard library only) -----------------------
const crcTable = new Int32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c;
}
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++)
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, "ascii");
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  typeBuf.copy(out, 4);
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 8 + data.length);
  return out;
}
function encodePng(): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc(H * (1 + W * 4));
  for (let y = 0; y < H; y++) {
    const row = y * (1 + W * 4);
    raw[row] = 0;
    raw.set(px.subarray(y * W * 4, (y + 1) * W * 4), row + 1);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const outputDir =
  process.env.OUTPUT_DIR || process.env.MAKEFUN_OUTPUT_DIR || "/output";
fs.mkdirSync(outputDir, { recursive: true });
const outputPath = path.join(outputDir, "entry.png");
const png = encodePng();
if (png.length > 1048576) throw new Error(`entry.png is ${png.length} bytes, over 1 MiB`);
fs.writeFileSync(outputPath, png);
console.log(`Wrote ${outputPath} (${W}x${H}, ${png.length} bytes)`);
