import { findItem } from "./names";
import { NUMBER, toNumber } from "./amounts";

export interface Shape {
  id: string;
  count: number;
  working: string; // "4 × 12 × 8"
}

const TIMES = " × ";
const RING = "frame|border|outline|perimeter|ring|edge";
const PLAIN =
  "floor|flooring|ceiling|roof|platform|base|foundation|pillar|column|post|beam|path|road|layer|square|rectangle|area|section|patch|cube|box";
const NOTHING = /\b(of|the|a|an|with|using|made|out|from|in|for|and|blocks?|solid|filled|flat|outer|inner|front|back|side|left|right|north|south|east|west|main|ground|first|second|third|upper|lower|top|bottom|big|small|exterior|interior|size)\b/g;

const tidy = (text: string) => text.replace(/[:,;()=–—-]+(?=\s|$)|(?<=^|\s)[:,;()=–—-]+/g, " ").replace(/\s+/g, " ").trim();

/** Reads a line with measurements in it. A string is the reason it can't be read. */
export function readShape(text: string): Shape | string | undefined {
  let rest = ` ${text} `;
  let repeat: number | undefined;

  // "2x 9x9 floor": two floors, not a 2 by 9 by 9 block.
  rest = rest.replace(/^\s*(\d+)\s*[x×]\s+(?=\d+\s*[x×]\s*\d)/, (all, n: string) => {
    if (!/^\s*\d+[x×]\s/.test(all)) return all;
    repeat = Number(n);
    return " ";
  });

  const sides: number[] = [];
  const unit = "(?:\\s*(?:blocks?|m)\\b)?";
  rest = rest.replace(
    new RegExp(`(?<![\\w.])(\\d+)${unit}\\s*(?:x|×|by)\\s*(\\d+)${unit}(?:\\s*(?:x|×|by)\\s*(\\d+)${unit})?(?![\\w.])`),
    (_, a: string, b: string, c?: string) => {
      sides.push(Number(a), Number(b), ...(c ? [Number(c)] : []));
      return " ";
    },
  );
  let labelled = false;
  rest = rest.replace(new RegExp(`(?<![\\w.])(\\d+)\\s*(?:blocks?\\s*)?-?(?:long|wide|tall|high|deep|thick)\\b`, "g"), (_, n: string) => {
    sides.push(Number(n));
    labelled = true;
    return " ";
  });
  if (!sides.length) return undefined;
  if (sides.length > 3 || /\d+\s*(?:x|×|by)\s*\d/.test(rest)) return "Too many measurements";
  if (sides.includes(0)) return "A side is 0";

  rest = tidy(rest);
  const hollow = /\b(hollow|shell)\b/.test(rest);
  rest = tidy(rest.replace(/\b(hollow|shell)\b/, " "));

  // A number left over has to count the shapes: "4 walls", "three pillars".
  const lead = rest.match(new RegExp(`^(${NUMBER})\\s+(.+)$`));
  if (lead) {
    if (repeat) return "Two amounts";
    repeat = toNumber(lead[1]!);
    rest = lead[2]!;
  }
  if (/\d/.test(rest)) return "An amount and a size";

  const found = split(rest);
  if (!found) return undefined;
  const { id, shape } = found;
  // "81 oak planks 9x9" gives the total and the size. Only one can be meant.
  if (repeat && repeat !== 1 && lead && !shape) return "An amount and a size";

  const wall = /^walls?$/.test(shape);
  const n = repeat ?? (shape === "walls" ? 4 : 1);
  const [a, b, c] = sides as [number, number?, number?];
  const total = (each: number, working: string): Shape => ({
    id,
    count: n * each,
    working: n > 1 ? `${n}${TIMES}${/[+−]/.test(working) ? `(${working})` : working}` : working,
  });

  if (wall && b === undefined) return "Needs a length and a height";
  if (b === undefined && !labelled) return undefined;

  const ring = new RegExp(`^(${RING})s?$`).test(shape) || (hollow && c === undefined);
  const footprint = shape === "walls" && !repeat && c !== undefined; // walls around a 12 by 9 floor
  if ((ring || footprint) && b !== undefined && a > 2 && b > 2) {
    const around = 2 * (a + b) - 4;
    return c === undefined
      ? total(around, `2${TIMES}(${a} + ${b}) − 4`)
      : { id, count: (repeat ?? 1) * around * c, working: `${repeat ? `${repeat}${TIMES}` : ""}${around} around${TIMES}${c}` };
  }
  if (hollow && b && c && Math.min(a, b, c) > 2) {
    return total(a * b * c - (a - 2) * (b - 2) * (c - 2), `${a}${TIMES}${b}${TIMES}${c} − ${a - 2}${TIMES}${b - 2}${TIMES}${c - 2}`);
  }
  return total(sides.reduce((x, y) => x * y, 1), sides.join(TIMES));
}

/** Tells the shape from the material: "stone brick wall" is a wall of stone bricks. */
function split(text: string): { id: string; shape: string } | undefined {
  const match = (t: string) => findItem(tidy(t)) ?? findItem(tidy(t.replace(NOTHING, " ")));
  const without = (pattern: string) => {
    for (const hit of [...text.matchAll(new RegExp(`\\b(?:${pattern})s?\\b`, "g"))]) {
      const id = match(`${text.slice(0, hit.index)} ${text.slice(hit.index + hit[0].length)}`);
      if (id) return { id, shape: hit[0] };
    }
    return undefined;
  };
  const whole = match(text);
  // "quartz pillar" is a block, but "stone brick wall" with a size is a wall.
  return (/\bwalls?\b/.test(text) ? without("wall") : undefined) ?? (whole ? { id: whole, shape: "" } : without(`${PLAIN}|${RING}`));
}
