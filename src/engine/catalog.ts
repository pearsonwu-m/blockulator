import data from "../data/items.json";

export type How = "craft" | "cut" | "smelt" | "smith" | "wet" | "strip" | "dry" | "age" | "dig" | "shear" | "fill" | "build";

export interface Recipe {
  how: How;
  makes?: number;
  needs: Record<string, number>;
}

export type Source = "mine" | "chop" | "forage" | "mobs" | "find";

export interface Item {
  name: string;
  stack?: number; // left out when 64
  block?: 1;
  make?: Recipe;
  cut?: Recipe; // with a stonecutter, when that is no dearer
  // Only for things you gather:
  from?: Source;
  mob?: { act: "kill" | "shear" | "brush"; mob: string; each: number }; // average per mob
  where?: string;
}

export const VERSION = data.version;
export const ITEMS = data.items as unknown as Record<string, Item>;

export function item(id: string): Item {
  const found = ITEMS[id];
  if (!found) throw new Error(`Unknown item: ${id}`);
  return found;
}

export const stackSize = (id: string) => ITEMS[anyWood(id, "oak")]?.stack ?? 64;

export const WOODS = Object.keys(ITEMS)
  .filter((id) => id.endsWith("_planks"))
  .map((id) => id.slice(0, -"_planks".length))
  .sort((a, b) => b.length - a.length); // dark_oak before oak

export function woodOf(id: string): string | undefined {
  const plain = id.replace(/^stripped_/, "");
  return WOODS.find((wood) => plain.startsWith(`${wood}_`));
}

/** Turns "*_planks" into, say, "spruce_planks". Other ids pass through. */
export function anyWood(id: string, wood: string): string {
  if (!id.startsWith("*")) return id;
  const wanted = id.replace("*", wood);
  if (ITEMS[wanted]) return wanted;
  // Nether woods have stems and bamboo has blocks where trees have logs.
  if (id === "*_log") return Object.keys(item(`${wood}_planks`).make!.needs)[0]!;
  return id.replace("*", "oak");
}
