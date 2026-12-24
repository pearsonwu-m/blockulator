import { findItem } from "./names";
import { stackSize } from "./catalog";

const WORDS: Record<string, number> = {
  half: 0.5, a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, dozen: 12, fifteen: 15, sixteen: 16, twenty: 20,
};
export const NUMBER = `(?:\\d{1,3}(?:,\\d{3})+|\\d+(?:\\.\\d+)?k?|${Object.keys(WORDS).join("|")})`;
export const toNumber = (text: string) => WORDS[text] ?? Number(text.replace(/[,k]/g, "")) * (text.endsWith("k") ? 1000 : 1);

const UNITS: [RegExp, number][] = [
  [/^(?:double|large) chests?\b/, 54], // in stacks
  [/^(?:chests?|shulker boxe?s?|shulkers?)\b/, 27],
  [/^stacks?\b/, 1],
];

interface Term {
  value: number;
  stacks?: number; // set when counted in stacks, chests or shulker boxes
}

export interface Amount {
  terms: Term[];
  rest: string;
}

export const count = ({ terms }: Amount, id: string) =>
  Math.ceil(terms.reduce((sum, t) => sum + t.value * (t.stacks ? t.stacks * stackSize(id) : 1), 0) - 1e-9);

/** Reads "3 stacks + 24 of oak logs" from the front. */
export function leading(text: string): Amount | undefined {
  const terms: Term[] = [];
  let rest = text.replace(/^x\s*(?=\d)/, "");
  for (;;) {
    const number = rest.match(new RegExp(`^(${NUMBER})(?:\\s*[x×](?=\\s|$)|(?=\\s|$))\\s*(?:(?:a|an)\\s+(?=stack|dozen))?`));
    if (!number) break;
    const after = rest.slice(number[0].length);
    const unit = UNITS.find(([pattern]) => pattern.test(after));
    // "2 chests" and "4 chest minecarts" are items; "2 chests of glass" is an amount.
    const isUnit = unit && (unit[1] === 1 || !findItem(after));
    if (isUnit) {
      terms.push({ value: toNumber(number[1]!), stacks: unit[1] });
      rest = after.replace(unit[0], "").trim();
    } else {
      terms.push({ value: toNumber(number[1]!) });
      rest = after.trim();
      if (/^dozen\b/.test(rest)) {
        terms.at(-1)!.value *= 12;
        rest = rest.slice(5).trim();
      }
    }
    // Only stacks and chests can be followed by a second amount.
    const more = isUnit && rest.match(new RegExp(`^(?:\\+|&|and|,|plus)?\\s*(?=${NUMBER}(?:\\s|$))`));
    if (!more) break;
    rest = rest.slice(more[0].length);
  }
  return terms.length ? { terms, rest: rest.replace(/^of\s+/, "").trim() } : undefined;
}

/** Reads "oak stairs x12", "Oak Stairs: 3 stacks" or "lantern - 12" from the end. */
export function trailing(text: string): Amount | undefined {
  const split = new RegExp(`(?:\\s*[x×:=–—-]\\s*|\\s+)(?=${NUMBER}(?:\\s|$))`, "g");
  for (const match of text.matchAll(split)) {
    const amount = leading(text.slice(match.index + match[0].length));
    if (amount && !amount.rest) return { terms: amount.terms, rest: text.slice(0, match.index).trim() };
  }
  return undefined;
}
