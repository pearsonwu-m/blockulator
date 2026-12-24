import { describe, expect, test } from "vitest";
import { ITEMS, WOODS } from "../src/engine/catalog";
import { inStacks } from "../src/engine/format";
import { parsePlan } from "../src/engine/parse";
import { resolve } from "../src/engine/resolve";
import { hint } from "../src/engine/source";

const gather = (text: string, stonecutter = true) => {
  const { totals, wood } = parsePlan(text);
  const result = resolve(totals, wood, stonecutter);
  return { ...Object.fromEntries(result.gather.map((g) => [g.id, g.count])), fuel: result.coal };
};

describe("worked by hand", () => {
  test("stairs come in fours, planks in fours", () => {
    // 16 batches × 6 planks = 96 planks = 24 logs
    expect(gather("64 oak stairs")).toEqual({ oak_log: 24, fuel: 0 });
  });

  test("batches are shared across the plan", () => {
    // 48 × 6 + 81 = 369 planks = 92.25 logs
    expect(gather("192 oak stairs\n81 oak planks")).toEqual({ oak_log: 93, fuel: 0 });
    // Two planks are one log. Rounding each line on its own would say two.
    expect(gather("1 oak planks\n1 oak button")).toEqual({ oak_log: 1, fuel: 0 });
  });

  test("a stonecutter saves stone", () => {
    expect(gather("64 stone brick stairs")).toEqual({ cobblestone: 64, fuel: 8 });
    expect(gather("64 stone brick stairs", false)).toEqual({ cobblestone: 96, fuel: 12 });
  });

  test("lanterns", () => {
    // 12 torches = 3 coal + 3 sticks (1 log). 96 nuggets = 10.7 → 11 iron, smelted with 2 coal.
    expect(gather("12 lanterns")).toEqual({ raw_iron: 11, coal: 3, oak_log: 1, fuel: 2 });
  });

  test("concrete is wetted powder", () => {
    // 8 batches: 32 sand, 32 gravel, 8 dye = 8 bone meal = 3 bones
    expect(gather("64 white concrete")).toEqual({ sand: 32, gravel: 32, bone: 3, fuel: 0 });
  });

  test("smooth stone is smelted twice", () => {
    expect(gather("16 smooth stone")).toEqual({ cobblestone: 16, fuel: 4 });
  });

  test("weathered copper starts as raw copper", () => {
    expect(gather("4 oxidized copper")).toEqual({ raw_copper: 36, fuel: 5 });
  });

  test("any-wood parts use the plan's wood", () => {
    // 64 planks + a chest's 8 = 72 planks = 18 logs, all spruce
    expect(gather("64 spruce planks\n1 chest")).toEqual({ spruce_log: 18, fuel: 0 });
    expect(gather("64 crimson planks\n1 campfire")).toEqual({ crimson_stem: 20, coal: 1, fuel: 0 });
  });
});

test("every item works out, with any wood, with and without a stonecutter", () => {
  for (const id of Object.keys(ITEMS)) {
    for (const stonecutter of [true, false]) {
      for (const wood of WOODS) {
        const { gather } = resolve(new Map([[id, 7]]), wood, stonecutter);
        expect(gather.length, id).toBeGreaterThan(0);
        for (const g of gather) expect(Number.isInteger(g.count) && g.count > 0, `${id} > ${g.id}`).toBe(true);
      }
    }
  }
});

test("a stonecutter never asks for more", () => {
  for (const [id, item] of Object.entries(ITEMS)) {
    if (!item.cut) continue;
    const sum = (cut: boolean) => resolve(new Map([[id, 1728]]), "oak", cut).gather.reduce((n, g) => n + g.count, 0);
    expect(sum(true), id).toBeLessThanOrEqual(sum(false));
  }
});

test("stacks and chests", () => {
  expect(inStacks(63, "oak_log")).toBe("");
  expect(inStacks(216, "oak_log")).toBe("3 stacks + 24");
  expect(inStacks(64, "oak_log")).toBe("1 stack");
  expect(inStacks(1728 * 2 + 65, "oak_log")).toBe("2 chests + 1 stack + 1");
  expect(inStacks(40, "snowball")).toBe("2 stacks + 8");
});

describe("where things come from", () => {
  test("everything gathered belongs to a group", () => {
    for (const [id, item] of Object.entries(ITEMS)) expect(Boolean(item.make) !== Boolean(item.from), id).toBe(true);
  });

  test("mob counts use the average drop", () => {
    expect(hint("bone", 80)).toBe("kill about 80 skeletons"); // 0 to 2 each
    expect(hint("blaze_rod", 6)).toBe("kill about 12 blazes"); // 0 or 1
    expect(hint("wither_skeleton_skull", 3)).toBe("kill about 120 wither skeletons"); // 1 in 40
    expect(hint("white_wool", 9)).toBe("shear about 5 sheep"); // 1 to 3
    expect(hint("ender_pearl", 8)).toBe("kill about 16 endermen");
    expect(hint("leather", 1)).toBe("kill about 1 cow");
    expect(hint("leather", 0)).toBe("from cows");
    expect(hint("sugar_cane", 9)).toBe("beside water");
    expect(hint("cobblestone", 9)).toBe("");
  });

  test("golems are built from blocks, other mobs are brought", () => {
    // 4 blocks of iron = 36 ingots
    expect(gather("1 iron golem")).toEqual({ raw_iron: 36, pumpkin: 1, fuel: 5 });
    expect(gather("4 cows")).toEqual({ "mob/cow": 4, fuel: 0 });
  });

  test("a bookshelf needs a cow and sugar cane", () => {
    expect(gather("1 bookshelf")).toEqual({ sugar_cane: 9, leather: 3, oak_log: 2, fuel: 0 });
  });
});
