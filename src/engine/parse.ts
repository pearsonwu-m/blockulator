import { count, leading, NUMBER, trailing } from "./amounts";
import { anyWood, item, woodOf } from "./catalog";
import { findItem, suggest } from "./names";
import { readShape } from "./shapes";

export interface Entry {
  id: string;
  count: number;
  working?: string;
}

export type Reading =
  | { kind: "blank" }
  | { kind: "note" }
  | { kind: "items"; entries: Entry[] }
  | { kind: "unread"; reason: string; fix?: { label: string; line: string } };

export interface Plan {
  lines: Reading[];
  totals: Map<string, number>;
  /** The wood used for "any wood" parts, and whether anything needed it. */
  wood: string;
}

export function parsePlan(text: string): Plan {
  let totalColumn: number | undefined;
  const lines = text.split(/\r?\n/).map((line): Reading => {
    const cells = tableCells(line);
    if (cells) {
      if (/^items?$/i.test(cells[0] ?? "")) {
        const column = cells.findIndex((cell) => /^total\b(?!.*(stack|box))/i.test(cell));
        totalColumn = column > 0 ? column : undefined;
        return { kind: "note" };
      }
      const row = readRow(cells, totalColumn);
      if (row) return row;
    }
    return readLine(line);
  });

  const woods = new Map<string, number>();
  const entries = lines.flatMap((line) => (line.kind === "items" ? line.entries : []));
  for (const { id, count } of entries) {
    const wood = woodOf(id);
    if (wood) woods.set(wood, (woods.get(wood) ?? 0) + count);
  }
  const wood = [...woods].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "oak";

  const totals = new Map<string, number>();
  for (const entry of entries) {
    entry.id = anyWood(entry.id, wood);
    totals.set(entry.id, (totals.get(entry.id) ?? 0) + entry.count);
  }
  return { lines, totals, wood };
}

// ------------------------------------------------------------------- tables

/** Cells of a Litematica or Markdown table row, or of a CSV line. */
function tableCells(line: string): string[] | undefined {
  const text = line.trim();
  if (text.startsWith("|")) return text.replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim());
  const delimiter = ["\t", ";", ","].find((d) => text.includes(d));
  if (!delimiter) return undefined;
  const cells: string[] = [];
  const pattern = new RegExp(`(?:^|${delimiter})\\s*(?:"((?:[^"]|"")*)"|([^${delimiter}]*))`, "g");
  for (const match of text.matchAll(pattern)) cells.push((match[1]?.replaceAll('""', '"') ?? match[2] ?? "").trim());
  // "4 oak doors, 3 lanterns" has commas too, but its first cell isn't a name.
  return /^items?$/i.test(cells[0]!) || (findItem(cells[0]!) && /^[\d,]+$/.test(cells[1] ?? "")) ? cells : undefined;
}

function readRow(cells: string[], totalColumn?: number): Reading | undefined {
  const filled = cells.filter(Boolean);
  if (filled.length < 2) return { kind: "note" };
  if (filled.every((cell) => /^:?-+:?$/.test(cell))) return { kind: "note" };
  const nameAt = cells.findIndex((cell) => findItem(cell));
  const amounts = cells.map((cell) => leading(cell.toLowerCase())).map((a) => (a && !a.rest ? a : undefined));
  if (nameAt < 0) {
    if (!amounts.some(Boolean)) return { kind: "note" };
    return unknown(cells.find((cell, i) => cell && !amounts[i]) ?? "", cells.join(" | "));
  }
  const amount = (totalColumn ? amounts[totalColumn] : undefined) ?? amounts.find((a, i) => a && i !== nameAt);
  if (!amount) return { kind: "unread", reason: "No amount" };
  const id = findItem(cells[nameAt]!)!;
  const n = count(amount, id);
  return n > 0 ? { kind: "items", entries: [{ id, count: n }] } : { kind: "note" };
}

// ------------------------------------------------------------- written lines

function readLine(line: string): Reading {
  const text = line
    .replace(/^\s*(?:[-*•·–—+]\s+|\[[ xX]?\]\s*|\d+[.)]\s+(?=\S))+/, "")
    .replace(/\*\*|__|`/g, "")
    .trim();
  if (!text) return { kind: "blank" };
  if (/^(#|\/\/|\+-|=+$|-+$)/.test(text) || /:$/.test(text)) return { kind: "note" };

  const plain = text
    .toLowerCase()
    .replace(/(?<=\d)\s*[×✕*]\s*(?=\d)/g, "x")
    .replace(/[×✕]/g, "x")
    .replace(/~\s*(?=\d)|\b(?:about|around|approx\.?|approximately|roughly)\s+(?=\d)/g, "")
    .replace(/\b(stacks?) of (?:16|64)(?=\s+[a-z])/g, "$1")
    .replace(/[.!]+$/, "");
  const label = plain.match(/^([a-z][a-z '/-]*):\s*(.+)$/);
  // "Kitchen walls: 5x3 birch planks" keeps "walls" and drops the room.
  const unlabelled = label && `${label[1]!.match(/\b(walls?|frame|border|outline|perimeter)\b/)?.[0] ?? ""} ${label[2]}`.trim();
  const noted = plain.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();

  let reason: string | undefined;
  for (const attempt of new Set([noted, plain.replace(/[()]/g, " ").replace(/\s+/g, " ").trim(), unlabelled || noted])) {
    const whole = readPart(attempt);
    if (typeof whole === "object") return { kind: "items", entries: [whole] };
    reason ??= whole;
    const parts = attempt.split(/\s*(?:,|;|\+|&|\band\b)\s*/).filter(Boolean);
    if (parts.length < 2) continue;
    const entries = parts.map(readPart);
    if (entries.every((entry) => typeof entry === "object")) return { kind: "items", entries };
  }

  if (reason) return { kind: "unread", reason };
  const named = findItem(noted);
  if (named) return { kind: "unread", reason: "No amount", fix: { label: "Count 1", line: `1 ${text}` } };
  // "Size: 11x9x7" describes the build. Words with no number are a heading or a comment.
  if (/^(size|dimensions|height|width|length|depth|total|version|difficulty|time)\b/.test(noted)) return { kind: "note" };
  if (!new RegExp(`\\d|(?:^|\\s)(?!an?\\s)${NUMBER}\\s`).test(noted)) return { kind: "note" };
  const name = (leading(noted) ?? trailing(noted))?.rest ?? noted.replace(/\b[\dx]+\b/g, " ").trim();
  return unknown(name, line);
}

/** One amount and one item. A string is the reason it can't be read. */
function readPart(text: string): Entry | string | undefined {
  const shape = readShape(text);
  if (shape) return shape;
  for (const amount of [leading(text), trailing(text)]) {
    const id = amount && findItem(amount.rest);
    if (id) {
      const n = count(amount, id);
      return n > 0 ? { id, count: n } : "The amount is 0";
    }
  }
  return undefined;
}

function unknown(name: string, line: string): Reading {
  // "3 beds" needs a colour: beds, wool, concrete and glass come in sixteen.
  const colourless = name && findItem(`white ${name}`);
  const reason = colourless ? "Which colour?" : "Block not known";
  const label = colourless ? item(colourless).name : suggest(name);
  const at = name ? line.toLowerCase().indexOf(name.toLowerCase()) : -1;
  if (!label || at < 0) return { kind: "unread", reason };

  // Only offer a fix that leaves a line we can read, amount and all.
  const fixed = line.slice(0, at) + label + line.slice(at + name.length);
  const works = findItem(name) ? false : parsePlan(fixed).lines[0]?.kind === "items";
  return { kind: "unread", reason, ...(works ? { fix: { label, line: fixed } } : {}) };
}
