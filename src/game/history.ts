import { FACTIONS, RULES, factionData } from "./data";
import { beside, buildMaze, SIDES } from "./maze";
import type { Random } from "./random";
import type { FactionState, Hero, World } from "./state";

const EPITHETS = [
  "the Unbowed",
  "Twice-Buried",
  "of the Red Stair",
  "the Quiet",
  "Wall-Breaker",
  "the Ember-Eyed",
  "Last at the Bridge",
  "the Merciless",
  "Oathkeeper",
  "Who Walked Back",
];
const BLADES = [
  "Widow's Answer",
  "The Long Apology",
  "Hearthsbane",
  "Second Dawn",
  "The Patient Edge",
  "Kingmaker",
  "Mercy",
  "The Unpaid Debt",
  "Oxsplitter",
  "Nightwarden",
];
const FORMS = ["sword", "axe", "spear", "mace", "knives", "staff"];

const short = (id: string) => factionData(id).name;
/** The name as it reads in the middle of a sentence. */
const mid = (id: string) => factionData(id).name.replace(/^The /, "the ");
/** Named faults and pacts, so the chronicle doesn't repeat itself. */
const PACTS = [
  "swore a pact against the dark",
  "sealed a marriage alliance",
  "agreed to share the deep wells",
  "burned a hundred years of grudges in one night",
];
export const factionState = (world: World, id: string) =>
  world.factions.find((f) => f.id === id) as FactionState;
export const holdings = (world: World, id: string) =>
  world.regions.flatMap((r, i) => (r.holder === id ? [i] : []));

/** Regions that share a border. */
export function borders(world: Pick<World, "size" | "cells">, region: number): number[] {
  const found = new Set<number>();
  world.cells.forEach((cell, i) => {
    if (cell.region !== region) return;
    for (const side of SIDES) {
      const next = beside(world, i, side);
      const other = next < 0 ? -1 : world.cells[next]!.region;
      if (other >= 0 && other !== region) found.add(other);
    }
  });
  return [...found];
}

const shiftRelation = (world: World, a: string, b: string, by: number) => {
  for (const [x, y] of [
    [a, b],
    [b, a],
  ] as const) {
    const f = factionState(world, x);
    f.relations[y] = Math.max(-100, Math.min(100, (f.relations[y] ?? 0) + by));
  }
};
const tell = (world: World, text: string, ...factions: string[]) =>
  world.chronicle.push({ year: world.year, text, factions });

const livingHero = (world: World, id: string) =>
  world.heroes.find((h) => h.faction === id && h.died === null);

function raiseHero(world: World, id: string, random: Random): Hero {
  const f = factionData(id);
  const used = new Set(world.heroes.flatMap((h) => [h.name, h.weapon, h.epithet]));
  const fresh = (items: string[]) => {
    const left = items.filter((i) => !used.has(i));
    return random.pick(left.length > 0 ? left : items);
  };
  let name = "";
  for (let i = 0; i < 20 && (name === "" || used.has(name)); i++)
    name = `${random.pick(f.first)} ${random.pick(f.last)}`;
  const hero: Hero = {
    id: world.heroes.length,
    name,
    faction: id,
    epithet: fresh(EPITHETS),
    born: world.year - 20 - random.below(15),
    died: null,
    deeds: [],
    weapon: `${fresh(BLADES)}|${random.pick(FORMS)}`,
  };
  world.heroes.push(hero);
  return hero;
}
const loseHero = (world: World, hero: Hero, how: string) => {
  hero.died = world.year;
  hero.deeds.push(how);
};

function war(world: World, a: string, b: string, random: Random) {
  const contested = holdings(world, b).filter((r) =>
    borders(world, r).some((n) => world.regions[n]!.holder === a),
  );
  const target = random.pick(contested.length > 0 ? contested : holdings(world, b));
  const place = world.regions[target]!.name;
  const heroA = livingHero(world, a);
  const heroB = livingHero(world, b);
  const fa = factionState(world, a);
  const fb = factionState(world, b);
  const power = (f: FactionState, hero?: Hero) =>
    f.strength * (hero ? 1.25 : 1) * (0.7 + random.next() * 0.6);
  shiftRelation(world, a, b, -25);
  if (power(fa, heroA) > power(fb, heroB) * 1.05) {
    world.regions[target]!.holder = a;
    fa.strength += 4;
    fb.strength = Math.max(8, fb.strength - 14);
    let text = `${short(a)} took ${place} from ${mid(b)}`;
    if (heroA) {
      heroA.deeds.push(`took ${place} from ${mid(b)}`);
      text += `, with ${heroA.name} ${heroA.epithet} at the front`;
    }
    if (heroB && random.next() < 0.55) {
      loseHero(world, heroB, `died holding ${place} against ${mid(a)}`);
      text += `. ${heroB.name} ${heroB.epithet} died holding the line`;
    }
    tell(world, `${text}.`, a, b);
    if (holdings(world, b).length === 0) fall(world, b, a);
  } else {
    fa.strength = Math.max(8, fa.strength - 10);
    fb.strength = Math.max(8, fb.strength - 3);
    let text = `${short(a)} marched on ${place}, and ${mid(b)} threw them back`;
    if (heroB) heroB.deeds.push(`held ${place} against ${mid(a)}`);
    if (heroA && random.next() < 0.5) {
      loseHero(world, heroA, `was cut down outside ${place}`);
      text += `. ${heroA.name} ${heroA.epithet} was cut down outside the walls`;
    }
    tell(world, `${text}.`, a, b);
  }
}
function fall(world: World, id: string, by: string) {
  const f = factionState(world, id);
  f.alive = false;
  f.fell = world.year;
  const hero = livingHero(world, id) ?? null;
  if (hero) loseHero(world, hero, `made the last stand of ${mid(id)}`);
  tell(
    world,
    `${short(id)} fell to ${mid(by)}. Their halls stand empty${hero ? `, and ${hero.name} ${hero.epithet} was buried under them` : ""}.`,
    id,
    by,
  );
}

/** One turn of history. Also used, more gently, while the game is being played. */
export function historyTurn(world: World, random: Random, inPlay = false) {
  const alive = world.factions.filter((f) => f.alive);
  const one = random.pick(alive);
  const data = factionData(one.id);
  const mine = holdings(world, one.id);
  const near = [...new Set(mine.flatMap((r) => borders(world, r)))];
  const empty = near.filter((r) => world.regions[r]!.holder === null);
  const others = alive.filter((f) => f.id !== one.id);
  const neighbours = others.filter((f) => near.some((r) => world.regions[r]!.holder === f.id));
  const worst = neighbours.toSorted((a, b) => one.relations[a.id]! - one.relations[b.id]!)[0];
  const canFall = (id: string) =>
    alive.length > (inPlay ? 99 : 4) || holdings(world, id).length > 1;
  const friend = others.toSorted((a, b) => one.relations[b.id]! - one.relations[a.id]!)[0];
  const options: { weight: number; run: () => void }[] = [
    {
      weight: empty.length > 0 && !inPlay ? 5 : 0,
      run: () => {
        const r = random.pick(empty);
        world.regions[r]!.holder = one.id;
        tell(
          world,
          `${short(one.id)} settled ${world.regions[r]!.name}, which had belonged to nobody.`,
          one.id,
        );
      },
    },
    {
      weight:
        worst && one.relations[worst.id]! < 10 && canFall(worst.id)
          ? (data.drive === "conquest" ? 5 : 2.5) * (world.year < 48 ? 0.12 : 1)
          : 0,
      run: () => war(world, one.id, worst!.id, random),
    },
    {
      weight: friend && one.relations[friend.id]! > 15 ? 1.6 : 0,
      run: () => {
        shiftRelation(world, one.id, friend!.id, 20);
        one.strength += 3;
        friend!.strength += 3;
        tell(
          world,
          `${short(one.id)} and ${mid(friend!.id)} ${random.pick(PACTS)}.`,
          one.id,
          friend!.id,
        );
      },
    },
    {
      weight: friend && one.relations[friend.id]! > 40 ? 0.7 : 0,
      run: () => {
        shiftRelation(world, one.id, friend!.id, -90);
        tell(
          world,
          `${short(one.id)} broke faith with ${mid(friend!.id)} over ${random.pick(["a poisoned well", "a stolen relic", "a broken betrothal", "an unpaid ransom"])}.`,
          one.id,
          friend!.id,
        );
      },
    },
    {
      weight: livingHero(world, one.id) ? 0 : 2.2,
      run: () => {
        const hero = raiseHero(world, one.id, random);
        tell(world, `${hero.name}, called ${hero.epithet}, rose among ${mid(one.id)}.`, one.id);
      },
    },
    {
      weight: 1.2,
      run: () => {
        one.strength += 9;
        const boon = random.pick(
          {
            faith: [
              "a season of miracles",
              "a flood of pilgrims",
              "the finding of a saint's bones",
              "a prophecy that came true",
            ],
            conquest: [
              "a generation of soldiers",
              "the founding of a war school",
              "tribute from the outer halls",
              "a victory worth a feast day",
            ],
            craft: [
              "a great invention",
              "a boom in the glass trade",
              "the opening of a new academy",
              "a bridge that finally held",
            ],
            gold: [
              "a run of rich contracts",
              "a silver seam",
              "a year with no debts",
              "the best recruiting in memory",
            ],
          }[data.drive],
        );
        tell(world, `${short(one.id)} enjoyed ${boon}.`, one.id);
      },
    },
    {
      weight: 0.9,
      run: () => {
        one.strength = Math.max(8, one.strength - 12);
        tell(
          world,
          `${random.pick(["Stone-fever", "Famine", "A collapse", "The shifting of the walls"])} struck ${world.regions[random.pick(mine)]!.name}, weakening ${mid(one.id)}.`,
          one.id,
        );
      },
    },
  ];
  random.pickWeighted(options, (o) => Math.round(o.weight * 10)).run();
  // Heroes grow old.
  for (const hero of world.heroes)
    if (hero.died === null && world.year - hero.born > 62)
      loseHero(world, hero, "died of old age, which surprised everyone");
}

export function buildWorld(random: Random) {
  const maze = buildMaze(random);
  const world: World = {
    size: maze.size,
    cells: maze.cells,
    home: maze.home,
    gate: maze.gate,
    regions: maze.hearts.map((heart, i) => ({ name: FACTIONS.regions[i]!, holder: null, heart })),
    factions: FACTIONS.factions.map((f) => ({
      id: f.id,
      alive: true,
      strength: 30 + random.below(12),
      relations: Object.fromEntries(
        FACTIONS.factions
          .filter((o) => o.id !== f.id)
          .map((o) => [
            o.id,
            (f.enemies.includes(o.id) || o.enemies.includes(f.id) ? -40 : 0) +
              (f.allies.includes(o.id) || o.allies.includes(f.id) ? 35 : 0),
          ]),
      ),
      standing: 0,
      met: false,
    })),
    heroes: [],
    chronicle: [],
    year: 0,
  };
  const spots = random.sample(
    world.regions.map((_, i) => i),
    FACTIONS.factions.length,
  );
  for (const f of world.factions) {
    const r = spots.splice(random.below(spots.length), 1)[0]!;
    world.regions[r]!.holder = f.id;
    tell(
      world,
      `${short(f.id)} came down into the labyrinth and settled ${world.regions[r]!.name}.`,
      f.id,
    );
  }
  const { years, step } = RULES.history;
  while (world.year < years) {
    world.year += step;
    historyTurn(world, random);
    if (random.next() < 0.5) historyTurn(world, random);
  }
  // Something always lies in ruins by the time the guild's story starts.
  if (world.factions.every((f) => f.alive)) {
    const weakest = world.factions.toSorted((a, b) => a.strength - b.strength)[0]!;
    const rival = world.factions
      .filter((f) => f !== weakest)
      .toSorted((a, b) => weakest.relations[a.id]! - weakest.relations[b.id]!)[0]!;
    for (const r of holdings(world, weakest.id)) world.regions[r]!.holder = rival.id;
    fall(world, weakest.id, rival.id);
  }
  // Every fallen faction left at least one name worth fearing.
  for (const f of world.factions)
    if (!f.alive && !world.heroes.some((h) => h.faction === f.id)) {
      const hero = raiseHero(world, f.id, random);
      hero.born = f.fell! - 40;
      loseHero(world, hero, `made the last stand of ${mid(f.id)}`);
      hero.died = f.fell!;
    }
  // The famous dead lie in the tombs, nearest first to those who died most recently.
  const tombs = world.cells.flatMap((c, i) => (c.kind === "tomb" ? [i] : []));
  const dead = world.heroes.filter((h) => h.died !== null).toSorted((a, b) => b.died! - a.died!);
  for (const hero of dead.slice(0, 7)) {
    if (tombs.length === 0) break;
    world.cells[tombs.splice(random.below(tombs.length), 1)[0]!]!.legend = hero.id;
  }
  // An unheld region's city is only ruins.
  for (const r of world.regions) if (r.holder === null) world.cells[r.heart]!.kind = "ruin";
  return { world, lairs: maze.lairs };
}
