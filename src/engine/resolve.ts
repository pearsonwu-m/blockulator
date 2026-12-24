import { anyWood, item, type How, type Recipe } from "./catalog";

export interface Step {
  id: string;
  need: number;
  made: number; // recipes come in batches, so this can be more
  how: How;
  uses: [string, number][];
}

export interface Result {
  gather: { id: string; count: number }[]; // most first
  steps: Step[]; // in the order you would do them
  smelted: number;
  coal: number; // to smelt all of it
  usedAnyWood: boolean;
}

const SMELTS_PER_COAL = 8;

/**
 * Works every item back to what you gather.
 *
 * Demand for an item is added up over the whole plan before its recipe is
 * rounded up to full batches. Rounding line by line would ask for too much.
 */
export function resolve(totals: Map<string, number>, wood: string, stonecutter: boolean): Result {
  let usedAnyWood = false;
  const recipeFor = (id: string): Recipe | undefined => (stonecutter && item(id).cut) || item(id).make;
  const needsOf = (recipe: Recipe): [string, number][] =>
    Object.entries(recipe.needs).map(([id, n]) => {
      if (id.startsWith("*")) usedAnyWood = true;
      return [anyWood(id, wood), n];
    });

  // Ingredients first, then what is made of them.
  const order: string[] = [];
  const seen = new Set<string>();
  const visit = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    const recipe = recipeFor(id);
    if (recipe) for (const [need] of needsOf(recipe)) visit(need);
    order.push(id);
  };
  for (const id of totals.keys()) visit(id);

  const demand = new Map(totals);
  const gather: Result["gather"] = [];
  const steps: Step[] = [];
  let smelted = 0;
  for (const id of order.toReversed()) {
    const need = demand.get(id)!;
    const recipe = recipeFor(id);
    if (!recipe) {
      gather.push({ id, count: need });
      continue;
    }
    const batches = Math.ceil(need / (recipe.makes ?? 1));
    const uses = needsOf(recipe).map(([from, n]): [string, number] => [from, n * batches]);
    for (const [from, n] of uses) demand.set(from, (demand.get(from) ?? 0) + n);
    if (recipe.how === "smelt") smelted += batches;
    steps.push({ id, need, made: batches * (recipe.makes ?? 1), how: recipe.how, uses });
  }
  return {
    gather: gather.sort((a, b) => b.count - a.count || (a.id < b.id ? -1 : 1)),
    steps: steps.reverse(),
    smelted,
    coal: Math.ceil(smelted / SMELTS_PER_COAL),
    usedAnyWood,
  };
}
