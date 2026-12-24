// Turns Minecraft's own recipe files into src/data/items.json.
//
//   pnpm data
//
// The recipes come from misode/mcmeta, which republishes the generated data of
// every release. Most of this file is about choosing: many items have several
// recipes, and the game has steps (wetting concrete powder, stripping logs) that
// are not recipes at all.

import fs from "node:fs";
import path from "node:path";

const VERSION = "26.4.1";
const CACHE = path.resolve(".cache", VERSION);
const OUT = path.resolve("src/data/items.json");
const RAW_URL = "https://raw.githubusercontent.com/misode/mcmeta";

async function download(ref, file) {
  const target = path.join(CACHE, `${ref}-${file.replaceAll("/", "_")}`);
  if (!fs.existsSync(target)) {
    const res = await fetch(`${RAW_URL}/${VERSION}-${ref}/${file}`);
    if (!res.ok) throw new Error(`${file}: ${res.status}`);
    fs.mkdirSync(CACHE, { recursive: true });
    fs.writeFileSync(target, Buffer.from(await res.arrayBuffer()));
  }
  return fs.readFileSync(target);
}
const json = async (ref, file) => JSON.parse(await download(ref, file));

const recipes = await json("summary", "data/recipe/data.min.json");
const tags = await json("summary", "data/tag/item/data.min.json");
const registries = await json("summary", "registries/data.min.json");
const components = await json("summary", "item_components/data.min.json");
const loot = await json("summary", "data/loot_table/data.min.json");
const blockTags = await json("summary", "data/tag/block/data.min.json");
const lang = await json("assets", "assets/minecraft/lang/en_us.json");

const bare = (id) => id.replace("minecraft:", "");
const HIDDEN = /^(air|.*spawn_egg|debug_stick|knowledge_book|test_.*|structure_void)$/;
const itemIds = registries.item.map(bare).filter((id) => !HIDDEN.test(id));
const items = new Set(itemIds);
const blocks = new Set(registries.block.map(bare));

// ---------------------------------------------------------------- gathering

// These have a recipe, but you would mine, farm or shear them instead.
const GATHERED = new Set(
  `cobblestone cobbled_deepslate coal redstone lapis_lazuli diamond emerald quartz raw_iron raw_gold raw_copper
   granite diorite andesite dripstone_block sulfur magma_block packed_ice nether_wart_block
   white_wool wheat slime_ball honey_bottle leather melon resin_clump`.split(/\s+/),
);

// Where an ingredient can be one of several items, use this one. A leading *
// stands for the wood the plan uses most, and is filled in on the page.
const TAG_PICK = {
  planks: "*_planks",
  wooden_tool_materials: "*_planks",
  wooden_slabs: "*_slab",
  logs: "*_log",
  logs_that_burn: "*_log",
  coals: "coal",
  wool: "white_wool",
  smelts_to_glass: "sand",
  metal_nuggets: "iron_nugget",
  stone_crafting_materials: "cobblestone",
  stone_tool_materials: "cobblestone",
  mushrooms: "brown_mushroom",
  soul_fire_base_blocks: "soul_sand",
  leaves: "*_leaves",
};

// Where an item has several good recipes, use the one with these ingredients.
const RECIPE_PICK = {
  black_dye: "ink_sac",
  blue_dye: "lapis_lazuli",
  white_dye: "bone_meal",
  red_dye: "poppy",
  yellow_dye: "dandelion",
  gray_dye: "black_dye white_dye",
  light_gray_dye: "black_dye white_dye",
  light_blue_dye: "blue_dye white_dye",
  cyan_dye: "blue_dye green_dye",
  lime_dye: "green_dye white_dye",
  magenta_dye: "blue_dye red_dye white_dye",
  orange_dye: "red_dye yellow_dye",
  pink_dye: "red_dye white_dye",
  bone_meal: "bone",
  dried_kelp: "kelp",
  copper_ingot: "raw_copper",
  iron_ingot: "raw_iron",
  gold_ingot: "raw_gold",
  copper_nugget: "copper_ingot",
  iron_nugget: "iron_ingot",
  gold_nugget: "gold_ingot",
  netherite_ingot: "gold_ingot netherite_scrap",
  mossy_cobblestone: "cobblestone vine",
  mossy_stone_bricks: "stone_bricks vine",
  stick: "*_planks",
  sugar: "sugar_cane",
  rabbit_stew: "baked_potato bowl brown_mushroom carrot cooked_rabbit",
  suspicious_stew: "bowl brown_mushroom poppy",
};

function pick(ingredient) {
  if (Array.isArray(ingredient)) {
    // The plain block comes first in every list but quartz.
    const ids = ingredient.map(bare);
    return ids.includes("quartz_block") ? "quartz_block" : ids[0];
  }
  if (!ingredient.startsWith("#")) return bare(ingredient);
  const tag = bare(ingredient.slice(1));
  if (TAG_PICK[tag]) return TAG_PICK[tag];
  const first = tags[tag]?.values[0];
  if (!first) throw new Error(`Unknown tag ${ingredient}`);
  return pick(first);
}

const tally = (list) => {
  const counts = {};
  for (const id of list) counts[id] = (counts[id] ?? 0) + 1;
  return counts;
};

function read(recipe) {
  const type = bare(recipe.type);
  switch (type) {
    case "crafting_shaped":
      return {
        how: "craft",
        needs: tally([...recipe.pattern.join("")].filter((c) => c !== " ").map((c) => pick(recipe.key[c]))),
      };
    case "crafting_shapeless":
      return { how: "craft", needs: tally(recipe.ingredients.map(pick)) };
    case "crafting_transmute":
      return { how: "craft", needs: tally([pick(recipe.input), pick(recipe.material)]) };
    case "smelting":
      return { how: "smelt", needs: { [pick(recipe.ingredient)]: 1 } };
    case "stonecutting":
      return { how: "cut", needs: { [pick(recipe.ingredient)]: 1 } };
    case "smithing_transform":
      return { how: "smith", needs: tally([recipe.template, recipe.base, recipe.addition].map(pick)) };
    default:
      return null; // Trims, brewing, fireworks, map copying and the like.
  }
}

const crafts = {}; // id -> possible recipes
const cuts = {}; // id -> possible stonecutter recipes
for (const [name, recipe] of Object.entries(recipes)) {
  const parsed = read(recipe);
  const out = parsed && recipe.result.id && bare(recipe.result.id); // Copied maps have no id.
  if (!out || !items.has(out)) continue;
  if (parsed.needs[out]) continue; // Copying a template needs the template.
  const entry = { name, makes: recipe.result?.count ?? 1, ...parsed };
  ((parsed.how === "cut" ? cuts : crafts)[out] ??= []).push(entry);
}

// ------------------------------------------------- steps that aren't recipes

const byHand = (how, out, from) => {
  if (!items.has(out) || !items.has(from)) return;
  crafts[out] ??= [{ name: how, how, makes: 1, needs: { [from]: 1 } }];
};
for (const id of itemIds) {
  if (id.endsWith("_concrete")) byHand("wet", id, `${id}_powder`);
  if (id.startsWith("stripped_")) byHand("strip", id, id.slice("stripped_".length));
  if (id.startsWith("dead_") && id.includes("coral")) byHand("dry", id, id.slice("dead_".length));
  const aged = id.match(/^(exposed|weathered|oxidized)_(.+)$/);
  if (aged) byHand("age", id, aged[2] === "copper" ? "copper_block" : aged[2]);
}
byHand("wet", "mud", "dirt");
byHand("dig", "dirt_path", "dirt");
byHand("dig", "farmland", "dirt");
byHand("shear", "carved_pumpkin", "pumpkin");
for (const liquid of ["water", "lava", "powder_snow"]) byHand("fill", `${liquid}_bucket`, "bucket");
for (const worn of ["chipped", "damaged"]) byHand("age", `${worn}_anvil`, "anvil");

// ------------------------------------------------------------ choose recipes

const chosen = {};
const undecided = [];
for (const [id, options] of Object.entries(crafts)) {
  if (GATHERED.has(id)) continue;
  let left = options;
  if (RECIPE_PICK[id]) {
    left = left.filter((r) => Object.keys(r.needs).sort().join(" ") === RECIPE_PICK[id]);
    if (!left.length) throw new Error(`No recipe for ${id} uses ${RECIPE_PICK[id]}`);
  }
  // Re-dyeing a finished bed is never the way to make one from scratch.
  if (left.length > 1) left = left.filter((r) => !r.name.startsWith("dye_"));
  // Wax the block and then cut it: one honeycomb covers more pieces.
  if (left.length > 1 && id.startsWith("waxed_")) left = left.filter((r) => !r.needs.honeycomb);
  // Glass is dyed before it is cut into panes: less dye.
  if (left.length > 1 && id.endsWith("_stained_glass_pane")) left = left.filter((r) => !r.needs.glass_pane);
  if (left.length !== 1) undecided.push(`${id}: ${left.map((r) => Object.keys(r.needs).join("+")).join(" | ")}`);
  chosen[id] = left[0];
}
if (undecided.length) throw new Error(`Choose a recipe for:\n  ${undecided.join("\n  ")}`);

// ------------------------------------------------------------- stonecutting

// Cost of one item in gathered things, ignoring rounding. A cut is kept when it
// is no dearer than crafting. Ties go to the source nearest the raw block.
const memo = new Map();
const bestCut = {};
function cost(id, trail = []) {
  if (id.startsWith("*")) id = id.replace("*", "oak");
  if (trail.includes(id)) throw new Error(`Loop: ${[...trail, id].join(" > ")}`);
  if (memo.has(id)) return memo.get(id);
  const via = (recipe) => {
    let total = 0;
    let steps = 1;
    for (const [need, n] of Object.entries(recipe.needs)) {
      const c = cost(need, [...trail, id]);
      total += (c.total * n) / recipe.makes;
      steps = Math.max(steps, c.steps + 1);
    }
    return { total, steps };
  };
  let best = chosen[id] ? via(chosen[id]) : { total: 1, steps: 0 };
  if (!GATHERED.has(id)) {
    for (const cut of cuts[id] ?? []) {
      const c = via(cut);
      const better = c.total < best.total - 1e-9;
      const tied = Math.abs(c.total - best.total) < 1e-9;
      if (better || (tied && (!bestCut[id] || c.steps < best.steps))) {
        best = c;
        bestCut[id] = cut;
      }
    }
  }
  memo.set(id, best);
  return best;
}
for (const id of itemIds) cost(id);

// ----------------------------------------------------------- where it's from

// The usual mob for each drop. How many it takes is worked out from the game's
// loot tables: the average for a plain kill, without Looting.
const KILL = {
  bone: "skeleton",
  string: "spider",
  spider_eye: "spider",
  gunpowder: "creeper",
  rotten_flesh: "zombie",
  ender_pearl: "enderman",
  slime_ball: "slime",
  blaze_rod: "blaze",
  breeze_rod: "breeze",
  ghast_tear: "ghast",
  phantom_membrane: "phantom",
  shulker_shell: "shulker",
  wither_skeleton_skull: "wither_skeleton",
  prismarine_shard: "guardian",
  prismarine_crystals: "guardian",
  wet_sponge: "elder_guardian",
  totem_of_undying: "evoker",
  ice_ball: "frostbite",
  leather: "cow",
  beef: "cow",
  porkchop: "pig",
  mutton: "sheep",
  chicken: "chicken",
  feather: "chicken",
  rabbit: "rabbit",
  rabbit_hide: "rabbit",
  rabbit_foot: "rabbit",
  ink_sac: "squid",
  glow_ink_sac: "glow_squid",
  cod: "cod",
  salmon: "salmon",
  pufferfish: "pufferfish",
  tropical_fish: "tropical_fish",
};
// From living mobs, or by some other route than a loot table.
const MOBS = {
  white_wool: { act: "shear", mob: "sheep", each: average("shearing/sheep/white", "white_wool") },
  armadillo_scute: { act: "brush", mob: "armadillo", each: average("brush/armadillo", "armadillo_scute") },
  nether_star: { act: "kill", mob: "wither", each: 1 },
  egg: { where: "laid by chickens" },
  brown_egg: { where: "laid by chickens in warm biomes" },
  blue_egg: { where: "laid by chickens in cold biomes" },
  milk_bucket: { where: "from cows, with a bucket" },
  turtle_scute: { where: "from baby turtles as they grow up" },
  turtle_egg: { where: "laid by turtles" },
  nautilus_shell: { where: "fished up, or a rare nautilus drop" },
  ochre_froglight: { where: "when a frog eats a small magma cube" },
  verdant_froglight: { where: "when a frog eats a small magma cube" },
  pearlescent_froglight: { where: "when a frog eats a small magma cube" },
};

/** The average number of an item in one roll of a loot table. */
function average(table, id) {
  const list = (x) => (x === undefined ? [] : Array.isArray(x) ? x : [x]);
  const number = (n) => {
    if (typeof n === "number") return n;
    if (bare(n.type) !== "uniform") throw new Error(`${table}: number ${n.type}`);
    // Counts are whole and never below 0, so "-1 to 1" averages a third.
    let sum = 0;
    for (let i = n.min; i <= n.max; i++) sum += Math.max(0, i);
    return sum / (n.max - n.min + 1);
  };
  const chance = (c) => {
    switch (bare(c.type)) {
      case "random_chance":
        return c.chance;
      case "random_chance_with_enchanted_bonus":
        return c.unenchanted_chance;
      case "inverted":
        return 1 - chance(c.term);
      case "all_of":
        return c.terms.reduce((p, term) => p * chance(term), 1);
      case "damage_source_properties": // killed by a frog, a skeleton's arrow and so on
        return 0;
      case "killed_by_player":
      case "entity_properties": // only small slimes drop slime
        return 1;
      default:
        throw new Error(`${table}: condition ${c.type}`);
    }
  };
  const chances = (x) => list(x.condition ?? x.conditions).reduce((p, c) => p * chance(c), 1);

  const found = loot[table];
  if (!found) throw new Error(`No loot table ${table}`);
  let total = 0;
  for (const pool of found.pools) {
    // Entries whose condition can't be met drop out before the pool is drawn.
    const drawn = pool.entries.filter((e) => e.name !== `minecraft:${id}` || chances(e) > 0);
    const weights = drawn.reduce((sum, e) => sum + (e.weight ?? 1), 0);
    for (const entry of drawn) {
      if (entry.name !== `minecraft:${id}`) continue;
      const set = list(entry.modifier ?? entry.functions).find((m) => bare(m.type ?? m.function) === "set_count");
      const share = (entry.weight ?? 1) / weights;
      total += number(pool.rolls) * share * chances(pool) * chances(entry) * (set ? number(set.count) : 1);
    }
  }
  if (!total) throw new Error(`${table} never gives ${id}`);
  return Math.round(total * 10000) / 10000;
}

// Where to look for the plants and other things that recipes ask for.
const WHERE = {
  sugar_cane: "beside water",
  cactus: "in deserts",
  bamboo: "in jungles",
  cocoa_beans: "on jungle trees",
  melon: "in jungles",
  vine: "in jungles and swamps",
  lily_pad: "in swamps",
  blue_orchid: "in swamps",
  kelp: "in oceans",
  sea_pickle: "in warm oceans",
  poppy: "in grassland",
  dandelion: "in grassland",
  oxeye_daisy: "in grassland",
  allium: "in flower forests",
  lily_of_the_valley: "in forests",
  sweet_berries: "in taigas",
  glow_berries: "in lush caves",
  moss_block: "in lush caves",
  mangrove_roots: "in mangrove swamps",
  pale_moss_block: "in pale gardens",
  resin_clump: "in pale gardens",
  brown_mushroom: "in dark places and swamps",
  red_mushroom: "in dark places and swamps",
  nether_wart: "in Nether fortresses",
  crimson_fungus: "in crimson forests",
  warped_fungus: "in warped forests",
  chorus_fruit: "on the outer End islands",
  wheat: "grown from seeds",
  carrot: "in village farms",
  potato: "in village farms",
  beetroot: "in village farms",
  apple: "from oak leaves",
  honeycomb: "3 from each full bee nest",
  honey_bottle: "1 from each full bee nest",
};

// Things the rules below would put in the wrong group.
const GROUP = {
  glowstone_dust: "mine",
  cobweb: "mine",
  sculk: "mine",
  sculk_vein: "mine",
  sculk_sensor: "mine",
  sculk_catalyst: "mine",
  sculk_shrieker: "mine",
  ...Object.fromEntries(
    `bell heavy_core dragon_egg end_portal_frame spawner trial_spawner vault sniffer_egg
     copper_golem_statue reinforced_deepslate barrier bedrock light jigsaw command_block
     chain_command_block repeating_command_block structure_block petrified_oak_slab`
      .split(/\s+/)
      .map((id) => [id, "find"]),
  ),
};

const tagged = (tag) => new Set((blockTags[tag]?.values ?? []).flatMap((v) => (v.startsWith("#") ? [...tagged(bare(v.slice(1)))] : [bare(v)])));
const dug = new Set([...tagged("mineable/pickaxe"), ...tagged("mineable/shovel")]);
const droppedBy = {}; // item -> blocks that drop it
for (const [table, contents] of Object.entries(loot)) {
  if (!table.startsWith("blocks/")) continue;
  JSON.stringify(contents, (k, v) => {
    if (k === "name" && typeof v === "string") (droppedBy[bare(v)] ??= []).push(table.slice("blocks/".length));
    return v;
  });
}

function source(id) {
  if (KILL[id]) return { from: "mobs", mob: { act: "kill", mob: KILL[id], each: average(`entities/${KILL[id]}`, id) } };
  if (MOBS[id]) return MOBS[id].mob ? { from: "mobs", mob: MOBS[id] } : { from: "mobs", ...MOBS[id] };
  if (GROUP[id]) return { from: GROUP[id] };
  if (/_(head|skull)$/.test(id)) return { from: "find" };
  if (/_log$|(crimson|warped)_stem$/.test(id)) return { from: "chop" };
  const where = WHERE[id] ? { where: WHERE[id] } : {};
  if (blocks.has(id)) return { from: dug.has(id) ? "mine" : "forage", ...where };
  if (droppedBy[id]) return { from: droppedBy[id].some((block) => dug.has(block)) ? "mine" : "forage", ...where };
  return { from: where.where ? "forage" : "find", ...where };
}

// Mobs can be in a plan too: "4 cows", "1 iron golem". Some are built from blocks.
const BUILT = {
  iron_golem: { iron_block: 4, carved_pumpkin: 1 },
  snow_golem: { snow_block: 2, carved_pumpkin: 1 },
  copper_golem: { copper_block: 1, carved_pumpkin: 1 },
  wither: { soul_sand: 4, wither_skeleton_skull: 3 },
};
const mobIds = registries.item.map(bare).filter((id) => id.endsWith("_spawn_egg")).map((id) => id.slice(0, -"_spawn_egg".length));

// ------------------------------------------------------------------- output

const slim = ({ how, makes, needs }) => ({ how, ...(makes > 1 ? { makes } : {}), needs });
const out = {};
for (const id of itemIds) {
  const name = lang[`block.minecraft.${id}`] ?? lang[`item.minecraft.${id}`];
  if (!name) {
    console.warn(`No English name for ${id}, left out`);
    continue;
  }
  const stack = components[id]?.["minecraft:max_stack_size"] ?? 64;
  out[id] = {
    name,
    ...(stack !== 64 ? { stack } : {}),
    ...(blocks.has(id) ? { block: 1 } : {}),
    ...(chosen[id] ? { make: slim(chosen[id]) } : source(id)),
    ...(bestCut[id] ? { cut: slim(bestCut[id]) } : {}),
  };
}
for (const id of mobIds) {
  out[`mob/${id}`] = {
    name: lang[`entity.minecraft.${id}`],
    stack: 1,
    ...(BUILT[id] ? { make: { how: "build", needs: BUILT[id] } } : { from: "mobs", where: "to bring to the build" }),
  };
}

const lines = Object.entries(out).map(([id, item]) => `    ${JSON.stringify(id)}: ${JSON.stringify(item)}`);
fs.writeFileSync(OUT, `{\n  "version": "${VERSION}",\n  "items": {\n${lines.join(",\n")}\n  }\n}\n`);

const groups = Object.groupBy(Object.entries(out).filter(([, i]) => !i.make), ([, i]) => i.from);
console.log(`${lines.length} items, ${Object.keys(bestCut).length} cuttable`);
for (const [group, members] of Object.entries(groups)) console.log(`  ${group}: ${members.length}`);
