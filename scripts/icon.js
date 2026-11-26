// The tab bar button's icon, a pixel sea chart rolled out between two rods, drawn cell by cell as
// Parrot draws its parrot and the suggestion box its box: 16 x 16 cells, written at 2 pixels a cell
// (shown at 16 points, sharp on a Retina screen).
//   bun scripts/make-icon.js
import { deflateSync } from "node:zlib";

export const PAL = {
  K: "#1c1719", // outline
  h: "#d9a066", // a rod's end, lit
  P: "#a8723c", // the rods
  p: "#6c4421", // a rod's end in shadow
  H: "#efe1c6", // the parchment
  B: "#2d6fe0", // the sea along the coast
  R: "#e0303f", // the X
  r: "#a81c31", // the route to it
};

export const CHART = [
  "................",
  ".KKKKKKKKKKKKKK.",
  "KhPPPPPPPPPPPPpK",
  ".KKKKKKKKKKKKKK.",
  "..KBBHHHHHHHHK..",
  "..KBBBHHHHRHRK..",
  "..KBBHHHHHHRHK..",
  "..KBHHHHHHRHRK..",
  "..KBBHHHHrHHHK..",
  "..KBBBHHHHHHHK..",
  "..KBBHHrHHHHHK..",
  "..KBBBrHHHHHHK..",
  ".KKKKKKKKKKKKKK.",
  "KhPPPPPPPPPPPPpK",
  ".KKKKKKKKKKKKKK.",
  "................",
];

export function grid() {
  return CHART.map((row) => [...row].map((cell) => (cell === "." ? null : cell)));
}

const rgb = (hex) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

// A grid as an RGBA PNG, each cell `scale` pixels wide, transparent where the grid is empty.
export function png(cells, scale) {
  const h = cells.length * scale, w = cells[0].length * scale, stride = w * 4 + 1;
  const rows = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = cells[Math.floor(y / scale)][Math.floor(x / scale)];
    if (!c) continue;
    const [r, g, b] = rgb(PAL[c]), i = y * stride + 1 + x * 4;
    rows[i] = r; rows[i + 1] = g; rows[i + 2] = b; rows[i + 3] = 255;
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(rows, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

export const SCALE = 2;

// Every icon file the mod needs, by name.
export function files() {
  return { "chart.png": png(grid(), SCALE) };
}
