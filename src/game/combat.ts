import {
  armorData,
  baubleData,
  classData,
  factionData,
  RULES,
  ITEMS,
  spellData,
  traitData,
  weaponData,
  type Buff,
  type Effects,
  type Element,
  type EnemyData,
  type SpellData,
} from "./data";
import type { Random } from "./random";
import type { BattleEvent, FighterView, GuildMember, Item } from "./state";

export interface Fighter extends FighterView {
  memberId?: number;
  attack: number;
  hits: number;
  init: number;
  pierce: number;
  armor: number;
  draw: number;
  /** Damage type of ordinary blows, and an extra elemental part on top. */
  element: Element;
  extra: { element: Element; percent: number } | null;
  resist: Partial<Record<Element, number>>;
  spells: { data: SpellData; wait: number }[];
  mods: Effects;
  buff: Buff;
  /** Labyrinth creatures harden and soften with the tide; people don't. */
  creature: boolean;
  shield: number;
  stunned: boolean;
  venom: number;
  kills: number;
}

export const power = (item: Item | null) => (item ? ITEMS.tiers[item.tier]!.power : 1);

/** Everything a member's traits and gear add up to. */
export function effectsOf(m: GuildMember): Effects {
  const total: Effects = {};
  const add = (effects?: Effects) => {
    for (const [key, value] of Object.entries(effects ?? {}))
      total[key] = (total[key] ?? 0) + value;
  };
  for (const name of m.traits) add(traitData(name)?.effects);
  if (m.weapon) add(weaponData(m.weapon.base).effects);
  if (m.armor) add(armorData(m.armor.base).effects);
  if (m.bauble) add(baubleData(m.bauble.base).effects);
  return total;
}
export const spellSlots = (m: GuildMember) => RULES.party.spellSlots + (effectsOf(m).slots ?? 0);
export const memberArmor = (m: GuildMember) =>
  m.armor ? Math.round(armorData(m.armor.base).armor * power(m.armor)) : 0;
export const memberDamage = (m: GuildMember) => {
  const w = m.weapon ? weaponData(m.weapon.base) : { damage: 4, hits: 1 };
  return Math.round(
    w.damage *
      w.hits *
      power(m.weapon) *
      (1 + ((effectsOf(m).dmg ?? 0) + m.edge * RULES.camp.edgeDamage) / 100),
  );
};
export const enchantPercent = (m: GuildMember, element: Element) =>
  m.weapon && weaponData(m.weapon.base).affinity.includes(element)
    ? RULES.camp.enchantMatched
    : RULES.camp.enchant;

export const fullName = (m: { firstName: string; lastName: string }) =>
  `${m.firstName} ${m.lastName}`;

/** Old grudges and shared homes: how much a member's party changes their damage. */
export function bondsOf(m: GuildMember, party: GuildMember[]): number {
  if (!m.origin) return 0;
  const home = factionData(m.origin);
  let total = 0;
  for (const other of party) {
    if (other.id === m.id || !other.origin) continue;
    if (other.origin === m.origin) total += RULES.bonds.kin;
    else if (
      home.enemies.includes(other.origin) ||
      factionData(other.origin).enemies.includes(m.origin)
    )
      total += RULES.bonds.rivals;
  }
  return Math.max(-24, Math.min(12, total));
}

export function memberFighters(party: GuildMember[], scouted: boolean): Fighter[] {
  const aura =
    Math.max(0, ...party.map((m) => (m.traits.includes("Leader") ? 10 : 0))) +
    Math.max(0, ...party.map((m) => (m.bauble?.base === "whistle" ? 5 : 0)));
  return party.map((m) => {
    const c = classData(m.className);
    const w = m.weapon ? weaponData(m.weapon.base) : { damage: 4, hits: 1, init: 0, pierce: 0 };
    const mods = effectsOf(m);
    const more = aura + bondsOf(m, party) + (scouted ? RULES.camp.scoutDamage : 0);
    mods.all = more;
    const resist: Fighter["resist"] = {};
    for (const [key, value] of Object.entries(mods))
      if (key.startsWith("ward:")) resist[key.slice(5) as Element] = 1 - value / 100;
    const extra = m.enchant
      ? { element: m.enchant.element, percent: enchantPercent(m, m.enchant.element) }
      : m.weapon?.element && m.weapon.element !== "steel"
        ? { element: m.weapon.element, percent: 25 }
        : null;
    return {
      id: `m${m.id}`,
      memberId: m.id,
      name: fullName(m),
      side: 0,
      shape: "human",
      letter: c.letter ?? "?",
      color: c.color ?? "#fff",
      health: m.health.current,
      max: m.health.max,
      attack:
        w.damage * power(m.weapon) * (1 + ((mods.dmg ?? 0) + m.edge * RULES.camp.edgeDamage) / 100),
      hits: w.hits,
      init: w.init + (mods.init ?? 0) + (scouted ? 6 : 0),
      pierce: w.pierce ?? 0,
      armor: memberArmor(m),
      draw: m.armor ? (armorData(m.armor.base).draw ?? 1) : 1,
      element: "steel",
      extra,
      resist,
      spells: m.spells
        .filter((s) => s !== m.enchant?.spell)
        .map((s, i) => ({ data: spellData(s), wait: i })),
      mods,
      buff: "none",
      creature: false,
      shield: 0,
      stunned: false,
      venom: 0,
      kills: 0,
    };
  });
}

/** `scale` makes the same creature stronger or weaker to fit the danger of the place. */
export function enemyFighter(
  e: EnemyData,
  id: string,
  scale: number,
  look: { color: string; letter?: string; creature: boolean; boss?: boolean },
): Fighter {
  const health = Math.round(e.health * Math.pow(scale, 0.6));
  return {
    id,
    name: e.name,
    side: 1,
    shape: e.shape,
    letter: look.letter ?? e.name.replace(/^The /, "")[0]!,
    color: look.color,
    health,
    max: health,
    boss: look.boss,
    attack: e.damage * Math.pow(scale, 0.45),
    hits: e.hits,
    init: e.init,
    pierce: 0,
    armor: e.armor,
    draw: 1,
    element: e.element,
    extra: null,
    resist: e.resist,
    spells: [],
    mods: {},
    buff: e.buff,
    creature: look.creature,
    shield: 0,
    stunned: false,
    venom: 0,
    kills: 0,
  };
}

export interface FightResult {
  won: boolean;
  events: BattleEvent[];
  dealt: Partial<Record<Element, number>>;
  party: Fighter[];
}

export function fight(
  party: Fighter[],
  foes: Fighter[],
  tide: { hard: Element | null; soft: Element | null },
  random: Random,
): FightResult {
  const events: BattleEvent[] = [];
  const dealt: FightResult["dealt"] = {};
  const everyone = [...party, ...foes];
  const up = (side: 0 | 1) => (side === 0 ? party : foes).filter((f) => f.health > 0);

  const resistOf = (b: Fighter, el: Element) => {
    let r = b.resist[el] ?? 1;
    if (b.creature && tide.hard === el) r *= RULES.tide.hard;
    if (b.creature && tide.soft === el) r *= RULES.tide.soft;
    return r;
  };
  const hurt = (a: Fighter, b: Fighter, amount: number, el: Element, crit = false) => {
    let n = Math.max(1, Math.round(amount));
    if (b.shield > 0) {
      const stopped = Math.min(b.shield, n);
      b.shield -= stopped;
      n -= stopped;
    }
    if (a.side === 0) dealt[el] = (dealt[el] ?? 0) + n;
    b.health = Math.max(0, b.health - n);
    const r = resistOf(b, el);
    events.push({
      t: "hit",
      a: a.id,
      b: b.id,
      n,
      el,
      hp: b.health,
      ...(crit && { crit }),
      ...(r >= 1.2 ? { tag: "weak" as const } : r <= 0.8 ? { tag: "strong" as const } : {}),
    });
    if (b.health === 0) {
      a.kills++;
      events.push({ t: "down", b: b.id });
    }
    return n;
  };
  const heal = (b: Fighter, amount: number) => {
    const n = Math.min(b.max - b.health, Math.round(amount));
    if (n <= 0 || b.health <= 0) return;
    b.health += n;
    events.push({ t: "heal", b: b.id, n, hp: b.health });
  };
  const target = (a: Fighter) => {
    const options = up(a.side === 0 ? 1 : 0);
    if (options.length === 0) return null;
    // Members press the weakest foe half the time; everything else picks by how much it stands out.
    if (a.side === 0 && random.next() < 0.5)
      return options.toSorted((x, y) => x.health - y.health)[0]!;
    return random.pickWeighted(options, (f) => f.draw);
  };
  const might = (a: Fighter) => {
    let m = 1 + (a.mods.all ?? 0) / 100;
    if (a.health < a.max / 2) m *= 1 + (a.mods.lowDmg ?? 0) / 100;
    if (a.buff === "enrage" && a.health < a.max / 2) m *= 1.45;
    if (a.buff === "pack") m *= 1 + 0.07 * Math.min(4, up(a.side).length - 1);
    return m * (0.85 + random.next() * 0.3);
  };
  const taken = (b: Fighter) => 1 + (b.mods.taken ?? 0) / 100;

  const strike = (a: Fighter) => {
    for (let i = 0; i < a.hits; i++) {
      const b = target(a);
      if (!b) return;
      if (random.percent(b.mods.dodge ?? 0)) {
        events.push({ t: "miss", a: a.id, b: b.id });
        continue;
      }
      const crit = random.percent(a.mods.crit ?? 0);
      const raw = a.attack * might(a) * (crit ? 2 : 1);
      const armor = b.armor * (1 - a.pierce / 100);
      let done = hurt(
        a,
        b,
        Math.max(raw * 0.25, raw * resistOf(b, a.element) - armor) * taken(b),
        a.element,
        crit,
      );
      if (a.extra && b.health > 0)
        done += hurt(
          a,
          b,
          raw * (a.extra.percent / 100) * resistOf(b, a.extra.element) * taken(b),
          a.extra.element,
        );
      if (a.buff === "drain") heal(a, done * 0.5);
      if (a.mods.drain) heal(a, (done * a.mods.drain) / 100);
      if (a.buff === "venom" && b.health > 0) b.venom = 2;
      if (a.buff === "stun" && b.health > 0 && !b.stunned && random.percent(18)) {
        b.stunned = true;
        events.push({ t: "stun", b: b.id });
      }
    }
  };
  const cast = (a: Fighter): boolean => {
    for (const spell of a.spells) {
      if (spell.wait > 0) continue;
      const s = spell.data;
      const friends = up(a.side);
      if (s.kind === "heal" && !friends.some((f) => f.health < f.max * 0.65)) continue;
      const strength = s.power * (1 + (a.mods.spell ?? 0) / 100);
      spell.wait = s.every;
      events.push({ t: "spell", a: a.id, name: s.name, el: s.element });
      if (s.kind === "heal") {
        const b = friends.toSorted((x, y) => x.health / x.max - y.health / y.max)[0]!;
        heal(b, strength * (1 + (a.mods.healing ?? 0) / 100));
      } else if (s.kind === "shield") {
        for (const b of friends) {
          const n = Math.round(strength * (1 + (a.mods.healing ?? 0) / 100));
          b.shield += n;
          events.push({ t: "shield", b: b.id, n });
        }
      } else {
        const burn = (b: Fighter) => {
          const n = hurt(a, b, strength * might(a) * resistOf(b, s.element) * taken(b), s.element);
          if (s.drain) heal(a, (n * s.drain) / 100);
          if (s.stun && b.health > 0 && random.percent(b.boss ? s.stun / 3 : s.stun)) {
            b.stunned = true;
            events.push({ t: "stun", b: b.id });
          }
        };
        const foesUp = up(a.side === 0 ? 1 : 0);
        if (s.kind === "all") foesUp.forEach(burn);
        else if (s.kind === "scatter")
          for (let i = 0; i < (s.times ?? 1); i++) {
            const left = up(a.side === 0 ? 1 : 0);
            if (left.length > 0) burn(random.pick(left));
          }
        else {
          const best = foesUp.toSorted(
            (x, y) => resistOf(y, s.element) - resistOf(x, s.element) || y.health - x.health,
          )[0];
          if (best) burn(best);
        }
      }
      return true;
    }
    return false;
  };

  for (let round = 0; round < 40 && up(0).length > 0 && up(1).length > 0; round++) {
    const order = everyone
      .filter((f) => f.health > 0)
      .map((f) => ({ f, at: f.init + random.next() * 6 }))
      .toSorted((a, b) => b.at - a.at);
    for (const { f } of order) {
      if (f.health <= 0 || up(0).length === 0 || up(1).length === 0) continue;
      for (const s of f.spells) if (round > 0 && s.wait > 0) s.wait--;
      if (f.venom > 0) {
        f.venom--;
        f.health = Math.max(1, f.health - 2);
      }
      if (f.stunned) {
        f.stunned = false;
        continue;
      }
      if (!cast(f)) strike(f);
    }
  }
  return { won: up(1).length === 0, events, dealt, party };
}
