// Isometric drawings that show an exact amount.
//
// A stack of 64 is a 4 × 4 × 4 cube, and a chest of 27 stacks is 3 × 3 × 3 of
// those, so 12 × 12 × 12. Whatever is left over is laid out block by block.

import { type Look } from "../engine/catalog";
import { pieces } from "../engine/format";

type Box = [x: number, y: number, z: number, dx: number, dy: number, dz: number];

const COS = Math.cos(Math.PI / 6);
const MOST_CHESTS = 9;
const GAP = 2;

function layOut(count: number, id: string): { boxes: Box[]; chestsDrawn: number; step: number } {
  const { chests, stacks, loose, size } = pieces(count, id);
  const [side, tall] = size === 64 ? [4, 4] : size === 16 ? [4, 1] : [1, 1];
  const boxes: Box[] = [];

  const chestsDrawn = Math.min(chests, MOST_CHESTS);
  const chestCols = Math.ceil(Math.sqrt(chestsDrawn));
  for (let i = 0; i < chestsDrawn; i++) {
    const pitch = side * 3 + GAP * 2;
    boxes.push([(i % chestCols) * pitch, Math.floor(i / chestCols) * pitch, 0, side * 3, side * 3, tall * 3]);
  }

  const left = chestCols * (side * 3 + GAP * 2);
  const slots = stacks + (loose ? 1 : 0);
  const cols = Math.ceil(Math.sqrt(slots));
  for (let i = 0; i < slots; i++) {
    const x = left + (i % cols) * (side + GAP);
    const y = Math.floor(i / cols) * (side + GAP);
    if (i < stacks) {
      boxes.push([x, y, 0, side, side, tall]);
      continue;
    }
    const layers = Math.floor(loose / 16);
    const rows = Math.floor((loose % 16) / 4);
    const last = loose % 4;
    if (layers) boxes.push([x, y, 0, 4, 4, layers]);
    // The top layer fills from the front, where nothing hides it.
    if (last) boxes.push([x, y + 3 - rows, layers, last, 1, 1]);
    if (rows) boxes.push([x, y + 4 - rows, layers, 4, rows, 1]);
  }
  return { boxes, chestsDrawn, step: side };
}

const f = (n: number) => n.toFixed(2);

function shade(hex: string, amount: number): string {
  const target = amount > 0 ? 255 : 0;
  const mixed = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16);
    return Math.round(c + (target - c) * Math.abs(amount));
  });
  return `rgb(${mixed.join(" ")})`;
}
const isDark = (hex: string) =>
  0.299 * parseInt(hex.slice(1, 3), 16) + 0.587 * parseInt(hex.slice(3, 5), 16) + 0.114 * parseInt(hex.slice(5, 7), 16) < 80;

let drawings = 0;

export interface Drawing {
  svg: string;
  chestsDrawn: number;
}

/** Draws an amount to fit a box of the given size, sitting on isometric paper. */
export function draw(count: number, id: string, look: Look, width: number, height: number, largest = 9, paper = true): Drawing {
  const { boxes, chestsDrawn, step } = layOut(count, id);
  const top = look.colours[0]!;
  const side = look.colours[1] ?? top;

  // Fit first, then draw at that size.
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const [x, y, z, dx, dy, dz] of boxes) {
    x0 = Math.min(x0, (x - y - dy) * COS);
    x1 = Math.max(x1, (x + dx - y) * COS);
    y0 = Math.min(y0, (x + y) / 2 - z - dz);
    y1 = Math.max(y1, (x + dx + y + dy) / 2 - z);
  }
  const u = Math.min(largest, width / (x1 - x0), height / (y1 - y0));
  const ox = width / 2 - ((x0 + x1) / 2) * u;
  const oy = height / 2 - ((y0 + y1) / 2) * u;
  const at = (x: number, y: number, z: number) => `${f(ox + (x - y) * COS * u)} ${f(oy + ((x + y) / 2 - z) * u)}`;

  const line = isDark(side) ? "rgb(255 255 255 / .3)" : "rgb(29 47 63 / .34)";
  const topLine = isDark(top) ? "rgb(255 255 255 / .3)" : "rgb(29 47 63 / .34)";
  const hatch = `hatch-${look.hatch}${isDark(side) ? "-light" : ""}`;
  const parts: string[] = [];
  const paperId = `paper-${++drawings}`;

  if (paper) {
    const w = 2 * step * COS * u;
    const h = step * u;
    parts.push(
      `<defs><pattern id="${paperId}" width="${f(w)}" height="${f(h)}" patternUnits="userSpaceOnUse" x="${f(ox)}" y="${f(oy)}">` +
        `<path class="paper" d="M0 0V${f(h)}M${f(w / 2)} 0V${f(h)}M0 0L${f(w)} ${f(h)}M0 ${f(h)}L${f(w)} 0"/></pattern></defs>` +
        `<rect x="${-width * 2}" y="${-height * 2}" width="${width * 5}" height="${height * 5}" fill="url(#${paperId})"/>`,
    );
  }

  for (const [x, y, z, dx, dy, dz] of boxes) {
    const [X, Y, Z] = [x + dx, y + dy, z + dz];
    const topFace = `M${at(x, y, Z)}L${at(X, y, Z)}L${at(X, Y, Z)}L${at(x, Y, Z)}z`;
    const leftFace = `M${at(x, Y, Z)}L${at(X, Y, Z)}L${at(X, Y, z)}L${at(x, Y, z)}z`;
    const rightFace = `M${at(X, y, Z)}L${at(X, Y, Z)}L${at(X, Y, z)}L${at(X, y, z)}z`;
    parts.push(
      `<path d="${topFace}" fill="${shade(top, 0.2)}"/>`,
      `<path d="${leftFace}" fill="${side}"/>`,
      `<path d="${rightFace}" fill="${shade(side, -0.2)}"/>`,
      `<path d="${rightFace}" fill="url(#${hatch})"/>`,
    );

    // One line per block while blocks are big enough to see, one per stack always.
    const every = u >= 2.4 ? 1 : step;
    let sides = "";
    let tops = "";
    for (let i = every; i < dx; i += every) {
      tops += `M${at(x + i, y, Z)}L${at(x + i, Y, Z)}`;
      sides += `M${at(x + i, Y, Z)}L${at(x + i, Y, z)}`;
    }
    for (let i = every; i < dy; i += every) {
      tops += `M${at(x, y + i, Z)}L${at(X, y + i, Z)}`;
      sides += `M${at(X, y + i, Z)}L${at(X, y + i, z)}`;
    }
    for (let i = every; i < dz; i += every) sides += `M${at(x, Y, z + i)}L${at(X, Y, z + i)}L${at(X, y, z + i)}`;
    parts.push(`<path d="${tops}" fill="none" stroke="${topLine}" stroke-width=".6"/>`, `<path d="${sides}" fill="none" stroke="${line}" stroke-width=".6"/>`);

    // Logs show their rings from above; loose items sit as a spot in their square.
    if (u >= 5 && dx <= 4 && (look.loose || look.hatch === "wood")) {
      const r = look.loose ? 0.52 : 0.6;
      for (let i = 0; i < dx; i++) {
        for (let j = 0; j < dy; j++) {
          const [cx, cy] = at(x + i + 0.5, y + j + 0.5, Z).split(" ");
          parts.push(
            `<ellipse cx="${cx}" cy="${cy}" rx="${f(0.612 * u * r)}" ry="${f(0.354 * u * r)}" fill="${look.loose ? shade(side, -0.12) : "none"}" stroke="${topLine}" stroke-width=".6"/>`,
          );
        }
      }
    }
    parts.push(`<path class="edge" d="${topFace}${leftFace}${rightFace}"/>`);
  }
  return {
    svg: `<svg viewBox="0 0 ${width} ${height}" aria-hidden="true">${parts.join("")}</svg>`,
    chestsDrawn,
  };
}

/** The hatches draughtsmen use for each kind of material, laid on the right-hand face. */
export function hatches(): string {
  const marks: Record<Look["hatch"], [size: number, path: string]> = {
    wood: [9, "M2 0V9M5 0V4M5 6V9M7.5 2V8"],
    stone: [5, "M0 5L5 0"],
    metal: [8, "M0 8L8 0M0 5L5 0M5 8L8 5"],
    sand: [9, "M1 2h.9M5 1h.9M7 5h.9M3 5h.9M1 8h.9M5.5 8h.9"],
    leaf: [10, "M1 3L2.5 5L4 3M6 8L7.5 10L9 8"],
    glass: [14, "M2 8L8 2M9 13L13 9"],
  };
  const patterns = Object.entries(marks).flatMap(([name, [size, path]]) =>
    [
      ["", "rgb(29 47 63 / .5)"],
      ["-light", "rgb(255 255 255 / .34)"],
    ].map(
      ([suffix, stroke]) =>
        `<pattern id="hatch-${name}${suffix}" width="${size}" height="${size}" patternUnits="userSpaceOnUse" patternTransform="matrix(-.866 .5 0 1 0 0)">` +
        `<path d="${path}" fill="none" stroke="${stroke}" stroke-width=".8"/></pattern>`,
    ),
  );
  return `<svg class="hatches" aria-hidden="true"><defs>${patterns.join("")}</defs></svg>`;
}
