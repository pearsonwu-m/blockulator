# Blockulator

Paste a Minecraft build plan and get a checklist of the raw materials to gather for it: logs, cobblestone, sugar cane and leather, not planks and bookshelves. Tick off what you have, or enter how many, and it shows what is left.

**[pearsonwu-m.github.io/blockulator](https://pearsonwu-m.github.io/blockulator/)**

It runs entirely in the browser and follows fixed rules. There is no AI and no server.

## What it reads

| You write | It counts |
| --- | --- |
| `3 stacks + 20 oak stairs` | 212 oak stairs |
| `2 chests of stone bricks` | 3,456 stone bricks |
| `9x7 oak plank floor` | 63 oak planks |
| `wall 12x8 cobblestone` | one wall, 96 |
| `walls 12x8 cobblestone` | four walls, 384 |
| `walls 11x9x4 stone bricks` | walls around an 11 × 9 floor, 4 high: 144 |
| `4 oak log pillars, 5 high` | 20 oak logs |
| `hollow 5x5x5 stone box` | the shell only, 98 |
| `4 cows, 1 iron golem` | 4 cows to bring, and the golem as iron and a pumpkin |
| A Litematica material list | the Total column, from the text or CSV file |

Each line shows how it was read. A line it can't read is marked in red and left out of the total. It never guesses. Round shapes and sloped roofs aren't supported, so give those as a block count.

## How it counts

- **Batches are shared.** Demand is added up over the whole plan before a recipe is rounded up, so planks for the stairs and the door come from the same logs.
- **Stonecutter.** On by default, because it often needs less stone. Turn it off to use crafting recipes only.
- **Fuel.** Smelting is counted in coal, 8 items to each, on its own line.
- **Any wood.** Chests, sticks and the like use whichever wood your plan uses most.
- **Not every step is a recipe.** Wetting concrete powder, stripping logs and weathering copper are included too.

## The list

Materials are grouped by how you get them: mine and dig, chop, forage, mobs, and find or trade. Foraged items say where they grow.

Mob drops say roughly how many mobs it takes, such as "kill about 80 skeletons" for 80 bones. That is the average from the game's own loot tables, without Looting, so expect some luck either way. It updates as you enter what you have.

What you have is saved in your browser and kept when you change the plan.

## Working on it

```sh
pnpm install
pnpm dev      # local site
pnpm test     # parser and recipe checks
pnpm data     # rebuild src/data/items.json from the game's recipes
```

To move to a new Minecraft version, change `VERSION` in `scripts/build-data.mjs` and run `pnpm data`. It stops with an error if an item has gained a second recipe that needs a decision, or if recipes form a loop.

| Path | What it does |
| --- | --- |
| `src/engine/parse.ts` | reads each line, with `amounts.ts`, `shapes.ts` and `names.ts` |
| `src/engine/resolve.ts` | works items back to what you gather |
| `src/engine/source.ts` | the groups, and the hint under each item |
| `src/ui/main.ts` | the page and the checklist |
| `scripts/build-data.mjs` | chooses one recipe per item, and says where gathered items come from |

Pushing to `main` runs the tests and deploys the site.

## Credits

Recipe and loot data: Minecraft: Java Edition 26.4.1, by way of [misode/mcmeta](https://github.com/misode/mcmeta). Lettering: [Routed Gothic](https://github.com/dse/routed-gothic) by Darren Embry, under the SIL Open Font License.

Not an official Minecraft product. Not approved by or associated with Mojang or Microsoft.
