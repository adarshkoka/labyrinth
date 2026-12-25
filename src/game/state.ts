import type { Effects, Element } from "./data";
import type { MemberType } from "./members";

export interface Item {
  id: number;
  kind: "weapon" | "armor" | "bauble" | "spell";
  base: string;
  name: string;
  tier: number;
  /** Named and faction gear carries an element of its own. */
  element?: Element;
  /** Who forged or carried it, for gear out of history. */
  story?: string;
}

export interface GuildMember {
  id: number;
  firstName: string;
  lastName: string;
  className: string;
  memberType: MemberType;
  title: string;
  traits: string[];
  health: { current: number; max: number };
  age: number;
  origin: string | null;
  description: string;
  weapon: Item | null;
  armor: Item | null;
  bauble: Item | null;
  spells: string[];
  /** Sharpness left on the weapon. Dulls by 1 each fight. */
  edge: number;
  enchant: { spell: string; element: Element; fights: number } | null;
  rank: number;
  /** Promotions spent on health. */
  vigor: number;
  fights: number;
  kills: number;
  joined: number;
  /** Weekly wage, or the one-time price. */
  pay: number;
  partyId: number | null;
}

export interface Fallen {
  name: string;
  className: string;
  title: string;
  memberType: MemberType;
  age: number;
  day: number;
  how: string;
  where: string;
  kills: number;
  fights: number;
  traits: string[];
}

export type CellKind =
  | "hall"
  | "passage"
  | "cavern"
  | "ruin"
  | "tomb"
  | "city"
  | "tavern"
  | "campfire"
  | "lair"
  | "gate";
export interface Cell {
  /** Open sides: 1 north, 2 east, 4 south, 8 west. */
  open: number;
  region: number;
  depth: number;
  kind: CellKind;
  seen: boolean;
  /** Glimpsed by a scout or a map, but not walked. */
  scouted?: boolean;
  cleared?: boolean;
  legend?: number;
  strand?: number;
}

export interface Hero {
  id: number;
  name: string;
  faction: string;
  epithet: string;
  born: number;
  died: number | null;
  deeds: string[];
  weapon: string;
}
export interface FactionState {
  id: string;
  alive: boolean;
  strength: number;
  fell?: number;
  /** -100 to 100 with each other faction. */
  relations: Record<string, number>;
  /** -100 to 100 with the guild. */
  standing: number;
  met: boolean;
}
export interface World {
  size: number;
  cells: Cell[];
  home: number;
  gate: number;
  regions: { name: string; holder: string | null; heart: number }[];
  factions: FactionState[];
  heroes: Hero[];
  chronicle: { year: number; text: string; factions: string[] }[];
  year: number;
}

export interface FighterView {
  id: string;
  name: string;
  side: 0 | 1;
  shape: string;
  letter: string;
  color: string;
  health: number;
  max: number;
  boss?: boolean;
}
export type BattleEvent =
  | {
      t: "hit";
      a: string;
      b: string;
      n: number;
      el: Element;
      hp: number;
      crit?: boolean;
      tag?: "weak" | "strong";
    }
  | { t: "miss"; a: string; b: string }
  | { t: "spell"; a: string; name: string; el: Element }
  | { t: "heal"; b: string; n: number; hp: number }
  | { t: "shield"; b: string; n: number }
  | { t: "stun"; b: string }
  | { t: "down"; b: string };
export interface Battle {
  place: string;
  kind: CellKind;
  title: string;
  fighters: FighterView[];
  events: BattleEvent[];
  won: boolean;
}

export type Orders = "ask" | "careful" | "bold";
export type Heading = { type: "explore" } | { type: "go"; cell: number } | { type: "home" };
export interface Camp {
  reason: "fight" | "arrived" | "rest";
  text: string;
  battle?: Battle;
  watched?: boolean;
  gold: number;
  loot: Item[];
  fallen: string[];
  /** Actions left per member id. */
  actions: Record<number, number>;
  notes: string[];
}
export interface Party {
  id: number;
  name: string;
  members: number[];
  at: number;
  heading: Heading;
  orders: Orders;
  pack: Item[];
  scouted: boolean;
  camp: Camp | null;
  since: number;
}

export interface Job {
  id: number;
  from: string;
  type: "hunt" | "strike" | "recover";
  against?: string;
  cell: number;
  text: string;
  gold: number;
  standing: number;
  due: number;
  taken: boolean;
}

export interface GameState {
  version: 1;
  seed: number;
  random: number;
  nextId: number;
  day: number;
  gold: number;
  members: GuildMember[];
  fallen: Fallen[];
  usedNames: string[];
  hires: GuildMember[];
  store: Item[];
  market: { item: Item; price: number; from: string }[];
  parties: Party[];
  jobs: Job[];
  world: World;
  wrath: number;
  shifts: number;
  tide: { hard: Element | null; soft: Element | null };
  dealt: Partial<Record<Element, number>>;
  strands: number;
  /** The place the thread currently pulls toward. */
  thread: number;
  log: { day: number; text: string; tone?: "good" | "bad" | "labyrinth" }[];
  stats: { fights: number; won: number; chambers: number };
  over: null | { won: boolean; text: string };
}
export type { Effects };
