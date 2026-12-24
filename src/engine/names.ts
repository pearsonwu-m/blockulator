import { ITEMS } from "./catalog";

/** "Oak Leaves", "oak_leaf" and "minecraft:oak_leaves" all become "oak leaf". */
export function key(text: string): string {
  return text
    .toLowerCase()
    .replace(/\bminecraft:/g, "")
    .replace(/[_\s]+/g, " ")
    .replace(/[’']/g, "")
    .replace(/\bgrey\b/g, "gray")
    .replace(/\barmour\b/g, "armor")
    .trim()
    .split(" ")
    .map(singular)
    .join(" ");
}

function singular(word: string): string {
  if (word.length < 4 || /(ss|us|is)$/.test(word)) return word;
  if (/^(cookies|zombies)$/.test(word)) return word.slice(0, -1);
  if (word === "endermen") return "enderman";
  if (/axes$/.test(word)) return word.slice(0, -1);
  if (/ies$/.test(word)) return `${word.slice(0, -3)}y`;
  if (/(eaves|elves|olves)$/.test(word)) return `${word.slice(0, -3)}f`;
  if (/(ch|sh|x|ss)es$/.test(word)) return word.slice(0, -2);
  return word.replace(/s$/, "");
}

// What people write that isn't the name in the game. * is any wood.
const ALIASES: Record<string, string> = {
  cobble: "cobblestone",
  "mossy cobble": "mossy_cobblestone",
  "cobble wall": "cobblestone_wall",
  "cobble stair": "cobblestone_stairs",
  "cobble slab": "cobblestone_slab",
  plank: "*_planks",
  "wood plank": "*_planks",
  "wooden plank": "*_planks",
  log: "*_log",
  "wood log": "*_log",
  wood: "*_log",
  door: "*_door",
  "wood door": "*_door",
  "wooden door": "*_door",
  trapdoor: "*_trapdoor",
  "wooden trapdoor": "*_trapdoor",
  fence: "*_fence",
  "wooden fence": "*_fence",
  "fence gate": "*_fence_gate",
  "wooden stair": "*_stairs",
  "wood stair": "*_stairs",
  "wooden slab": "*_slab",
  "wood slab": "*_slab",
  sign: "*_sign",
  leaf: "*_leaves",
  mushroom: "brown_mushroom",
  seed: "wheat_seeds",
  berry: "sweet_berries",
  honey: "honey_bottle",
  pearl: "ender_pearl",
  golem: "mob/iron_golem",
  redstone: "redstone",
  lapis: "lapis_lazuli",
  iron: "iron_ingot",
  gold: "gold_ingot",
  copper: "copper_ingot",
  grass: "grass_block",
  chain: "iron_chain",
  lamp: "redstone_lamp",
  workbench: "crafting_table",
};

const exact = new Map<string, string>();
const loose = new Map<string, string>();

function put(k: string, id: string) {
  // "Nether Brick" is an item and "Nether Bricks" a block. Plans mean the block.
  const taken = loose.get(k);
  if (!taken || (!ITEMS[taken]!.block && ITEMS[id]!.block)) loose.set(k, id);
}
const isMob = (id: string) => id.startsWith("mob/");
for (const [id, { name }] of Object.entries(ITEMS)) {
  if (isMob(id)) continue;
  const plain = name.toLowerCase();
  if (!exact.has(plain) || ITEMS[id]!.block) exact.set(plain, id);
  put(key(name), id);
  const blockOf = name.match(/^Block of (.+)$/);
  if (blockOf) put(key(`${blockOf[1]} block`), id);
}
// "4 chickens" are birds and "4 raw chicken" is meat. "Cod" and "salmon" stay fish to eat.
for (const [id, { name }] of Object.entries(ITEMS)) {
  if (isMob(id) && !/^(cod|salmon)$/i.test(name) && !loose.has(key(name))) loose.set(key(name), id);
}
for (const id of Object.keys(ITEMS)) {
  if (!isMob(id) && !loose.has(key(id))) loose.set(key(id), id);
}

const alias = (k: string) => (Object.hasOwn(ALIASES, k) ? ALIASES[k] : undefined);

/** The item a piece of text names, or undefined. Never a guess. */
export function findItem(text: string): string | undefined {
  const plain = text.trim().toLowerCase();
  if (!plain) return undefined;
  const k = key(plain);
  const found = exact.get(plain) ?? alias(k) ?? loose.get(k);
  if (found) return found;
  // "stone blocks", "blocks of glass"
  const trimmed = k.replace(/^block of /, "").replace(/ block$/, "");
  return trimmed !== k ? (alias(trimmed) ?? loose.get(trimmed)) : undefined;
}

/** The closest item name to a misspelling, for a "did you mean". */
export function suggest(text: string): string | undefined {
  const k = key(text);
  if (k.length < 4) return undefined;
  let best: string | undefined;
  let bestDistance = Math.floor(k.length * 0.3) + 1;
  for (const [candidate, id] of loose) {
    if (Math.abs(candidate.length - k.length) >= bestDistance) continue;
    const d = distance(k, candidate, bestDistance);
    if (d < bestDistance) {
      best = id;
      bestDistance = d;
    }
  }
  return best && ITEMS[best]!.name;
}

// Edits needed to turn a into b, counting a swap of neighbours as one.
function distance(a: string, b: string, limit: number): number {
  let before: number[] = [];
  let last = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      let d = Math.min(last[j]! + 1, row[j - 1]! + 1, last[j - 1]! + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, before[j - 2]! + 1);
      row.push(d);
    }
    if (Math.min(...row) >= limit) return limit;
    before = last;
    last = row;
  }
  return last[b.length]!;
}
