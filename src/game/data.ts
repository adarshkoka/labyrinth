// Every design value lives in the JSON files in ./data. This file only gives them types.
import balanceJson from "./data/balance.json";
import enemiesJson from "./data/enemies.json";
import factionsJson from "./data/factions.json";
import itemsJson from "./data/items.json";
import membersJson from "./data/members.json";
import type { MemberData } from "./members";

export type Element = "steel" | "fire" | "ice" | "storm" | "dark" | "light";
export const ELEMENTS: Element[] = ["steel", "fire", "ice", "storm", "dark", "light"];
export type Effects = Record<string, number>;

export interface WeaponData {
  id: string;
  name: string;
  damage: number;
  hits: number;
  init: number;
  pierce?: number;
  affinity: Element[];
  effects?: Effects;
  text: string;
}
export interface ArmorData {
  id: string;
  name: string;
  armor: number;
  draw?: number;
  effects: Effects;
  text: string;
}
export interface BaubleData {
  id: string;
  name: string;
  effects: Effects;
  text: string;
}
export interface SpellData {
  id: string;
  name: string;
  element: Element;
  kind: "bolt" | "all" | "scatter" | "heal" | "shield";
  power: number;
  every: number;
  times?: number;
  stun?: number;
  drain?: number;
  text: string;
}
export type Buff = "pack" | "enrage" | "venom" | "drain" | "stun" | "none";
export interface EnemyData {
  id: string;
  name: string;
  shape: string;
  health: number;
  damage: number;
  armor: number;
  hits: number;
  init: number;
  element: Element;
  resist: Partial<Record<Element, number>>;
  buff: Buff;
  threat: number;
  depth?: number;
  places?: string[];
  escort?: string;
}
export interface FactionData {
  id: string;
  name: string;
  short: string;
  color: string;
  element: Element;
  personality: string;
  culture: string;
  motivation: string;
  drive: "faith" | "conquest" | "craft" | "gold";
  fighting: string;
  politics: string;
  escape: "help" | "block" | "neutral";
  enemies: string[];
  allies: string[];
  buff: Buff;
  resist: Partial<Record<Element, number>>;
  troops: { levy: string; guard: string; champion: string };
  traits: Record<string, number>;
  first: string[];
  last: string[];
}

export const MEMBERS = membersJson as unknown as MemberData;
export const ITEMS = itemsJson as unknown as {
  tiers: { name: string; power: number; value: number }[];
  weapons: WeaponData[];
  armors: ArmorData[];
  baubles: BaubleData[];
  spellForms: string[];
  spells: SpellData[];
};
export const ENEMIES = enemiesJson as unknown as {
  monsters: EnemyData[];
  guardians: EnemyData[];
  warden: EnemyData;
  buffs: Record<Buff, string>;
  soldiers: {
    id: "levy" | "guard" | "champion";
    shape: string;
    health: number;
    damage: number;
    armor: number;
    threat: number;
  }[];
};
export const FACTIONS = factionsJson as unknown as { regions: string[]; factions: FactionData[] };
export const RULES = balanceJson as Omit<typeof balanceJson, never>;

const find = <T extends { id: string }>(items: T[], id: string, what: string): T => {
  const item = items.find((i) => i.id === id);
  if (!item) throw new Error(`No ${what} called "${id}" in the data files`);
  return item;
};
export const weaponData = (id: string) => find(ITEMS.weapons, id, "weapon");
export const armorData = (id: string) => find(ITEMS.armors, id, "armor");
export const baubleData = (id: string) => find(ITEMS.baubles, id, "bauble");
export const spellData = (id: string) => find(ITEMS.spells, id, "spell");
export const factionData = (id: string) => find(FACTIONS.factions, id, "faction");
export const classData = (name: string) => {
  const c = MEMBERS.classes.find((x) => x.name === name);
  if (!c) throw new Error(`No class called "${name}" in the data files`);
  return c;
};
export const traitData = (name: string) => MEMBERS.traits.find((t) => t.name === name);
