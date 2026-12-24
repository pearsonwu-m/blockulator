import { item, type Source } from "./catalog";

export const GROUPS: [Source, string][] = [
  ["mine", "Mine and dig"],
  ["chop", "Chop"],
  ["forage", "Forage"],
  ["mobs", "Mobs"],
  ["find", "Find or trade"],
];

const SAME = /(sheep|squid|fish|cod|salmon)$/;

function plural(mob: string, n: number): string {
  if (n === 1 || SAME.test(mob)) return mob;
  return /man$/.test(mob) ? mob.replace(/man$/, "men") : `${mob}s`;
}

/** How to get what is still missing: "kill about 80 skeletons", "beside water". */
export function hint(id: string, left: number): string {
  const { mob, where } = item(id);
  if (!mob) return where ?? "";
  const name = item(`mob/${mob.mob}`).name.toLowerCase();
  if (left <= 0) return `from ${plural(name, 2)}`;
  const n = Math.ceil(left / mob.each - 1e-9);
  return `${mob.act} about ${n.toLocaleString("en")} ${plural(name, n)}`;
}
