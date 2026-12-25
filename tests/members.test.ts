import { describe, expect, it } from "vitest";
import realData from "../src/game/data/members.json";
import {
  findDataProblems,
  fullName,
  generateMember,
  generateName,
  generateTraits,
  type MemberData,
  type TraitData,
} from "../src/game/members";
import { Random } from "../src/game/random";

// Neutral stand-ins for checking the rules. Never used by the game itself.
const titles = (c: string) => ({
  PayOverTime: [`${c}-over-1`, `${c}-over-2`],
  PayOnce: [`${c}-once-1`],
  PayFree: [`${c}-free-1`],
});
const testData = (): MemberData => ({
  names: { first: ["F1", "F2", "F3"], last: ["L1", "L2", "L3"] },
  classes: [
    { name: "A", health: 1, titles: titles("A") },
    { name: "B", health: 2, titles: titles("B") },
    { name: "C", health: 3, titles: titles("C") },
  ],
  memberTypeWeights: { PayOverTime: 2, PayOnce: 1, PayFree: 1 },
  traits: Array.from({ length: 8 }, (_, i) => ({ name: `T${i}`, chance: 30 })),
});
const make = (count: number, seed = 1, data = testData()) => {
  const random = new Random(seed);
  return Array.from({ length: count }, () => generateMember(data, new Set(), random));
};
const share = <T>(items: T[], test: (item: T) => boolean) =>
  items.filter(test).length / items.length;

describe("randomness", () => {
  it("gives the same members for the same seed", () => {
    expect(make(50, 7)).toEqual(make(50, 7));
    expect(make(50, 7)).not.toEqual(make(50, 8));
  });
  it("carries on from a saved state", () => {
    const a = new Random(3);
    a.next();
    const b = new Random(a.getState());
    expect(b.next()).toBe(a.next());
  });
});

describe("names", () => {
  it("never repeats a full name until every combination is used, then allows reuse", () => {
    const { names } = testData();
    const random = new Random(1);
    const taken = new Set<string>();
    for (let i = 0; i < 9; i++) {
      const name = fullName(generateName(names, taken, random));
      expect(taken.has(name)).toBe(false);
      taken.add(name);
    }
    expect(taken.size).toBe(9);
    expect(taken.has(fullName(generateName(names, taken, random)))).toBe(true);
  });
});

describe("class, member type and health", () => {
  const members = make(20000);
  it("makes every class equally likely", () => {
    for (const c of ["A", "B", "C"])
      expect(share(members, (m) => m.className === c)).toBeCloseTo(1 / 3, 1);
  });
  it("uses the member type weights", () => {
    expect(share(members, (m) => m.memberType === "PayOverTime")).toBeCloseTo(0.5, 1);
    expect(share(members, (m) => m.memberType === "PayFree")).toBeCloseTo(0.25, 1);
  });
  it("picks a title that belongs to the member's class and type", () => {
    const { classes } = testData();
    for (const m of members)
      expect(classes.find((c) => c.name === m.className)?.titles[m.memberType]).toContain(m.title);
  });
  it("starts members at full health, set by class", () => {
    const expected: Record<string, number> = { A: 1, B: 2, C: 3 };
    for (const m of members)
      expect(m.health).toEqual({ current: expected[m.className], max: expected[m.className] });
  });
});

describe("traits", () => {
  const roll = (traits: TraitData[], className = "A", count = 10000) => {
    const random = new Random(1);
    return Array.from({ length: count }, () => generateTraits(traits, className, random));
  };
  it("gives 1 to 4 traits with no repeats", () => {
    for (const traits of roll(testData().traits)) {
      expect(traits.length).toBeGreaterThanOrEqual(1);
      expect(traits.length).toBeLessThanOrEqual(4);
      expect(new Set(traits).size).toBe(traits.length);
    }
  });
  it("rolls again when none come up", () => {
    expect(roll([{ name: "Rare", chance: 1 }], "A", 200).every((t) => t.length === 1)).toBe(true);
  });
  it("keeps 4 at random when more come up", () => {
    const all = Array.from({ length: 8 }, (_, i) => ({ name: `T${i}`, chance: 100 }));
    const rolls = roll(all);
    expect(rolls.every((t) => t.length === 4)).toBe(true);
    for (const { name } of all) expect(share(rolls, (t) => t.includes(name))).toBeCloseTo(0.5, 1);
  });
  it("uses a class's own chance instead of the normal one", () => {
    const traits: TraitData[] = [
      { name: "Always", chance: 100 },
      { name: "Special", chance: 0, classChance: { B: 100 } },
    ];
    expect(roll(traits, "A", 100).every((t) => !t.includes("Special"))).toBe(true);
    expect(roll(traits, "B", 100).every((t) => t.includes("Special"))).toBe(true);
  });
});

describe("data files", () => {
  it("accepts complete data and refuses to make members from incomplete data", () => {
    expect(findDataProblems(testData())).toEqual([]);
    const broken = testData();
    broken.classes[0]!.health = null;
    expect(findDataProblems(broken)).toEqual(["A: no health yet"]);
    expect(() => make(1, 1, broken)).toThrow("no health yet");
  });
  it("catches chances that aren't whole numbers, and traits that can never come up", () => {
    const data = testData();
    data.memberTypeWeights.PayOnce = 1.5;
    data.traits = [{ name: "Never", chance: 0 }];
    const problems = findDataProblems(data);
    expect(problems.some((p) => p.includes("PayOnce's chance"))).toBe(true);
    expect(problems.some((p) => p.includes("every trait has a chance of 0"))).toBe(true);
  });
  it("has the three starting classes from the design doc", () => {
    expect(realData.classes.map((c) => c.name)).toEqual(["Knight", "Cleric", "Sorcerer"]);
  });
});
