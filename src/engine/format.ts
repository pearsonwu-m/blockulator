import { stackSize } from "./catalog";

const STACKS_PER_CHEST = 27;

export function pieces(count: number, id: string) {
  const size = stackSize(id);
  const stacks = Math.floor(count / size);
  return {
    chests: Math.floor(stacks / STACKS_PER_CHEST),
    stacks: stacks % STACKS_PER_CHEST,
    loose: count % size,
    size,
  };
}

const plural = (n: number, word: string) => `${n.toLocaleString("en")} ${word}${n === 1 ? "" : "s"}`;

/** 216 → "3 stacks + 24". Empty when it is less than a stack. */
export function inStacks(count: number, id: string): string {
  const { chests, stacks, loose, size } = pieces(count, id);
  if (size === 1 || count < size) return "";
  return [chests && plural(chests, "chest"), stacks && plural(stacks, "stack"), loose].filter(Boolean).join(" + ");
}
