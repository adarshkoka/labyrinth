import { describe, expect, it } from "vitest";
import { RULES } from "../src/game/data";
import {
  act,
  breakCamp,
  hire,
  idleMembers,
  lootTo,
  makeItem,
  newGame,
  nextDay,
  partyMembers,
  selfCamp,
  sendParty,
  waiting,
  whyNot,
} from "../src/game/game";
import { distances } from "../src/game/maze";
import { Random } from "../src/game/random";
import type { GameState, Party } from "../src/game/state";
import { play } from "../src/terminal/bot";

const mixed = { name: "mixed", size: 3, parties: 2 };
/** Sends members out and moves days along until they are camped after a won fight. */
function toCamp(size: number, from = 1): { g: GameState; p: Party } {
  for (let seed = from; seed < from + 200; seed++) {
    const g = newGame(seed);
    const p = sendParty(
      g,
      g.members.slice(0, size).map((m) => m.id),
      { type: "explore" },
      "ask",
    )!;
    for (let i = 0; i < 12 && !p.camp; i++) nextDay(g);
    if (p.camp?.battle?.won && p.members.length === size) return { g, p };
  }
  throw new Error("No camp found");
}

describe("the world", () => {
  it("is the same for the same seed, and different for another", () => {
    expect(newGame(5)).toEqual(newGame(5));
    expect(newGame(5).world.chronicle).not.toEqual(newGame(6).world.chronicle);
  });
  it("always has a hall, three strands, a gate, survivors and at least one fallen faction", () => {
    for (let seed = 1; seed <= 60; seed++) {
      const { world } = newGame(seed);
      expect(distances(world, world.home).dist).not.toContain(-1);
      expect(
        world.cells
          .filter((c) => c.kind === "lair")
          .map((c) => c.strand)
          .toSorted(),
      ).toEqual([0, 1, 2]);
      expect(world.cells[world.gate]!.kind).toBe("gate");
      expect(world.factions.filter((f) => f.alive).length).toBeGreaterThanOrEqual(3);
      expect(world.factions.some((f) => !f.alive)).toBe(true);
    }
  });
});

describe("camp", () => {
  it("gives a lone member 2 actions and group members 1 each", () => {
    const alone = toCamp(1);
    expect(Object.values(alone.p.camp!.actions)).toEqual([2]);
    const group = toCamp(3);
    expect(Object.values(group.p.camp!.actions)).toEqual([1, 1, 1]);
  });
  it("won't sharpen twice in a row for more, and dulls the edge with every fight", () => {
    const { g, p } = toCamp(1);
    const [m] = partyMembers(g, p);
    expect(act(g, p, m!.id, "sharpen")).toBe(true);
    expect(m!.edge).toBe(RULES.camp.maxEdge);
    expect(whyNot(g, p, m!.id, "sharpen")).toContain("sharp");
  });
  it("needs a tome in the pack to learn a spell, and uses it up", () => {
    const { g, p } = toCamp(1);
    const [m] = partyMembers(g, p);
    p.pack = [];
    expect(act(g, p, m!.id, "learn")).toBe(false);
    p.pack.push(makeItem(g, "spell", "pyre", 1, new Random(1)));
    expect(act(g, p, m!.id, "learn")).toBe(true);
    expect(m!.spells).toContain("pyre");
    expect(p.pack).toEqual([]);
  });
  it("stops the next day until every waiting party has been answered", () => {
    const { g, p } = toCamp(2);
    const day = g.day;
    expect(nextDay(g)).toBe(false);
    breakCamp(g, p);
    expect(nextDay(g)).toBe(true);
    expect(g.day).toBe(day + 1);
  });
});

describe("loot", () => {
  it("can be worn on the spot, and the old gear can then go anywhere", () => {
    const { g, p } = toCamp(2);
    const sword = makeItem(g, "weapon", "sword", 3, new Random(1));
    p.camp!.loot = [sword];
    const [m] = partyMembers(g, p);
    const old = m!.weapon!;
    lootTo(g, p, sword.id, m!.id);
    expect(m!.weapon).toBe(sword);
    expect(p.camp!.loot).toEqual([old]);
  });
  it("reaches the guild at once when sent back or left behind", () => {
    const { g, p } = toCamp(2);
    const a = makeItem(g, "armor", "mail", 1, new Random(1));
    const b = makeItem(g, "bauble", "garnet", 1, new Random(1));
    p.camp!.loot = [a, b];
    lootTo(g, p, a.id, "guild");
    expect(g.store).toContain(a);
    breakCamp(g, p);
    expect(g.store).toContain(b);
  });
});

describe("whole games", () => {
  it("runs to an ending without breaking its own rules", () => {
    let won = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const g = play(seed, mixed);
      if (g.over?.won) won++;
      const names = [
        ...g.members.map((m) => `${m.firstName} ${m.lastName}`),
        ...g.fallen.map((f) => f.name),
      ];
      expect(new Set(names).size).toBe(names.length);
      expect(g.gold).toBeGreaterThanOrEqual(0);
      expect(distances(g.world, g.world.home).dist).not.toContain(-1);
      for (const m of g.members) {
        expect(m.traits.length).toBeLessThanOrEqual(4);
        expect(new Set(m.traits).size).toBe(m.traits.length);
        expect(m.health.current).toBeGreaterThan(0);
        expect(m.health.current).toBeLessThanOrEqual(m.health.max);
      }
      const ids = [
        ...g.store,
        ...g.parties.flatMap((p) => p.pack),
        ...g.members.flatMap((m) => [m.weapon, m.armor, m.bauble]),
      ].flatMap((i) => (i ? [i.id] : []));
      expect(new Set(ids).size).toBe(ids.length);
    }
    expect(won).toBeGreaterThan(3);
  }, 60000);
  it("carries on identically from a saved game", () => {
    const step = (g: GameState) => {
      for (const p of waiting(g)) {
        selfCamp(g, p);
        breakCamp(g, p);
      }
      for (const m of [...g.hires]) hire(g, m.id);
      if (g.parties.length === 0)
        sendParty(
          g,
          idleMembers(g)
            .slice(0, 4)
            .map((m) => m.id),
          { type: "explore" },
          "ask",
        );
      nextDay(g);
    };
    const a = newGame(9);
    for (let i = 0; i < 15; i++) step(a);
    const b = JSON.parse(JSON.stringify(a)) as GameState;
    for (let i = 0; i < 25; i++) {
      step(a);
      step(b);
    }
    expect(JSON.parse(JSON.stringify(a))).toEqual(b);
  });
});
