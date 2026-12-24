import { describe, expect, test } from "vitest";
import { parsePlan, type Reading } from "../src/engine/parse";

const read = (line: string): Reading => parsePlan(line).lines[0]!;
const got = (line: string) => {
  const reading = read(line);
  return reading.kind === "items" ? reading.entries.map((e) => `${e.count} ${e.id}`).join(", ") : reading.kind;
};

describe("written lists", () => {
  test.each([
    ["64 oak stairs", "64 oak_stairs"],
    ["3 stacks of oak stairs", "192 oak_stairs"],
    ["3 stacks + 24 oak logs", "216 oak_log"],
    ["3 stacks and 24 oak logs", "216 oak_log"],
    ["2 chests of stone bricks", "3456 stone_bricks"],
    ["a double chest of glass", "3456 glass"],
    ["1 shulker box of torches", "1728 torch"],
    ["2 chests", "2 chest"],
    ["3 shulker boxes", "3 shulker_box"],
    ["12x lantern", "12 lantern"],
    ["12 x lantern", "12 lantern"],
    ["x12 lanterns", "12 lantern"],
    ["Oak Stairs x12", "12 oak_stairs"],
    ["oak stairs: 3 stacks", "192 oak_stairs"],
    ["Lantern - 12", "12 lantern"],
    ["Oak Stairs (64)", "64 oak_stairs"],
    ["- [ ] 64 oak logs (1 stack)", "64 oak_log"],
    ["1. 20 glass panes", "20 glass_pane"],
    ["• **1,234** cobblestone", "1234 cobblestone"],
    ["half a stack of glass", "32 glass"],
    ["1.5 stacks glass", "96 glass"],
    ["two dozen torches", "24 torch"],
    ["an anvil", "1 anvil"],
    ["2 stacks of oak signs", "32 oak_sign"],
    ["minecraft:oak_planks 40", "40 oak_planks"],
    ["20 oak leaf", "20 oak_leaves"],
    ["6 bookshelves", "6 bookshelf"],
    ["4 iron blocks", "4 iron_block"],
    ["4 blocks of iron", "4 iron_block"],
    ["32 stone blocks", "32 stone"],
    ["9 grey wool", "9 gray_wool"],
    ["64 nether bricks", "64 nether_bricks"],
    ["64 cobblestone walls", "64 cobblestone_wall"],
    ["~200 cobble", "200 cobblestone"],
    ["4 oak doors, 3 lanterns and 2 chests", "4 oak_door, 3 lantern, 2 chest"],
    ["Roof: 40 spruce stairs", "40 spruce_stairs"],
    ["Stone bricks: ~300", "300 stone_bricks"],
    ["Oak Planks: 128 (2 stacks)", "128 oak_planks"],
    ["Cobblestone — 3 stacks + 12", "204 cobblestone"],
    ["3 stacks of 64 oak logs", "192 oak_log"],
    ["1.5k cobblestone", "1500 cobblestone"],
    ["20 leaves", "20 oak_leaves"],
  ])("%s", (line, expected) => expect(got(line)).toBe(expected));
});

describe("mobs and foraging", () => {
  test.each([
    ["4 cows", "4 mob/cow"],
    ["2x villagers", "2 mob/villager"],
    ["3 zombies", "3 mob/zombie"],
    ["2 wolves", "2 mob/wolf"],
    ["1 enderman", "1 mob/enderman"],
    ["5 chickens", "5 mob/chicken"],
    ["5 raw chicken", "5 chicken"],
    ["10 cod", "10 cod"],
    ["an iron golem", "1 mob/iron_golem"],
    ["20 poppies", "20 poppy"],
    ["2 stacks of sugar cane", "128 sugar_cane"],
    ["12 sweet berries", "12 sweet_berries"],
    ["30 mushrooms", "30 brown_mushroom"],
    ["1 stack leather", "64 leather"],
    ["9 bones, 4 string", "9 bone, 4 string"],
    ["16 feathers", "16 feather"],
  ])("%s", (line, expected) => expect(got(line)).toBe(expected));
});

describe("dimensions", () => {
  test.each([
    ["9x9 oak plank floor", "81 oak_planks"],
    ["Floor: 9x9 oak planks", "81 oak_planks"],
    ["Floor (9 x 9): Oak Planks", "81 oak_planks"],
    ["9 by 9 floor of oak planks", "81 oak_planks"],
    ["wall 12x8 cobblestone", "96 cobblestone"],
    ["walls 12x8 cobblestone", "384 cobblestone"],
    ["2 walls 12x8 cobblestone", "192 cobblestone"],
    ["12x8 stone brick wall", "96 stone_bricks"],
    ["walls 12x9x4 stone bricks", "152 stone_bricks"],
    ["Kitchen walls: 5x3 birch planks", "60 birch_planks"],
    ["2x 9x9 floor oak planks", "162 oak_planks"],
    ["2 x 9 x 9 dirt", "162 dirt"],
    ["4 oak log pillars, 5 high", "20 oak_log"],
    ["2x2x6 quartz pillar", "24 quartz_pillar"],
    ["frame 5x5 oak logs", "16 oak_log"],
    ["second floor 9x9 birch planks", "81 birch_planks"],
    ["Foundation – 13×11 stone", "143 stone"],
    ["hollow 5x5x5 stone box", "98 stone"],
    ["wall 12 long 8 high cobblestone", "96 cobblestone"],
    ["81 oak planks (9x9 floor)", "81 oak_planks"],
  ])("%s", (line, expected) => expect(got(line)).toBe(expected));

  test("shows its arithmetic", () => {
    expect(read("walls 12x8 cobblestone")).toMatchObject({ entries: [{ working: "4 × 12 × 8" }] });
    expect(read("walls 12x9x4 stone bricks")).toMatchObject({ entries: [{ working: "38 around × 4" }] });
  });
});

describe("Litematica exports", () => {
  test("text table, using Total and not Missing", () => {
    const plan = parsePlan(`+--------------+-------+---------+-----------+
| Material List for placement 'Cottage' |
+--------------+-------+---------+-----------+
| Item         | Total | Missing | Available |
+--------------+-------+---------+-----------+
| Oak Stairs   |   192 |      12 |         0 |
| Block of Iron |    3 |       3 |         0 |
+--------------+-------+---------+-----------+
| Item         | Total | Missing | Available |`);
    expect([...plan.totals]).toEqual([["oak_stairs", 192], ["iron_block", 3]]);
    expect(plan.lines.filter((l) => l.kind === "unread")).toEqual([]);
  });

  test("CSV", () => {
    const plan = parsePlan(`"Item","Total","Missing","Available"\n"Oak Stairs",192,12,0\n"Stone Bricks","1,200",0,0`);
    expect([...plan.totals]).toEqual([["oak_stairs", 192], ["stone_bricks", 1200]]);
  });

  test("CSV with the extra stack columns", () => {
    const plan = parsePlan(`"Item","Total","Missing","Available","Total (stack)","Missing (stack)","Total (box)","Missing (box)"
"Glass",130,130,0,"2.03","2.03","0.08","0.08"`);
    expect([...plan.totals]).toEqual([["glass", 130]]);
  });

  test("Markdown table with the amount first", () => {
    const plan = parsePlan(`| Qty | Block |\n| --- | --- |\n| 3 stacks | Oak Planks |\n| 4 | Lantern |`);
    expect([...plan.totals]).toEqual([["oak_planks", 192], ["lantern", 4]]);
    expect(plan.lines.filter((l) => l.kind === "unread")).toEqual([]);
  });
});

describe("what can't be read is flagged, not guessed", () => {
  test.each([
    ["64 oak stiars", "Name not known"],
    ["oak stairs", "No amount"],
    ["81 oak planks 9x9", "An amount and a size"],
    ["10-12 torches", "Name not known"],
    ["12x8 walls minus 6 cobblestone", "An amount and a size"],
    ["circle radius 5 stone", "Name not known"],
    ["2 stacks minus 5 glass", "Name not known"],
    ["3 beds", "Which colour?"],
    ["0 glass", "The amount is 0"],
  ])("%s", (line, reason) => expect(read(line)).toMatchObject({ kind: "unread", reason }));

  test("offers the likely spelling", () => {
    expect(read("- 64 Oak Stiars")).toMatchObject({ fix: { label: "Oak Stairs", line: "- 64 Oak Stairs" } });
  });

  test("never offers a fix that loses the amount", () => {
    expect(read("20 torches x2")).not.toHaveProperty("fix");
    expect(read("3 beds")).toMatchObject({ fix: { label: "White Bed", line: "3 White Bed" } });
  });

  test.each(["# Ground floor", "Size: 11x9x7", "Total: 500 blocks", "Walls:", "Materials needed", "---", "cosy cottage by the lake"])("note: %s", (line) =>
    expect(read(line).kind).toBe("note"),
  );
});

test("any-wood names follow the wood the plan uses most", () => {
  expect([...parsePlan("64 spruce planks\n4 oak stairs\n2 doors").totals]).toEqual([
    ["spruce_planks", 64],
    ["oak_stairs", 4],
    ["spruce_door", 2],
  ]);
});
