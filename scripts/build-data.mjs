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
import { PNG } from "pngjs";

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
const models = await json("summary", "assets/model/data.min.json");
const lang = await json("assets", "assets/minecraft/lang/en_us.json");
const atlas = PNG.sync.read(await download("atlas", "all/atlas.png"));
const atlasMap = await json("atlas", "all/data.min.json");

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

// -------------------------------------------------------------------- looks

// How to draw each gathered thing: a hatch, and a top and side colour averaged
// from its texture. The textures themselves are not used on the site.
const COLOURS = {
  grass_block: ["#7da453", "#866043"],
  vine: ["#5c8a3a"],
  lily_pad: ["#3f7a34"],
  magma_block: ["#8e3f20"],
  short_grass: ["#7da453"],
  tall_grass: ["#7da453"],
  fern: ["#6d9a4c"],
  large_fern: ["#6d9a4c"],
};
const LEAF_TINT = { spruce: "#5d8060", birch: "#7c9a55", mangrove: "#7f9c3c" };

const { width, height } = atlas;
function average(texture) {
  const box = atlasMap[texture] ?? atlasMap[`minecraft:${texture}`];
  if (!box) return null;
  // Older atlases store fractions, newer ones store pixels.
  const scale = box.every((v) => v <= 1) ? width : 1;
  const [x, y, w, h] = box.map((v) => Math.round(v * scale));
  const sum = [0, 0, 0];
  let n = 0;
  for (let py = y; py < Math.min(y + h, y + w, height); py++) {
    for (let px = x; px < x + w; px++) {
      const i = (py * width + px) * 4;
      if (atlas.data[i + 3] < 128) continue;
      for (let c = 0; c < 3; c++) sum[c] += atlas.data[i + c] ** 2;
      n++;
    }
  }
  if (!n) return null;
  return `#${sum.map((v) => Math.round(Math.sqrt(v / n)).toString(16).padStart(2, "0")).join("")}`;
}

function isCube(id) {
  if (id === "grass_block") return true;
  for (let name = `block/${id}`; name; ) {
    if (/^block\/(cube|leaves|cube_.*)$/.test(name)) return true;
    const model = models[name];
    name = model?.parent && bare(model.parent);
  }
  return false;
}

const HATCHES = [
  ["wood", /(_log|_stem|_wood|hyphae|_planks|bamboo_block|mangrove_roots)$/],
  ["leaf", /leaves|vine|moss|kelp|grass|fern|cactus|sugar_cane|bamboo|wheat|sapling|azalea|poppy|dandelion|tulip|flower|orchid|allium|bush|lily|cocoa|wart|mushroom|fungus|roots|coral|pumpkin|melon|seeds|berries|wool|honeycomb/],
  ["sand", /sand$|gravel|dirt|clay|soul_s|mud|mycelium|podzol|nylium|dust|redstone|snow|grass_block|powder/],
  ["metal", /^raw_|debris|ingot|nugget|copper|gold|iron/],
  ["glass", /ice|glass|quartz|diamond|emerald|lapis|amethyst|prismarine|crystal|pearl|obsidian|shard/],
];
const hatch = (id) => (id === "grass_block" ? "sand" : (HATCHES.find(([, re]) => re.test(id))?.[0] ?? "stone"));

function look(id) {
  const leaf = id.match(/^(.+)_leaves$/)?.[1];
  let colours = COLOURS[id];
  if (!colours && leaf && !/cherry|azalea|pale|poplar/.test(leaf)) colours = [LEAF_TINT[leaf] ?? "#5f8f3c"];
  if (!colours) {
    const side = average(`block/${id}_side`) ?? average(`block/${id}`) ?? average(`item/${id}`);
    const top = average(`block/${id}_top`) ?? average(`block/${id}`) ?? average(`item/${id}`);
    colours = isCube(id) ? [top ?? side, side ?? top] : [average(`item/${id}`) ?? side ?? top];
  }
  colours = colours.map((c) => c ?? "#9a9a94");
  if (colours[1] === colours[0]) colours = [colours[0]];
  return { hatch: hatch(id), colours, ...(isCube(id) ? {} : { loose: 1 }) };
}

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
    ...(chosen[id] ? { make: slim(chosen[id]) } : {}),
    ...(bestCut[id] ? { cut: slim(bestCut[id]) } : {}),
    ...(chosen[id] ? {} : { look: look(id) }),
  };
}

const lines = Object.entries(out).map(([id, item]) => `    ${JSON.stringify(id)}: ${JSON.stringify(item)}`);
fs.writeFileSync(OUT, `{\n  "version": "${VERSION}",\n  "items": {\n${lines.join(",\n")}\n  }\n}\n`);

const gathered = Object.values(out).filter((i) => !i.make).length;
console.log(`${lines.length} items, ${lines.length - gathered} made, ${gathered} gathered, ${Object.keys(bestCut).length} cuttable`);
