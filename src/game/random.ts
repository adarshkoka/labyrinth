/**
 * Seeded randomness. The same seed always gives the same results.
 * `state` can be saved and restored so a loaded game carries on exactly where it left off.
 */
export class Random {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  getState(): number {
    return this.state;
  }

  /** A number from 0 up to, but not including, 1 (mulberry32). */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** A whole number from 0 to max - 1, each equally likely. */
  below(max: number): number {
    return Math.floor(this.next() * max);
  }

  /** True `chance` times out of 100. */
  percent(chance: number): boolean {
    return this.next() * 100 < chance;
  }

  /** One item, each equally likely. */
  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new Error("Cannot pick from an empty list");
    return items[this.below(items.length)] as T;
  }

  /** One item, where an item's chance is its weight divided by the total of all weights. */
  pickWeighted<T>(items: readonly T[], weightOf: (item: T) => number): T {
    const total = items.reduce((sum, item) => sum + weightOf(item), 0);
    if (total <= 0) throw new Error("Cannot pick when every weight is 0");
    let roll = this.below(total);
    for (const item of items) {
      roll -= weightOf(item);
      if (roll < 0) return item;
    }
    throw new Error("Weights must be whole numbers of 0 or more");
  }

  /** `count` different items chosen at random, kept in their original order. */
  sample<T>(items: readonly T[], count: number): T[] {
    const indexes = items.map((_, i) => i);
    while (indexes.length > count) indexes.splice(this.below(indexes.length), 1);
    return indexes.map((i) => items[i] as T);
  }
}
