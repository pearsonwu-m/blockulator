import { item, stackSize, VERSION, type How } from "../engine/catalog";
import { inStacks } from "../engine/format";
import { parsePlan, type Reading } from "../engine/parse";
import { resolve, type Result, type Step } from "../engine/resolve";
import { GROUPS, hint } from "../engine/source";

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
- 9 bookshelves
- 1 red bed
- 2 cows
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

// ------------------------------------------------------- what you already have

const FUEL = "fuel"; // coal to burn, kept apart from coal to craft with
const itemOf = (key: string) => (key === FUEL ? "coal" : key);
const nameOf = (key: string) => (key === FUEL ? "Coal for fuel" : item(key).name);

const have = new Map<string, number>();
try {
  for (const [key, n] of Object.entries(JSON.parse(store.get("have") ?? "{}"))) {
    if (typeof n === "number" && n > 0) have.set(key, n);
  }
} catch {
  // Unreadable, so start from nothing.
}

interface Row {
  key: string;
  need: number;
  node: HTMLElement;
  paint: () => void;
}
let rows: Row[] = [];
const leftOf = ({ key, need }: { key: string; need: number }) => Math.max(0, need - (have.get(key) ?? 0));

function setHave(key: string, n: number) {
  if (n > 0) have.set(key, n);
  else have.delete(key);
  store.set("have", JSON.stringify(Object.fromEntries(have)));
  rows.find((row) => row.key === key)?.paint();
  paintProgress();
}

function paintProgress() {
  const done = rows.filter((row) => !leftOf(row)).length;
  $("done").textContent = rows.length ? `${done} of ${rows.length} done` : "";
  $("reset").hidden = !rows.some(({ key }) => have.has(key));
}

let ids = 0;
function row(key: string, need: number): Row {
  const id = itemOf(key);
  const node = make("li", "row");
  const tick = make("input") as HTMLInputElement;
  tick.type = "checkbox";
  tick.id = `have-${++ids}`;
  const label = make("label", "", nameOf(key)) as HTMLLabelElement;
  label.htmlFor = tick.id;
  const how = make("p", "how");
  const needed = make("p", "need", number(need));

  // Big amounts step by the stack, and the buttons say so.
  const size = stackSize(id);
  const step = need > size ? size : 1;
  const amount = make("input") as HTMLInputElement;
  amount.type = "text";
  amount.inputMode = "numeric";
  amount.placeholder = "0";
  amount.setAttribute("aria-label", `${nameOf(key)}: how many you have`);
  const button = (sign: string, by: number) => {
    const b = make("button", "", step > 1 ? `${sign}${step}` : sign) as HTMLButtonElement;
    b.type = "button";
    b.setAttribute("aria-label", `${nameOf(key)}: ${by > 0 ? "add" : "take away"} ${step}`);
    b.onclick = () => {
      const now = have.get(key) ?? 0;
      setHave(key, by > 0 ? Math.max(now, Math.min(need, now + by)) : Math.max(0, now + by));
    };
    return b;
  };
  const stepper = make("div", "have");
  stepper.append(button("−", -step), amount, button("+", step));

  const left = make("p", "left");
  let before = 0; // unticking goes back to the amount from before the tick
  tick.onchange = () => {
    if (tick.checked) before = have.get(key) ?? 0;
    setHave(key, tick.checked ? need : before < need ? before : 0);
  };
  amount.oninput = () => setHave(key, Number(amount.value.replace(/\D/g, "").slice(0, 7)));
  amount.onblur = () => paint();

  const paint = () => {
    const now = have.get(key) ?? 0;
    const missing = Math.max(0, need - now);
    tick.checked = !missing;
    node.classList.toggle("done", !missing);
    // Don't fight someone who is halfway through typing.
    if (document.activeElement !== amount) amount.value = now ? String(now) : "";
    how.textContent = key === FUEL ? "for the furnace, 8 items to each" : hint(id, missing);
    left.replaceChildren(make("strong", "", number(missing)), make("span", "", inStacks(missing, id)));
  };
  paint();
  const words = make("div", "words");
  words.append(label, how);
  node.append(tick, words, needed, stepper, left);
  return { key, need, node, paint };
}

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

  const lists = GROUPS.map(([source, title]) => {
    const own = result.gather.filter(({ id }) => item(id).from === source).map(({ id, count }) => row(id, count));
    if (source === "mine" && result.coal) own.push(row(FUEL, result.coal));
    return { title, own };
  }).filter(({ own }) => own.length);
  rows = lists.flatMap(({ own }) => own);
  $("materials").replaceChildren(
    ...lists.map(({ title, own }) => {
      const group = make("section");
      const list = make("ul");
      list.append(...own.map(({ node }) => node));
      group.append(make("h3", "", title), list);
      return group;
    }),
    ...(rows.length ? [] : [make("p", "empty", "Nothing yet. Paste a build plan, or start from the sample.")]),
  );
  paintProgress();
  $("heads").hidden = !rows.length;

  const woodName = item(`${wood}_planks`).name.replace(" Planks", "").toLowerCase();
  const notes = [
    rows.some(({ key }) => item(itemOf(key)).mob) && "Mob counts are averages, without Looting.",
    result.usedAnyWood && `Parts that can be made of any wood are counted as ${woodName}.`,
  ].filter(Boolean);
  $("notes").hidden = !notes.length;
  $("notes").textContent = notes.join(" ");
  $("copy").hidden = !rows.length;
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
  build: "Build",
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
$("reset").onclick = () => {
  for (const { key } of rows) setHave(key, 0);
};
// Copies what is still left to get.
$("copy").onclick = async () => {
  const lines = rows.filter(leftOf).map((r) => {
    const stacks = inStacks(leftOf(r), itemOf(r.key));
    return `${number(leftOf(r))} ${nameOf(r.key)}${stacks ? ` (${stacks})` : ""}`;
  });
  const copied = await navigator.clipboard.writeText(lines.join("\n") || "Everything is gathered.").then(
    () => true,
    () => false,
  );
  $("copy").textContent = copied ? "Copied" : "Copy failed";
  setTimeout(() => ($("copy").textContent = "Copy list"), 1600);
};

$("edition").textContent = `Recipes from Minecraft: Java Edition ${VERSION}.`;
stonecutter.checked = store.get("stonecutter") !== "no";
text.value = store.get("plan") ?? SAMPLE;
update();
