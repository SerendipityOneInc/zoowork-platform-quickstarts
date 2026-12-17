import { requirementsSchema, type Requirements } from "./catalog.js";
export function confirmedRequirements(
  text: string,
  previous: Requirements,
): Requirements {
  const next = { ...previous, filters: { ...previous.filters } };
  const budget =
    /\bbudget\s*(?:(?:limit|cap|maximum|of|is|to|at|down to|lowered to|reduced to|changed to|set to)\s*)*(?:CNY\s*|RMB\s*|¥\s*)?(\d+(?:,\d{3})*(?:\.\d{1,2})?)/i.exec(
      text,
    );
  if (budget)
    next.maxPriceMinor = Math.round(
      Number(budget[1]!.replaceAll(",", "")) * 100,
    );
  const categories = [
    ...text.matchAll(/\b(laptops?|monitors?|headphones?)\b/gi),
  ].map((m) => m[1]!.toLowerCase().replace(/s$/, ""));
  if (new Set(categories).size === 1)
    next.category =
      categories[0] === "laptop"
        ? "laptop"
        : categories[0] === "monitor"
          ? "monitor"
          : "headphones";
  const ramGB = findRamGB(text);
  if (ramGB !== undefined && next.category === "laptop")
    next.filters.minRamGB = ramGB;
  const weight =
    /\b(?:no more than|at most|under|below|less than|maximum(?: weight)?(?: of)?|max(?: weight)?)\s*(\d+(?:\.\d+)?)\s*kg\b/i.exec(
      text,
    );
  if (weight) next.filters.maxWeightKg = Number(weight[1]);
  if (next.category !== "laptop") delete next.filters.minRamGB;
  if (next.category !== "monitor") {
    delete next.filters.minRefreshHz;
    delete next.filters.minUsbPowerW;
  }
  if (next.category !== "headphones") delete next.filters.anc;
  return requirementsSchema.parse(next);
}

// Finds RAM in "16 GB RAM", "16GB of memory", "RAM: 16 GB" or "memory at least 32GB".
// A linear scan instead of one regex, whose `\s*(of|:)?\s*` backtracks
// quadratically on long runs of spaces.
function findRamGB(text: string): number | undefined {
  for (let start = 0; start < text.length; start++) {
    const wordStart =
      /\w/.test(text[start]!) && !/\w/.test(text[start - 1] ?? "");
    if (!wordStart) continue;
    const gb =
      sizeThenRam(new Cursor(text, start)) ??
      ramThenSize(new Cursor(text, start));
    if (gb !== undefined) return gb;
  }
  return undefined;
}

// "16 GB RAM", "16GB of memory"
function sizeThenRam(c: Cursor): number | undefined {
  const gb = c.number();
  if (gb === undefined) return undefined;
  c.skipSpaces();
  if (!c.take("gb") || c.skipSpaces() === 0) return undefined;
  const beforeOf = c.at;
  if (!(c.take("of") && c.skipSpaces() > 0)) c.at = beforeOf;
  return c.take("ram", "memory") && c.atWordEnd() ? gb : undefined;
}

// "RAM: 16 GB", "memory at least 32GB"
function ramThenSize(c: Cursor): number | undefined {
  if (!c.take("ram", "memory")) return undefined;
  c.skipSpaces();
  c.take("of", "at least", "minimum", ":");
  c.skipSpaces();
  const gb = c.number();
  c.skipSpaces();
  return gb !== undefined && c.take("gb") && c.atWordEnd() ? gb : undefined;
}

class Cursor {
  constructor(
    private readonly text: string,
    public at: number,
  ) {}
  /** Consumes the first of `words` found here, ignoring case. */
  take(...words: string[]): boolean {
    for (const word of words) {
      if (
        this.text.slice(this.at, this.at + word.length).toLowerCase() === word
      ) {
        this.at += word.length;
        return true;
      }
    }
    return false;
  }
  skipSpaces(): number {
    return this.skipWhile(/\s/);
  }
  number(): number | undefined {
    const from = this.at;
    const length = this.skipWhile(/\d/);
    return length > 0 ? Number(this.text.slice(from, this.at)) : undefined;
  }
  atWordEnd(): boolean {
    return !/\w/.test(this.text[this.at] ?? "");
  }
  /** Advances past characters matching the single-character `pattern`. */
  private skipWhile(pattern: RegExp): number {
    const from = this.at;
    while (pattern.test(this.text[this.at] ?? "")) this.at++;
    return this.at - from;
  }
}
