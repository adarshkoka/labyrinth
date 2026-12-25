import {
  armorData,
  baubleData,
  classData,
  ELEMENTS,
  ENEMIES,
  factionData,
  FACTIONS,
  ITEMS,
  MEMBERS,
  RULES,
  spellData,
  traitData,
  weaponData,
  type Element,
  type EnemyData,
} from "./data";
import {
  effectsOf,
  enemyFighter,
  fight,
  fullName,
  memberArmor,
  memberDamage,
  memberFighters,
  spellSlots,
  type Fighter,
} from "./combat";
import { buildWorld, factionState, historyTurn, holdings } from "./history";
import { beside, distances, doors, gap, pathTo, setDoor, SIDES } from "./maze";
import { describe, generateName, generateTraits, MAX_TRAITS, MEMBER_TYPES } from "./members";
import { Random } from "./random";
import type {
  Battle,
  Camp,
  Cell,
  CellKind,
  GameState,
  GuildMember,
  Heading,
  Item,
  Orders,
  Party,
} from "./state";

export const PLACE: Record<CellKind, string> = {
  hall: "Guild hall",
  passage: "Passage",
  cavern: "Cavern",
  ruin: "Ruins",
  tomb: "Tomb",
  city: "City",
  tavern: "Tavern",
  campfire: "Campfire",
  lair: "Lair",
  gate: "The Gate",
};
export const ELEMENT_NAMES: Record<Element, string> = {
  steel: "Steel",
  fire: "Fire",
  ice: "Ice",
  storm: "Storm",
  dark: "Dark",
  light: "Light",
};
export type Action = "sharpen" | "learn" | "enchant" | "tend" | "scout";

/** Runs `change` with the game's own randomness, so a saved game always continues the same way. */
function withRandom<T>(g: GameState, change: (random: Random) => T): T {
  const random = new Random(g.random);
  const result = change(random);
  g.random = random.getState();
  return result;
}
const say = (g: GameState, text: string, tone?: "good" | "bad" | "labyrinth") => {
  g.log.push({ day: g.day, text, ...(tone && { tone }) });
  if (g.log.length > 160) g.log.splice(0, g.log.length - 160);
};
export const memberById = (g: GameState, id: number) =>
  g.members.find((m) => m.id === id) as GuildMember;
export const partyMembers = (g: GameState, p: Party) => p.members.map((id) => memberById(g, id));
export const idleMembers = (g: GameState) => g.members.filter((m) => m.partyId === null);
/** The region's name as it reads mid-sentence, or nothing for the guild hall. */
export const regionName = (g: GameState, region: number) =>
  g.world.regions[region]?.name.replace(/^The /, "the ") ?? "";
export const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
export const cellName = (g: GameState, cell: number) => {
  const c = g.world.cells[cell]!;
  const region = regionName(g, c.region);
  if (c.kind === "city" && region) return `the city of ${region}`;
  const what = {
    passage: "a passage",
    cavern: "a cavern",
    ruin: "the ruins",
    tomb: "a tomb",
    tavern: "a tavern",
    campfire: "a campfire",
    lair: "a lair",
    gate: "the Gate",
    hall: "the guild hall",
    city: "a city",
  }[c.kind];
  return region && c.kind !== "gate" ? `${what} in ${region}` : what;
};
/** The place with the right little word in front: "at the Gate", "in a tomb in Oxroad". */
export const whereabouts = (g: GameState, cell: number) =>
  `${["gate", "hall", "campfire", "tavern"].includes(g.world.cells[cell]!.kind) ? "at" : "in"} ${cellName(g, cell)}`;
export const holderOf = (g: GameState, cell: number) =>
  g.world.regions[g.world.cells[cell]!.region]?.holder ?? null;
export const isHostile = (g: GameState, faction: string) =>
  factionState(g.world, faction).standing <= RULES.standing.hostile;

// ---------------------------------------------------------------- items

export function makeItem(
  g: GameState,
  kind: Item["kind"],
  base: string,
  tier: number,
  random: Random,
  extra: Partial<Item> = {},
): Item {
  const id = g.nextId++;
  if (kind === "spell")
    return {
      id,
      kind,
      base,
      tier,
      name: `${spellData(base).name} (${random.pick(ITEMS.spellForms)})`,
      ...extra,
    };
  if (kind === "bauble") return { id, kind, base, tier, name: baubleData(base).name, ...extra };
  const what = kind === "weapon" ? weaponData(base).name : armorData(base).name;
  return { id, kind, base, tier, name: `${ITEMS.tiers[tier]!.name} ${what}`, ...extra };
}
function randomItem(g: GameState, depth: number, random: Random, faction?: string): Item {
  const tier = Math.max(0, Math.min(3, Math.floor(depth * 2.6 + random.next() * 1.5 - 0.35)));
  const kind = random.pickWeighted(
    ["weapon", "armor", "bauble", "spell"] as const,
    (k) => ({ weapon: 32, armor: 26, bauble: 16, spell: 26 })[k],
  );
  if (kind === "bauble") return makeItem(g, kind, random.pick(ITEMS.baubles).id, 1, random);
  if (kind === "spell") {
    const own = faction
      ? ITEMS.spells.filter((s) => s.element === factionData(faction).element)
      : [];
    return makeItem(g, kind, random.pick(own.length > 0 ? own : ITEMS.spells).id, 1, random);
  }
  if (kind === "armor") return makeItem(g, kind, random.pick(ITEMS.armors).id, tier, random);
  const item = makeItem(g, kind, random.pick(ITEMS.weapons).id, tier, random);
  if (faction && factionData(faction).element !== "steel") {
    const f = factionData(faction);
    item.element = f.element;
    item.name = `${ITEMS.tiers[tier]!.name} ${f.short} ${weaponData(item.base).name}`;
    item.story = `Made by ${f.name.replace(/^The /, "the ")}`;
  }
  return item;
}
export const itemValue = (item: Item) =>
  item.kind === "bauble"
    ? 45
    : item.kind === "spell"
      ? 40
      : Math.round(ITEMS.tiers[item.tier]!.value * (item.element ? 1.3 : 1));
export function itemText(item: Item): string {
  if (item.kind === "weapon") {
    const w = weaponData(item.base);
    const each = Math.round(w.damage * ITEMS.tiers[item.tier]!.power);
    return `${w.hits > 1 ? `${w.hits} × ${each}` : each} damage. ${w.text}${item.element ? `. Adds ${ELEMENT_NAMES[item.element].toLowerCase()} damage` : ""}`;
  }
  if (item.kind === "armor") {
    const a = armorData(item.base);
    return `${Math.round(a.armor * ITEMS.tiers[item.tier]!.power)} armour. ${a.text}`;
  }
  return item.kind === "bauble"
    ? baubleData(item.base).text
    : `${ELEMENT_NAMES[spellData(item.base).element]}. ${spellData(item.base).text}`;
}
/** Puts an item on a member and returns whatever it replaced. */
export function equip(m: GuildMember, item: Item): Item | null {
  if (item.kind === "spell") return item;
  const old = m[item.kind];
  m[item.kind] = item;
  if (item.kind === "weapon") {
    m.edge = 0;
    m.enchant = null;
  }
  refreshHealth(m);
  return old;
}
function refreshHealth(m: GuildMember) {
  const base = classData(m.className).health as number;
  const max = Math.round(
    base * (1 + (effectsOf(m).hp ?? 0) / 100) * (1 + m.vigor * RULES.promotion.health),
  );
  const missing = m.health.max - m.health.current;
  m.health = { max, current: Math.max(1, Math.min(max, max - missing)) };
}
/** Hands a guild store item to a member who is still at the hall. */
export function giveFromStore(g: GameState, itemId: number, memberId: number) {
  const i = g.store.findIndex((x) => x.id === itemId);
  const m = memberById(g, memberId);
  if (i < 0 || m.partyId !== null || g.store[i]!.kind === "spell") return;
  const [item] = g.store.splice(i, 1);
  const old = equip(m, item!);
  if (old) g.store.push(old);
}
export function takeToStore(g: GameState, memberId: number, slot: "weapon" | "armor" | "bauble") {
  const m = memberById(g, memberId);
  const item = m[slot];
  if (!item || m.partyId !== null) return;
  m[slot] = null;
  if (slot === "weapon") {
    m.edge = 0;
    m.enchant = null;
  }
  refreshHealth(m);
  g.store.push(item);
}
export function sell(g: GameState, itemId: number) {
  const i = g.store.findIndex((x) => x.id === itemId);
  if (i < 0) return;
  g.gold += Math.round(itemValue(g.store[i]!) * RULES.loot.sell);
  g.store.splice(i, 1);
}
export function buy(g: GameState, itemId: number): boolean {
  const i = g.market.findIndex((x) => x.item.id === itemId);
  const offer = g.market[i];
  if (!offer || g.gold < offer.price) return false;
  g.gold -= offer.price;
  g.store.push(offer.item);
  g.market.splice(i, 1);
  return true;
}
/** How much better `item` is than what the member has. Used for auto-equip and hints. */
export function upgradeScore(m: GuildMember, item: Item): number {
  if (item.kind === "spell") return 0;
  const worth = (x: Item | null): number => {
    if (!x) return 0;
    if (x.kind === "bauble") return 5;
    const p = ITEMS.tiers[x.tier]!.power;
    if (x.kind === "weapon") {
      const w = weaponData(x.base);
      const caster = m.spells.length * ((w.effects?.spell ?? 0) / 100) * 9;
      return w.damage * w.hits * p * (x.element ? 1.25 : 1) + (w.pierce ? 1.5 : 0) + caster;
    }
    const a = armorData(x.base);
    return (
      a.armor * p * 2 +
      ((a.effects.spell ?? 0) / 100) * m.spells.length * 9 +
      (a.effects.dodge ?? 0) * 0.2
    );
  };
  return worth(item) - worth(m[item.kind]);
}

// ---------------------------------------------------------------- members

export function newMember(
  g: GameState,
  random: Random,
  origin: string | null,
  options: { famous?: string; tier?: number } = {},
): GuildMember {
  const data = MEMBERS;
  const c = random.pick(data.classes);
  const memberType = options.famous
    ? "PayOnce"
    : random.pickWeighted(MEMBER_TYPES, (t) => data.memberTypeWeights[t] as number);
  const f = origin ? factionData(origin) : null;
  const names = f ? { first: f.first, last: f.last } : data.names;
  const name = generateName(names, new Set(g.usedNames), random);
  if (options.famous) {
    const [first, ...rest] = options.famous.split(" ");
    Object.assign(name, { firstName: first, lastName: rest.join(" ") });
  }
  g.usedNames.push(fullName(name));
  const traits = generateTraits(data.traits, c.name, random, f?.traits);
  if (options.famous && !traits.includes("Leader") && traits.length < MAX_TRAITS)
    traits.push("Leader");
  const m: GuildMember = {
    id: g.nextId++,
    ...name,
    className: c.name,
    memberType,
    title: random.pick(c.titles[memberType]),
    traits,
    health: { current: 1, max: 1 },
    age: 17 + random.below(38),
    origin,
    description: describe(c, fullName(name), random),
    weapon: makeItem(g, "weapon", c.weapon as string, options.tier ?? 0, random),
    armor: makeItem(g, "armor", c.armor as string, options.tier ?? 0, random),
    bauble: null,
    spells: c.spell ? [c.spell] : [],
    edge: 0,
    enchant: null,
    rank: options.famous ? 1 : 0,
    vigor: options.famous ? 1 : 0,
    fights: 0,
    kills: 0,
    joined: g.day,
    pay: 0,
    partyId: null,
  };
  const cost = 1 + (effectsOf(m).cost ?? 0) / 100;
  const between = ([low, high]: number[]) => low! + random.below(high! - low! + 1);
  if (memberType === "PayOverTime") m.pay = Math.round(between(RULES.pay.wage) * cost);
  if (memberType === "PayOnce")
    m.pay = Math.round(between(RULES.pay.once) * cost * (options.famous ? 2.6 : 1));
  refreshHealth(m);
  m.health.current = m.health.max;
  return m;
}
/** A wage mercenary wants the first week up front. */
export const hirePrice = (m: GuildMember) => m.pay;
export function hire(g: GameState, id: number): boolean {
  const i = g.hires.findIndex((m) => m.id === id);
  const m = g.hires[i];
  if (!m || g.gold < hirePrice(m)) return false;
  g.gold -= hirePrice(m);
  m.joined = g.day;
  g.members.push(m);
  g.hires.splice(i, 1);
  say(g, `${fullName(m)} joined the guild`, "good");
  return true;
}
export function dismiss(g: GameState, id: number) {
  const m = memberById(g, id);
  if (!m || m.partyId !== null) return;
  for (const slot of ["weapon", "armor", "bauble"] as const) if (m[slot]) g.store.push(m[slot]!);
  g.members = g.members.filter((x) => x.id !== id);
  say(g, `${fullName(m)} left the guild`);
}
export const weeklyWages = (g: GameState) =>
  g.members.reduce((sum, m) => sum + (m.memberType === "PayOverTime" ? m.pay : 0), 0);
export const canPromote = (m: GuildMember) =>
  m.rank < 2 && m.fights >= RULES.promotion.fights[m.rank]!;
export const promotePrice = (m: GuildMember) => RULES.promotion.cost[m.rank] ?? 0;
export const RANKS = ["", "Veteran", "Master"];
export function promote(g: GameState, id: number, choice: "health" | "trait"): boolean {
  const m = memberById(g, id);
  if (!canPromote(m) || g.gold < promotePrice(m)) return false;
  if (choice === "trait" && m.traits.length >= MAX_TRAITS) return false;
  g.gold -= promotePrice(m);
  if (choice === "trait") {
    withRandom(g, (random) => {
      const good = MEMBERS.traits.filter(
        (t) =>
          !t.earned &&
          !m.traits.includes(t.name) &&
          !["Frail", "Greedy", "Craven"].includes(t.name),
      );
      m.traits.push(random.pick(good).name);
    });
    m.rank++;
    refreshHealth(m);
  } else {
    m.rank++;
    m.vigor++;
    refreshHealth(m);
    m.health.current = m.health.max;
  }
  say(g, `${fullName(m)} is now a ${RANKS[m.rank]} ${m.title}`, "good");
  return true;
}
function earnTrait(g: GameState, m: GuildMember, trait: string) {
  if (m.traits.includes(trait) || m.traits.length >= MAX_TRAITS) return;
  m.traits.push(trait);
  say(g, `${fullName(m)} earned the ${trait} trait`, "good");
}

// ---------------------------------------------------------------- new game

export function newGame(seed: number): GameState {
  const random = new Random(seed);
  const { world, lairs } = buildWorld(random);
  const g: GameState = {
    version: 1,
    seed,
    random: 0,
    nextId: 1,
    day: 1,
    gold: RULES.start.gold,
    members: [],
    fallen: [],
    usedNames: world.heroes.map((h) => h.name),
    hires: [],
    store: [],
    market: [],
    parties: [],
    jobs: [],
    world,
    wrath: 0,
    shifts: 0,
    tide: { hard: null, soft: null },
    dealt: {},
    strands: 0,
    thread: lairs[0]!,
    log: [],
    stats: { fights: 0, won: 0, chambers: 0 },
    over: null,
  };
  reveal(g, world.home);
  for (const next of doors(world, world.home)) reveal(g, next);

  // One faction already knows the guild. Its city is on the map from the start.
  const alive = world.factions.filter((f) => f.alive);
  const near = (id: string) =>
    Math.min(...holdings(world, id).map((r) => gap(world, world.home, world.regions[r]!.heart)));
  const patron = alive.toSorted((a, b) => near(a.id) - near(b.id) || a.id.localeCompare(b.id))[0]!;
  patron.standing = RULES.start.standingWithPatron;
  patron.met = true;
  const heart = holdings(world, patron.id)
    .map((r) => world.regions[r]!.heart)
    .toSorted((a, b) => gap(world, world.home, a) - gap(world, world.home, b))[0]!;
  world.cells[heart]!.scouted = true;

  for (let i = 0; i < RULES.start.members; i++)
    g.members.push(newMember(g, random, i === 0 ? patron.id : null));
  // The founders already signed on; nobody is owed a hiring fee.
  g.store.push(
    makeItem(g, "spell", random.pick(ITEMS.spells).id, 1, random),
    makeItem(g, "bauble", random.pick(ITEMS.baubles).id, 1, random),
  );
  g.random = random.getState();
  withRandom(g, (r) => newWeek(g, r, true));
  say(
    g,
    `The guild has been down here longer than anyone can count. ${factionData(patron.id).name} will still trade with you, and an old map marks the first strand of Ariadne's thread.`,
  );
  return g;
}

// ---------------------------------------------------------------- the week

function newWeek(g: GameState, random: Random, first = false) {
  const known = g.world.factions.filter(
    (f) => f.alive && f.met && f.standing >= RULES.standing.friendly,
  );
  const depth = 0.12 + Math.min(0.75, g.day / 110);

  // Names of people who were never hired can turn up again.
  const passed = new Set(g.hires.map(fullName));
  g.usedNames = g.usedNames.filter((n) => !passed.has(n));
  g.hires = Array.from({ length: 3 }, () =>
    newMember(g, random, random.next() < 0.6 && known.length > 0 ? random.pick(known).id : null),
  );
  const legend = g.world.heroes.find(
    (h) =>
      h.died === null &&
      known.some((f) => f.id === h.faction && f.standing >= 40) &&
      !g.usedNames.includes(`hired:${h.id}`),
  );
  if (legend && random.next() < 0.5) {
    const m = newMember(g, random, legend.faction, { famous: legend.name, tier: 2 });
    m.description = `${legend.name}, called ${legend.epithet}, ${legend.deeds[0] ? `once ${legend.deeds[0]}` : "is already in the chronicle"}.`;
    g.usedNames.push(`hired:${legend.id}`);
    g.hires.unshift(m);
  }
  g.market = known.flatMap((f) =>
    Array.from({ length: 2 }, () => {
      const item = randomItem(g, depth, random, random.next() < 0.4 ? f.id : undefined);
      return {
        item,
        from: f.id,
        price: Math.round(itemValue(item) * (f.standing >= 50 ? 0.85 : 1.1)),
      };
    }),
  );
  offerJobs(g, random);

  if (first) return;

  // Wages.
  const owed = weeklyWages(g);
  if (owed > 0) {
    if (g.gold >= owed) {
      g.gold -= owed;
      say(g, `Paid ${owed} gold in wages`);
    } else {
      for (const m of g.members
        .filter((x) => x.memberType === "PayOverTime")
        .toSorted((a, b) => a.pay - b.pay)) {
        if (g.gold >= m.pay) g.gold -= m.pay;
        else if (!m.traits.includes("Loyal") && m.partyId === null && random.next() < 0.6) {
          g.members = g.members.filter((x) => x !== m);
          say(g, `${fullName(m)} wasn't paid, and walked out`, "bad");
        } else say(g, `${fullName(m)} wasn't paid this week`, "bad");
      }
    }
  }

  // The tide turns: creatures harden against whatever the guild leaned on most.
  const used = ELEMENTS.filter((e) => e !== g.tide.hard).toSorted(
    (a, b) => (g.dealt[b] ?? 0) - (g.dealt[a] ?? 0),
  );
  const hard = used[0]!;
  g.tide = { hard, soft: random.pick(ELEMENTS.filter((e) => e !== hard && e !== "steel")) };
  g.dealt = {};
  say(
    g,
    `The tide turns. Creatures harden against ${ELEMENT_NAMES[hard].toLowerCase()} and soften to ${ELEMENT_NAMES[g.tide.soft!].toLowerCase()}`,
    "labyrinth",
  );

  // History keeps moving while the guild plays.
  if (random.next() < RULES.history.weeklyChance) {
    g.world.year += 1;
    const before = g.world.chronicle.length;
    historyTurn(g.world, random, true);
    for (const entry of g.world.chronicle.slice(before)) say(g, `News: ${entry.text}`);
  }
}

function offerJobs(g: GameState, random: Random) {
  g.jobs = g.jobs.filter((j) => j.taken);
  const known = g.world.factions.filter(
    (f) => f.alive && f.met && f.standing > RULES.standing.hostile,
  );
  for (const f of random.sample(known, 3)) {
    if (g.jobs.some((j) => j.from === f.id)) continue;
    const data = factionData(f.id);
    const reach = 0.25 + Math.min(0.6, g.day / 90);
    const spots = g.world.cells.flatMap((c, i) =>
      ["cavern", "ruin", "passage"].includes(c.kind) &&
      !c.cleared &&
      c.depth <= reach &&
      c.depth > 0.12 &&
      !g.jobs.some((j) => j.cell === i)
        ? [i]
        : [],
    );
    if (spots.length === 0) return;
    const cell = random.pick(spots);
    const c = g.world.cells[cell]!;
    const region = regionName(g, c.region);
    const rivals = g.world.factions.filter(
      (o) => o.alive && o.id !== f.id && (f.relations[o.id] ?? 0) < 0,
    );
    const type =
      rivals.length > 0 && random.next() < 0.4 ? "strike" : c.kind === "ruin" ? "recover" : "hunt";
    const against = type === "strike" ? random.pick(rivals).id : undefined;
    const text =
      type === "strike"
        ? `Break the camp ${factionData(against!).name.replace(/^The /, "the ")} set up in ${region}`
        : type === "recover"
          ? `Bring back a relic ${data.name.replace(/^The /, "the ")} lost in ${region}`
          : `Kill the beast that has been taking travellers from ${data.name.replace(/^The /, "the ")} in ${region}`;
    g.jobs.push({
      id: g.nextId++,
      from: f.id,
      type,
      against,
      cell,
      text,
      taken: false,
      due: g.day + 16,
      gold: Math.round((34 + 90 * c.depth) * (type === "strike" ? 1.25 : 1)),
      standing: type === "strike" ? 16 : 12,
    });
  }
}
export function takeJob(g: GameState, id: number) {
  const job = g.jobs.find((j) => j.id === id);
  if (!job) return;
  job.taken = true;
  g.world.cells[job.cell]!.scouted = true;
}
function changeStanding(g: GameState, faction: string, by: number) {
  const f = factionState(g.world, faction);
  f.standing = Math.max(-100, Math.min(100, Math.round(f.standing + by)));
  if (by > 0)
    for (const o of g.world.factions)
      if (o.alive && o.id !== faction && (o.relations[faction] ?? 0) <= -25)
        o.standing = Math.max(-100, Math.round(o.standing - by * 0.35));
}

// ---------------------------------------------------------------- sending parties out

export function partyName(members: GuildMember[]): string {
  const lead =
    members.find((m) => m.traits.includes("Leader")) ??
    members.toSorted((a, b) => b.rank - a.rank || b.fights - a.fights)[0]!;
  return members.length === 1 ? `${lead.firstName}, alone` : `${lead.firstName}'s party`;
}
export function sendParty(
  g: GameState,
  ids: number[],
  heading: Heading,
  orders: Orders,
  packIds: number[] = [],
): Party | null {
  const members = ids
    .map((id) => memberById(g, id))
    .filter((m) => m && m.partyId === null)
    .slice(0, RULES.party.max);
  if (members.length === 0) return null;
  const pack = g.store.filter((i) => packIds.includes(i.id) && i.kind === "spell");
  g.store = g.store.filter((i) => !pack.includes(i));
  const p: Party = {
    id: g.nextId++,
    name: partyName(members),
    members: members.map((m) => m.id),
    at: g.world.home,
    heading,
    orders,
    pack,
    scouted: false,
    camp: null,
    since: g.day,
  };
  for (const m of members) m.partyId = p.id;
  g.parties.push(p);
  const extra = members.length - RULES.wrath.calmParty;
  if (extra > 0) {
    addWrath(g, extra * RULES.wrath.perExtraMember);
    say(g, `${members.length} sets of footsteps. The labyrinth felt that`, "labyrinth");
  }
  say(g, `${p.name} set out`);
  return p;
}
function comeHome(g: GameState, p: Party) {
  for (const item of p.pack) g.store.push(item);
  for (const m of partyMembers(g, p)) m.partyId = null;
  g.parties = g.parties.filter((x) => x !== p);
  say(g, `${p.name} came home`, "good");
}

// ---------------------------------------------------------------- exploring

function reveal(g: GameState, cell: number) {
  const c = g.world.cells[cell]!;
  if (c.seen) return false;
  c.seen = true;
  if (cell !== g.world.home) g.stats.chambers++;
  return true;
}
const seen = (g: GameState) => (i: number) => g.world.cells[i]!.seen;

/** The way to walk next. Known ground is walked directly; unknown ground is probed toward the goal. */
export function route(g: GameState, p: Party): number[] {
  const { dist, came } = distances(g.world, p.at, seen(g));
  const goal =
    p.heading.type === "home" ? g.world.home : p.heading.type === "go" ? p.heading.cell : -1;
  if (goal === p.at) return [];
  if (goal >= 0 && dist[goal]! > 0) return pathTo(came, p.at, goal);
  let best = -1;
  let bestScore = Infinity;
  const busy = new Set(
    g.parties.filter((o) => o !== p && o.heading.type !== "home").map((o) => o.at),
  );
  g.world.cells.forEach((c, i) => {
    if (c.seen || dist[i]! < 0) return;
    let score = dist[i]!;
    if (goal >= 0) score = dist[i]! + 2.2 * gap(g.world, i, goal);
    else for (const other of busy) if (gap(g.world, i, other) < 3) score += 3;
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return best < 0 ? [] : pathTo(came, p.at, best);
}

export function wrathName(wrath: number) {
  return wrath < 20
    ? "Asleep"
    : wrath < 40
      ? "Stirring"
      : wrath < 60
        ? "Awake"
        : wrath < 80
          ? "Hunting"
          : "Furious";
}
function addWrath(g: GameState, by: number) {
  g.wrath = Math.max(0, Math.min(100, g.wrath + by));
}
/** Walls move: one passage closes and another opens, never cutting anywhere off. */
function shiftWalls(g: GameState, random: Random, times: number) {
  let moved = 0;
  for (let tries = 0; tries < 200 && moved < times; tries++) {
    const cell = random.below(g.world.cells.length);
    const side = random.pick(SIDES);
    const other = beside(g.world, cell, side);
    if (other < 0 || cell === g.world.home || other === g.world.home) continue;
    if (!(g.world.cells[cell]!.open & side.bit) || !g.world.cells[cell]!.seen) continue;
    setDoor(g.world, cell, side, false);
    if (distances(g.world, g.world.home).dist.includes(-1)) {
      setDoor(g.world, cell, side, true);
      continue;
    }
    for (let k = 0; k < 40; k++) {
      const a = random.below(g.world.cells.length);
      const s = random.pick(SIDES);
      if (beside(g.world, a, s) >= 0 && !(g.world.cells[a]!.open & s.bit)) {
        setDoor(g.world, a, s, true);
        break;
      }
    }
    moved++;
  }
  if (moved > 0)
    say(
      g,
      "Stone grinds on stone. Known passages have closed, and others have opened",
      "labyrinth",
    );
}

// ---------------------------------------------------------------- fights

interface Encounter {
  foes: Fighter[];
  title: string;
  what: string;
  danger: number;
  faction?: string;
  creature: boolean;
  boss?: "strand" | "warden" | "legend";
}
/** How much danger a place holds for a party of this size. */
export function dangerAt(g: GameState, cell: number, size: number) {
  const d = RULES.danger;
  const depth = g.world.cells[cell]!.depth;
  return (
    Math.pow(size, d.sizePower) *
    (d.base + d.depth * depth + d.perDay * g.day) *
    (1 + d.wrath * g.wrath)
  );
}
const plural = (name: string, n: number) =>
  n === 1
    ? `${/^[AEIOU]/.test(name) ? "an" : "a"} ${name}`
    : `${n} ${name.endsWith("Man") ? name.replace(/Man$/, "Men") : name.replace(/y$/, "ie")}s`;
function fill(
  options: EnemyData[],
  danger: number,
  size: number,
  random: Random,
  make: (e: EnemyData, id: string, scale: number) => Fighter,
) {
  const most = Math.max(1, Math.min(RULES.danger.maxFoes, Math.round(size * 1.6) + 1));
  const picks: EnemyData[] = [];
  const kinds = random.sample(options, size > 4 ? 3 : 2);
  let sum = 0;
  while (picks.length < most && (picks.length === 0 || sum + 0.35 < danger)) {
    const fits = kinds.filter((e) =>
      picks.length === 0 ? e.threat <= danger * 1.35 : sum + e.threat <= danger + 0.5,
    );
    const e =
      fits.length > 0
        ? random.pick(fits)
        : picks.length === 0
          ? kinds.toSorted((a, b) => a.threat - b.threat)[0]!
          : null;
    if (!e) break;
    picks.push(e);
    sum += e.threat;
  }
  const scale = Math.max(0.55, danger / sum);
  const foes = picks.map((e, i) => make(e, `e${i}`, scale));
  const counts = new Map<string, number>();
  for (const e of picks) counts.set(e.name, (counts.get(e.name) ?? 0) + 1);
  return { foes, what: [...counts].map(([n, c]) => plural(n, c)).join(" and ") };
}
function creatures(
  g: GameState,
  cell: number,
  danger: number,
  size: number,
  random: Random,
  places: string[],
): Encounter {
  const depth = g.world.cells[cell]!.depth;
  const options = ENEMIES.monsters.filter(
    (e) => e.places!.some((p) => places.includes(p)) && (e.depth ?? 0) <= depth + 0.12,
  );
  const { foes, what } = fill(options, danger, size, random, (e, id, scale) =>
    enemyFighter(e, id, scale, { color: "#b0402a", creature: true }),
  );
  return {
    foes,
    what,
    title: size >= RULES.danger.hostFrom ? "The labyrinth raises a host" : cap(what),
    danger,
    creature: true,
  };
}
function soldiers(faction: string, danger: number, size: number, random: Random): Encounter {
  const f = factionData(faction);
  const options: EnemyData[] = ENEMIES.soldiers.map((s) => ({
    ...s,
    name: f.troops[s.id],
    hits: 1,
    init: 1,
    element: f.element,
    resist: f.resist,
    buff: f.buff,
  }));
  const { foes, what } = fill(options, danger, size, random, (e, id, scale) =>
    enemyFighter(e, id, scale, { color: f.color, creature: false }),
  );
  return { foes, what, title: `${f.short} soldiers`, danger, faction, creature: false };
}
function bossFight(
  g: GameState,
  boss: EnemyData,
  danger: number,
  size: number,
  random: Random,
  look: { color: string; kind: Encounter["boss"]; creature: boolean; escort?: EnemyData },
): Encounter {
  // Bosses only half care how many people came; escorts make up the difference.
  const own = Math.max(boss.threat * 0.8, danger * 0.62);
  const foes = [
    enemyFighter(boss, "e0", own / boss.threat, {
      color: look.color,
      creature: look.creature,
      boss: true,
    }),
  ];
  const escort = look.escort ?? ENEMIES.monsters.find((e) => e.id === boss.escort);
  if (escort) {
    const n = Math.min(8, Math.floor(Math.max(0, danger - own) / escort.threat));
    for (let i = 0; i < n; i++)
      foes.push(enemyFighter(escort, `e${i + 1}`, 1, { color: "#b0402a", creature: true }));
  }
  return {
    foes,
    what: boss.name,
    title: boss.name,
    danger: Math.max(danger, own),
    creature: look.creature,
    boss: look.kind,
  };
}

function runFight(g: GameState, p: Party, cell: number, e: Encounter, random: Random): Camp {
  const members = partyMembers(g, p);
  const fighters = memberFighters(members, p.scouted);
  const views = [...fighters, ...e.foes].map(
    ({ id, name, side, shape, letter, color, health, max, boss }) => ({
      id,
      name,
      side,
      shape,
      letter,
      color,
      health,
      max,
      ...(boss && { boss }),
    }),
  );
  const result = fight(fighters, e.foes, g.tide, random);
  p.scouted = false;
  g.stats.fights++;
  if (result.won) g.stats.won++;
  for (const [el, n] of Object.entries(result.dealt))
    g.dealt[el as Element] = (g.dealt[el as Element] ?? 0) + n;

  const battle: Battle = {
    place: whereabouts(g, cell),
    kind: g.world.cells[cell]!.kind,
    title: e.title,
    fighters: views,
    events: result.events,
    won: result.won,
  };
  const camp: Camp = {
    reason: "fight",
    text: "",
    battle,
    gold: 0,
    loot: [],
    fallen: [],
    actions: {},
    notes: [],
  };

  // Who got up again, and who didn't.
  const where = whereabouts(g, cell);
  const dead: GuildMember[] = [];
  members.forEach((m, i) => {
    const f = fighters[i]!;
    m.fights++;
    m.kills += f.kills;
    if (m.edge > 0) m.edge--;
    if (m.enchant && --m.enchant.fights <= 0) m.enchant = null;
    if (f.health > 0) {
      m.health.current = f.health;
      if (m.kills >= 12) earnTrait(g, m, "Beastslayer");
      return;
    }
    const cling = 1 - (effectsOf(m).cling ?? 0) / 100;
    const risk = (result.won ? RULES.fall.dieOnWin : RULES.fall.dieOnLoss) * cling;
    if (random.next() < risk) dead.push(m);
    else {
      m.health.current = Math.max(1, Math.round(m.health.max * RULES.fall.survivorHealth));
      earnTrait(g, m, "Scarred");
      camp.notes.push(`${fullName(m)} fell, but lived`);
    }
  });
  const everyoneDied = dead.length === members.length;
  for (const m of dead) {
    const name = fullName(m);
    camp.fallen.push(name);
    g.fallen.push({
      name,
      className: m.className,
      title: m.title,
      memberType: m.memberType,
      age: m.age,
      day: g.day,
      how: result.won ? `Died of wounds after beating ${e.what}` : `Killed by ${e.what}`,
      where,
      kills: m.kills,
      fights: m.fights,
      traits: m.traits,
    });
    say(g, `${name} died ${where}`, "bad");
    const gear = [m.weapon, m.armor, m.bauble].filter((i): i is Item => i !== null);
    // With nobody left to choose, the gear goes back to the guild.
    if (everyoneDied) g.store.push(...gear);
    else camp.loot.push(...gear);
  }
  g.members = g.members.filter((m) => !dead.includes(m));
  p.members = p.members.filter((id) => !dead.some((m) => m.id === id));

  if (result.won) {
    const greed = 1 + members.reduce((sum, m) => sum + (effectsOf(m).gold ?? 0), 0) / 100;
    const depth = g.world.cells[cell]!.depth;
    camp.gold = Math.round(
      RULES.loot.gold *
        (0.7 + depth * 1.8) *
        Math.pow(e.danger, 0.55) *
        Math.min(1.6, greed) *
        (0.8 + random.next() * 0.4),
    );
    g.gold += camp.gold;
    if (e.boss || random.next() < RULES.loot.itemChance)
      camp.loot.push(randomItem(g, depth, random, e.faction));
    if (e.boss) camp.loot.push(randomItem(g, Math.min(1, depth + 0.25), random));
  }
  if (p.members.length > 0) p.name = partyName(partyMembers(g, p));
  return camp;
}

function giveActions(p: Party, camp: Camp) {
  const each = p.members.length === 1 ? RULES.party.soloActions : RULES.party.groupActions;
  for (const id of p.members) camp.actions[id] = each;
}

/** What waits in a chamber the first time someone walks in. */
function meet(
  g: GameState,
  p: Party,
  cell: number,
  isNew: boolean,
  random: Random,
): Encounter | null {
  const c = g.world.cells[cell]!;
  const size = p.members.length;
  const danger = dangerAt(g, cell, size) * (0.85 + random.next() * 0.3);
  const job = g.jobs.find((j) => j.taken && j.cell === cell);
  const holder = holderOf(g, cell);
  if (c.kind === "gate" && g.strands >= 3)
    return bossFight(g, ENEMIES.warden, danger * 1.15, size, random, {
      color: "#d8371f",
      kind: "warden",
      creature: true,
    });
  if (c.kind === "lair" && !c.cleared && c.strand === g.strands)
    return bossFight(g, ENEMIES.guardians[c.strand]!, danger * 1.05, size, random, {
      color: "#d8371f",
      kind: "strand",
      creature: true,
    });
  if (job) {
    if (job.against) return soldiers(job.against, danger * 1.1, size, random);
    const e = creatures(
      g,
      cell,
      danger * 1.1,
      size,
      random,
      job.type === "recover" ? ["ruin", "tomb"] : ["cavern"],
    );
    return e;
  }
  if (c.kind === "city" && holder && isHostile(g, holder))
    return isNew ? soldiers(holder, danger * 1.15, size, random) : null;
  if (
    !isNew ||
    c.kind === "lair" ||
    c.kind === "campfire" ||
    c.kind === "tavern" ||
    c.kind === "city" ||
    c.kind === "gate" ||
    c.kind === "hall"
  )
    return null;
  if (c.legend !== undefined) {
    const hero = g.world.heroes[c.legend]!;
    const f = factionData(hero.faction);
    const boss: EnemyData = {
      id: "legend",
      name: `${hero.name} ${hero.epithet}`,
      shape: "human",
      health: 88,
      damage: 15,
      armor: 3,
      hits: 1,
      init: 3,
      element: f.element,
      resist: { ...f.resist, light: 1.3 },
      buff: f.buff === "none" ? "enrage" : f.buff,
      threat: 3.2,
    };
    return bossFight(g, boss, danger, size, random, {
      color: f.color,
      kind: "legend",
      creature: true,
      escort: ENEMIES.monsters.find((e) => e.id === "shade"),
    });
  }
  if (c.kind === "passage") {
    if (random.next() > RULES.encounter.passage) return null;
    if (holder && isHostile(g, holder) && random.next() < 0.6)
      return soldiers(holder, danger, size, random);
  }
  return creatures(g, cell, danger, size, random, [c.kind]);
}

function enter(g: GameState, p: Party, cell: number, random: Random): Camp | null {
  const c = g.world.cells[cell]!;
  const isNew = reveal(g, cell);
  if (isNew) addWrath(g, RULES.wrath.perChamber);
  p.at = cell;
  const holder = holderOf(g, cell);
  if (c.kind === "city" && holder && !factionState(g.world, holder).met) {
    factionState(g.world, holder).met = true;
    say(
      g,
      `${p.name} found the city of ${regionName(g, c.region)}, held by ${factionData(holder).name.replace(/^The /, "the ")}`,
      "good",
    );
  }
  const e = meet(g, p, cell, isNew, random);
  if (!e) {
    if (isNew && (c.kind === "campfire" || c.kind === "tavern" || c.kind === "city")) {
      const camp: Camp = {
        reason: "rest",
        text: `${p.name} reached ${cellName(g, cell)}`,
        gold: 0,
        loot: [],
        fallen: [],
        actions: {},
        notes: ["Everyone's wounds were tended"],
      };
      restUp(g, p, 0.6);
      giveActions(p, camp);
      return camp;
    }
    return null;
  }

  const camp = runFight(g, p, cell, e, random);
  const won = camp.battle!.won;
  if (won) {
    if (c.kind !== "lair" || e.boss) c.cleared = true;
    camp.text = `${p.name} beat ${e.what}`;
    if (e.faction && !g.jobs.some((j) => j.taken && j.cell === cell))
      changeStanding(g, e.faction, -4);
    if (e.boss === "strand") winStrand(g, camp);
    if (e.boss === "legend") {
      const hero = g.world.heroes[c.legend!]!;
      const [name, form] = hero.weapon.split("|") as [string, string];
      const f = factionData(hero.faction);
      camp.loot.push(
        makeItem(g, "weapon", form, 3, random, {
          name,
          element: f.element === "steel" ? undefined : f.element,
          story: `Carried by ${hero.name} ${hero.epithet}, who ${hero.deeds.at(-1) ?? "is still remembered"}`,
        }),
      );
      camp.notes.push(`${hero.name} can finally rest`);
      delete c.legend;
      const kin = factionState(g.world, hero.faction);
      if (kin.alive) changeStanding(g, hero.faction, 10);
    }
    for (const job of g.jobs.filter((j) => j.taken && j.cell === cell)) {
      g.gold += job.gold;
      changeStanding(g, job.from, job.standing);
      if (job.against) changeStanding(g, job.against, -14);
      camp.notes.push(
        `Job done for ${factionData(job.from).name.replace(/^The /, "the ")}: ${job.gold} gold`,
      );
      say(g, `${factionData(job.from).name} paid ${job.gold} gold for a job well done`, "good");
      g.jobs = g.jobs.filter((j) => j !== job);
    }
    if (e.boss === "warden") {
      const free = partyMembers(g, p).map(fullName);
      g.over = {
        won: true,
        text: `Asterion is dead, and the Gate stands open. ${free.length === 1 ? `${free[0]} was` : `${free.slice(0, -1).join(", ")} and ${free.at(-1)} were`} the first to feel wind that didn't come from the deep.`,
      };
    }
  } else if (p.members.length > 0) {
    camp.text = `${cap(e.what)} drove ${p.name} back`;
    // Survivors crawl back to the nearest safe place they know.
    const { dist } = distances(g.world, p.at, seen(g));
    const safe = g.world.cells
      .flatMap((x, i) => {
        const h = holderOf(g, i);
        const ok =
          x.seen &&
          (x.kind === "hall" ||
            x.kind === "campfire" ||
            x.kind === "tavern" ||
            (x.kind === "city" && h && !isHostile(g, h)));
        return ok && dist[i]! >= 0 ? [i] : [];
      })
      .toSorted((a, b) => dist[a]! - dist[b]!)[0];
    if (safe !== undefined) p.at = safe;
    if (isNew && c.kind !== "passage") c.seen = false;
  } else camp.text = `Nobody came back from ${cellName(g, cell)}`;
  giveActions(p, camp);
  return camp;
}
function winStrand(g: GameState, camp: Camp) {
  g.strands++;
  addWrath(g, RULES.wrath.strand);
  const next =
    g.strands < 3 ? g.world.cells.findIndex((c) => c.strand === g.strands) : g.world.gate;
  g.thread = next;
  const text =
    g.strands < 3
      ? `${g.strands} of 3 strands recovered. The thread pulls toward the next one`
      : "All 3 strands recovered. The thread pulls toward the Gate, and whatever guards it";
  camp.notes.push(text);
  say(g, text, "good");
}
function restUp(g: GameState, p: Party, share: number) {
  for (const m of partyMembers(g, p))
    m.health.current = Math.min(m.health.max, Math.round(m.health.current + m.health.max * share));
}

// ---------------------------------------------------------------- camp

export function whyNot(
  g: GameState,
  p: Party,
  memberId: number,
  action: Action,
  spell?: string,
): string | null {
  const m = memberById(g, memberId);
  if (!p.camp || (p.camp.actions[memberId] ?? 0) <= 0) return "No actions left";
  if (action === "sharpen")
    return !m.weapon
      ? "No weapon"
      : m.edge >= RULES.camp.maxEdge
        ? "Already as sharp as it gets"
        : null;
  if (action === "learn")
    return p.pack.length === 0
      ? "No tome in the pack"
      : p.pack.every((i) => m.spells.includes(i.base))
        ? "Knows it already"
        : null;
  if (action === "enchant")
    return !m.weapon
      ? "No weapon"
      : m.enchant
        ? "Weapon already enchanted"
        : m.spells.length === 0
          ? "Knows no spells"
          : spell && !m.spells.includes(spell)
            ? "Doesn't know that spell"
            : null;
  if (action === "tend")
    return partyMembers(g, p).every((x) => x.health.current >= x.health.max)
      ? "Nobody is hurt"
      : null;
  return p.scouted ? "Already scouted" : null;
}
/** `choice` is the spell for enchanting, or the item id for learning. */
export function act(
  g: GameState,
  p: Party,
  memberId: number,
  action: Action,
  choice?: string | number,
): boolean {
  if (whyNot(g, p, memberId, action, typeof choice === "string" ? choice : undefined)) return false;
  const m = memberById(g, memberId);
  const camp = p.camp!;
  if (action === "sharpen") m.edge = RULES.camp.maxEdge;
  if (action === "learn") {
    const item =
      p.pack.find((i) => i.id === choice) ?? p.pack.find((i) => !m.spells.includes(i.base));
    if (!item || m.spells.includes(item.base)) return false;
    p.pack = p.pack.filter((i) => i !== item);
    // Learning past the limit pushes out the oldest spell.
    if (m.spells.length >= spellSlots(m)) m.spells.shift();
    m.spells.push(item.base);
    camp.notes.push(`${m.firstName} learned ${spellData(item.base).name}`);
  }
  if (action === "enchant") {
    const spell = (choice as string | undefined) ?? m.spells[0]!;
    m.enchant = { spell, element: spellData(spell).element, fights: RULES.camp.enchantFights };
  }
  if (action === "tend") {
    const worst = partyMembers(g, p).toSorted(
      (a, b) => a.health.current / a.health.max - b.health.current / b.health.max,
    )[0]!;
    const n = Math.round(
      worst.health.max * RULES.camp.tend * (1 + (effectsOf(m).healing ?? 0) / 100),
    );
    worst.health.current = Math.min(worst.health.max, worst.health.current + n);
  }
  if (action === "scout") {
    p.scouted = true;
    const { x, y } = { x: p.at % g.world.size, y: Math.floor(p.at / g.world.size) };
    g.world.cells.forEach((c, i) => {
      if (
        Math.abs((i % g.world.size) - x) + Math.abs(Math.floor(i / g.world.size) - y) <=
        RULES.camp.scoutRange
      )
        c.scouted = true;
    });
  }
  camp.actions[memberId]!--;
  return true;
}
export function lootTo(g: GameState, p: Party, itemId: number, to: number | "guild" | "pack") {
  const camp = p.camp;
  const item = camp?.loot.find((i) => i.id === itemId);
  if (!camp || !item) return;
  camp.loot = camp.loot.filter((i) => i !== item);
  if (to === "guild") g.store.push(item);
  else if (to === "pack" || item.kind === "spell") p.pack.push(item);
  else {
    const old = equip(memberById(g, to), item);
    if (old) camp.loot.push(old);
  }
}
/** Leaves camp. Anything not picked up is sent back to the guild. */
export function breakCamp(g: GameState, p: Party, heading?: Heading) {
  if (!p.camp) return;
  g.store.push(...p.camp.loot);
  p.camp = null;
  if (heading) p.heading = heading;
  if (p.heading.type === "home" && p.at === g.world.home) comeHome(g, p);
}

const healthShare = (members: GuildMember[]) =>
  members.reduce((s, m) => s + m.health.current / m.health.max, 0) / Math.max(1, members.length);
/** A party with standing orders makes its own camp. Also plays the game when testing balance. */
export function selfCamp(g: GameState, p: Party, prefer?: Action) {
  const camp = p.camp;
  if (!camp) return;
  const members = partyMembers(g, p);
  for (const item of [...camp.loot]) {
    if (item.kind === "spell") {
      const wants = members.some(
        (m) => !m.spells.includes(item.base) && m.spells.length < spellSlots(m),
      );
      lootTo(g, p, item.id, wants && p.pack.length < 3 ? "pack" : "guild");
      continue;
    }
    const best = members.toSorted((a, b) => upgradeScore(b, item) - upgradeScore(a, item))[0];
    lootTo(g, p, item.id, best && upgradeScore(best, item) > 0.5 ? best.id : "guild");
  }
  for (const m of members)
    while ((camp.actions[m.id] ?? 0) > 0) {
      const hurt = Math.min(...members.map((x) => x.health.current / x.health.max));
      const spell = m.spells
        .map(spellData)
        .filter((s) => s.element !== g.tide.hard && s.kind !== "heal")
        .toSorted(
          (a, b) => Number(b.element === g.tide.soft) - Number(a.element === g.tide.soft),
        )[0];
      const fighter =
        !m.weapon || weaponData(m.weapon.base).damage * weaponData(m.weapon.base).hits >= 9;
      const order: [Action, boolean, (string | number)?][] = prefer
        ? [
            [prefer, true, prefer === "enchant" ? (spell?.id ?? m.spells[0]) : undefined],
            ["tend", true],
            ["sharpen", true],
            ["scout", true],
          ]
        : [
            ["tend", hurt < 0.55],
            ["learn", m.spells.length < spellSlots(m)],
            [
              "enchant",
              !!spell && fighter && (m.spells.length > 1 || spell.kind !== "bolt"),
              spell?.id,
            ],
            ["sharpen", m.edge === 0 && fighter],
            ["tend", hurt < 0.8],
            ["scout", true],
            ["sharpen", m.edge < 2],
            ["tend", true],
          ];
      if (!order.some(([a, when, choice]) => when && act(g, p, m.id, a, choice))) break;
    }
}
/** Whether a party under standing orders has had enough. */
export function wantsHome(g: GameState, p: Party) {
  return healthShare(partyMembers(g, p)) < (p.orders === "bold" ? 0.35 : 0.55);
}

// ---------------------------------------------------------------- the day

export const waiting = (g: GameState) => g.parties.filter((p) => p.camp);

export function nextDay(g: GameState): boolean {
  if (g.over || waiting(g).length > 0) return false;
  withRandom(g, (random) => {
    g.day++;
    for (const p of [...g.parties]) walk(g, p, random);
    if (g.over) return;

    for (const m of idleMembers(g))
      m.health.current = Math.min(
        m.health.max,
        Math.round(m.health.current + m.health.max * RULES.heal.hall),
      );
    for (const job of g.jobs.filter((j) => j.taken && j.due < g.day)) {
      changeStanding(g, job.from, -6);
      say(
        g,
        `A job for ${factionData(job.from).name.replace(/^The /, "the ")} ran out of time`,
        "bad",
      );
      g.jobs = g.jobs.filter((j) => j !== job);
    }

    const steps = Math.floor(g.wrath / RULES.wrath.shiftEvery);
    addWrath(g, g.parties.length > 0 ? RULES.wrath.perDay : RULES.wrath.quietDay);
    if (
      Math.floor(g.wrath / RULES.wrath.shiftEvery) > steps ||
      (g.wrath > 20 && random.next() < 0.03)
    )
      shiftWalls(g, random, 2 + Math.floor(g.wrath / 25));
    if (g.wrath >= 100) assault(g, random);
    if (g.day % RULES.week === 1) newWeek(g, random);
    checkForEnd(g);
  });
  return true;
}
function walk(g: GameState, p: Party, random: Random) {
  const moves =
    RULES.party.moves + Math.max(0, ...partyMembers(g, p).map((m) => effectsOf(m).moves ?? 0));
  let camp: Camp | null = null;
  let quiet = true;
  for (let i = 0; i < moves && !camp; i++) {
    const path = route(g, p);
    if (path.length === 0) {
      if (p.heading.type === "home") return comeHome(g, p);
      if (p.heading.type === "explore") p.heading = { type: "home" };
      break;
    }
    camp = enter(g, p, path[0]!, random);
    if (g.over) {
      p.camp = camp;
      return;
    }
    if (p.heading.type === "home" && p.at === g.world.home) return comeHome(g, p);
    if (p.heading.type === "go" && p.heading.cell === p.at && !camp) {
      camp = {
        reason: "arrived",
        text: `${p.name} reached ${cellName(g, p.at)}`,
        gold: 0,
        loot: [],
        fallen: [],
        actions: {},
        notes: [],
      };
      break;
    }
  }
  // Even known ground isn't safe once the labyrinth is awake.
  const here = g.world.cells[p.at]!;
  if (
    !camp &&
    here.kind !== "hall" &&
    here.kind !== "campfire" &&
    here.kind !== "tavern" &&
    here.kind !== "city"
  ) {
    if (random.next() < RULES.encounter.seenPerDay + g.wrath / 900) {
      const e = creatures(
        g,
        p.at,
        dangerAt(g, p.at, p.members.length) * 0.9,
        p.members.length,
        random,
        ["passage", "cavern"],
      );
      const at = p.at;
      camp = runFight(g, p, at, { ...e, title: `Ambush! ${e.title}` }, random);
      camp.text = camp.battle!.won
        ? `${p.name} fought off an ambush`
        : p.members.length > 0
          ? `${p.name} was ambushed and scattered`
          : `${cap(e.what)} caught the party in the dark. Nobody came back`;
      giveActions(p, camp);
      quiet = false;
    }
  }
  if (camp?.battle) quiet = false;
  if (p.members.length === 0) {
    g.store.push(...p.pack, ...(camp?.loot ?? []));
    g.parties = g.parties.filter((x) => x !== p);
    say(g, camp?.text ?? `${p.name} is gone`, "bad");
    return;
  }
  const safe = here.kind === "campfire" || here.kind === "tavern" || here.kind === "city";
  restUp(g, p, quiet ? (safe ? RULES.heal.hall : RULES.heal.quietDay) : RULES.heal.afterFight);
  if (!camp) return;
  p.camp = camp;
  say(g, camp.text, camp.battle ? (camp.battle.won ? "good" : "bad") : undefined);
  if (p.heading.type === "go" && p.heading.cell === p.at) p.heading = { type: "explore" };
  if (p.orders !== "ask") {
    selfCamp(g, p);
    breakCamp(g, p, wantsHome(g, p) ? { type: "home" } : undefined);
  }
}
function assault(g: GameState, random: Random) {
  g.wrath = RULES.wrath.afterAssault;
  const home = idleMembers(g);
  say(g, "The labyrinth comes to the guild hall", "labyrinth");
  if (home.length === 0) {
    const lost = Math.round(g.gold * 0.4);
    g.gold -= lost;
    say(g, `Nobody was home to stop it. ${lost} gold and much of the stores are gone`, "bad");
    g.store = g.store.filter(() => random.next() < 0.6);
    return;
  }
  const p: Party = {
    id: -1,
    name: "The hall's defenders",
    members: home.map((m) => m.id),
    at: g.world.home,
    heading: { type: "home" },
    orders: "ask",
    pack: [],
    scouted: true,
    camp: null,
    since: g.day,
  };
  const danger = Math.pow(home.length, RULES.danger.sizePower) * (0.85 + g.day * 0.005);
  const e = creatures(
    g,
    g.world.cells.findIndex((c) => c.depth > 0.4),
    danger,
    home.length,
    random,
    ["cavern", "tomb"],
  );
  const camp = runFight(g, p, g.world.home, e, random);
  g.store.push(...camp.loot);
  if (camp.battle!.won) say(g, `The defenders held the hall against ${e.what}`, "good");
  else {
    const lost = Math.round(g.gold * 0.3);
    g.gold -= lost;
    say(g, `The hall was sacked. ${lost} gold lost`, "bad");
  }
}
function checkForEnd(g: GameState) {
  if (
    g.members.length === 0 &&
    !g.hires.some((m) => hirePrice(m) <= g.gold) &&
    g.store.reduce((s, i) => s + itemValue(i) * RULES.loot.sell, g.gold) <
      Math.min(...g.hires.map(hirePrice), 999)
  )
    g.over = {
      won: false,
      text: `On day ${g.day} there was nobody left to send, and nothing left to pay them with. The lamps in the guild hall burned a little longer.`,
    };
}

export {
  memberArmor,
  memberDamage,
  fullName,
  spellSlots,
  factionState,
  holdings,
  traitData,
  FACTIONS,
};
export type { Cell };
export { bondsOf } from "./combat";

// ---------------------------------------------------------------- judging the odds

/** A rough measure of how much danger a group can handle. 1 is about one fresh member. */
export function partyPower(members: GuildMember[]): number {
  const lead = members.some((m) => m.traits.includes("Leader")) ? 1.1 : 1;
  return members.reduce((sum, m) => {
    const enchant = m.enchant ? 1.35 : 1;
    const blows = (memberDamage(m) * enchant + m.spells.length * 3.2) / 13;
    const body = (m.health.current / 50) * (1 + memberArmor(m) * 0.07);
    return sum + Math.sqrt(blows * body) * lead;
  }, 0);
}
export type Outlook = "Good" | "Fair" | "Risky" | "Grim";
export function outlook(g: GameState, members: GuildMember[], cell: number): Outlook {
  if (members.length === 0) return "Grim";
  const c = g.world.cells[cell]!;
  const boss =
    c.kind === "lair" || (c.kind === "gate" && g.strands >= 3) || c.legend !== undefined ? 1.2 : 1;
  const r = partyPower(members) / (dangerAt(g, cell, members.length) * boss);
  return r >= 0.8 ? "Good" : r >= 0.6 ? "Fair" : r >= 0.45 ? "Risky" : "Grim";
}
