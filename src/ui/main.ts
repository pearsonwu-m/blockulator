import { item, VERSION, type How, type Look } from "../engine/catalog";
import { inStacks, pieces } from "../engine/format";
import { parsePlan, type Reading } from "../engine/parse";
import { resolve, type Result, type Step } from "../engine/resolve";
import { draw, hatches } from "./draw";

const SAMPLE = `# Lakeside cottage

Base: 11x9 cobblestone
Floor: 9x7 spruce planks
Walls: 11x9x4 stone bricks
4 spruce log pillars, 5 high
Roof: 3 stacks + 20 spruce stairs

- 12 glass panes
- 1 spruce door
- 6 lanterns
- 2 chests
- 1 campfire
`;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const text = $<HTMLTextAreaElement>("text");
const stonecutter = $<HTMLInputElement>("stonecutter");
const number = (n: number) => n.toLocaleString("en");

function make(tag: string, className = "", content = ""): HTMLElement {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.textContent = content;
  return node;
}

// The plan is kept in this browser so a refresh doesn't lose it.
const store = {
  get: (key: string) => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set: (key: string, value: string) => {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Private windows can refuse. The page works without it.
    }
  },
};

let result: Result;

function update() {
  const { lines, totals, wood } = parsePlan(text.value);
  result = resolve(totals, wood, stonecutter.checked);

  text.style.setProperty("--rows", String(lines.length));
  $("readings").replaceChildren(...lines.map(reading));
  $("clear").hidden = !text.value;

  const unread = lines.flatMap((line, i) => (line.kind === "unread" ? [i] : []));
  $("unread").hidden = !unread.length;
  if (unread.length) {
    const show = make("button", "", "Show me") as HTMLButtonElement;
    show.type = "button";
    show.onclick = () => selectLine(unread[0]!);
    $("unread").replaceChildren(
      unread.length === 1 ? "1 line couldn't be read, so it isn't counted. " : `${unread.length} lines couldn't be read, so they aren't counted. `,
      show,
    );
  }

  const cells = result.gather.map(({ id, count }, i) => material(id, count, item(id).look!, i === 0));
  if (result.coal) {
    const fuel = material("coal", result.coal, item("coal").look!, false);
    fuel.querySelector("h3")!.textContent = "Coal for fuel";
    cells.push(fuel);
  }
  $("materials").replaceChildren(...(cells.length ? cells : [make("li", "empty", "Nothing yet. Paste a build plan, or start from the sample.")]));

  const woodName = item(`${wood}_planks`).name.replace(" Planks", "").toLowerCase();
  const notes = [
    result.coal && `Fuel is for ${number(result.smelted)} ${result.smelted === 1 ? "item" : "items"} in a furnace, 8 to each coal.`,
    result.usedAnyWood && `Parts that can be made of any wood are counted as ${woodName}.`,
  ].filter(Boolean);
  $("notes").hidden = !notes.length;
  $("notes").textContent = notes.join(" ");
  $("copy").hidden = !cells.length;
  $("working").hidden = !result.steps.length;
  $("steps").replaceChildren(...result.steps.map(step));
}

function reading(line: Reading, index: number): HTMLElement {
  if (line.kind === "blank") return make("li");
  if (line.kind === "note") return make("li", "note", "not counted");
  if (line.kind === "items") {
    const parts = line.entries.map(({ id, count, working }) => `${number(count)} ${item(id).name}${working && working !== String(count) ? ` (${working})` : ""}`);
    const node = make("li", "", parts.join(", "));
    node.title = parts.join("\n");
    return node;
  }
  const node = make("li", "wrong", `${line.reason}${line.reason.endsWith("?") ? "" : "."} `);
  if (line.fix) {
    const { label, line: fixed } = line.fix;
    const button = make("button", "", /\?$/.test(line.reason) || label === "Count 1" ? label : `${label}?`) as HTMLButtonElement;
    button.type = "button";
    button.onclick = () => {
      const all = text.value.split("\n");
      all[index] = fixed;
      setText(all.join("\n"));
      text.focus();
    };
    node.append(button);
  }
  node.title = node.textContent ?? "";
  return node;
}

function material(id: string, count: number, look: Look, lead: boolean): HTMLElement {
  const cell = make("li", lead ? "lead" : "");
  const { svg, chestsDrawn } = lead ? draw(count, id, look, 400, 250, 16) : draw(count, id, look, 190, 124, 12);
  cell.innerHTML = svg; // Built from numbers and our own colours only.
  const { chests } = pieces(count, id);
  const words = make("div", "words");
  words.append(
    make("h3", "", item(id).name),
    make("p", "count", number(count)),
    make("p", "stacks", inStacks(count, id) + (chests > chestsDrawn ? ` (${chestsDrawn} chests drawn)` : "")),
  );
  cell.append(words);
  return cell;
}

const VERBS: Record<How, string> = {
  craft: "Craft",
  cut: "Cut",
  smelt: "Smelt",
  smith: "Smith",
  wet: "Wet",
  strip: "Strip",
  dry: "Dry out",
  age: "Weather",
  dig: "Shovel",
  shear: "Shear",
  fill: "Fill",
};

function step({ id, need, made, how, uses }: Step): HTMLElement {
  const row = make("tr");
  row.append(
    make("td", "", `${VERBS[how]} ${item(id).name}`),
    make("td", "", number(made) + (made > need ? ` (${number(need)} needed)` : "")),
    make("td", "", uses.map(([from, n]) => `${number(n)} ${item(from).name}`).join(", ")),
  );
  return row;
}

function setText(value: string) {
  text.value = value;
  store.set("plan", value);
  update();
}

function selectLine(index: number) {
  const all = text.value.split("\n");
  const start = all.slice(0, index).reduce((n, line) => n + line.length + 1, 0);
  text.focus();
  text.setSelectionRange(start, start + all[index]!.length);
  $("readings").children[index]?.scrollIntoView({ block: "center" });
}

// An untouched sample gets out of the way: the first click selects it, so a
// paste replaces it.
text.addEventListener("focus", () => {
  if (text.value === SAMPLE) setTimeout(() => text.select());
});
text.addEventListener("input", () => {
  store.set("plan", text.value);
  update();
});
stonecutter.addEventListener("change", () => {
  store.set("stonecutter", stonecutter.checked ? "yes" : "no");
  update();
});
$("sample").onclick = () => setText(SAMPLE);
$("clear").onclick = () => {
  setText("");
  text.focus();
};
$("copy").onclick = async () => {
  const lines = result.gather.map(({ id, count }) => {
    const stacks = inStacks(count, id);
    return `${number(count)} ${item(id).name}${stacks ? ` (${stacks})` : ""}`;
  });
  if (result.coal) lines.push(`${number(result.coal)} Coal for fuel`);
  const copied = await navigator.clipboard.writeText(lines.join("\n")).then(
    () => true,
    () => false,
  );
  $("copy").textContent = copied ? "Copied" : "Copy failed";
  setTimeout(() => ($("copy").textContent = "Copy list"), 1600);
};

document.body.insertAdjacentHTML("beforeend", hatches());
const blank: Look = { hatch: "stone", colours: ["#f4f8f7", "#d3e4e8"] };
$("scale").replaceChildren(
  ...([[1, "1 block", "1 × 1 × 1"], [64, "1 stack", "4 × 4 × 4"], [1728, "1 chest", "12 × 12 × 12"]] as const).map(([count, label, size]) => {
    const key = make("li");
    const span = Math.cbrt(count) * 4.6;
    key.innerHTML = draw(count, "stone", blank, span * 1.74, span * 2.02, 4.6, false).svg;
    key.querySelector("svg")!.style.width = `${span * 1.74}px`;
    const words = make("p", "", label);
    words.append(make("span", "", size));
    key.append(words);
    return key;
  }),
);
$("edition").textContent = `Recipes from Minecraft: Java Edition ${VERSION}.`;
stonecutter.checked = store.get("stonecutter") !== "no";
text.value = store.get("plan") ?? SAMPLE;
update();
