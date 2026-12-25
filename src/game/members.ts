import type { Random } from "./random";

export const MEMBER_TYPES = ["PayOverTime", "PayOnce", "PayFree"] as const;
export type MemberType = (typeof MEMBER_TYPES)[number];

/** From the design doc: a new member starts with 1 to 4 traits. */
export const MAX_TRAITS = 4;

export interface ClassData {
  name: string;
  /** One fixed number per class. null = Adarsh hasn't set it yet. */
  health: number | null;
  titles: Record<MemberType, string[]>;
  letter?: string;
  color?: string;
  /** Starting gear. */
  weapon?: string;
  armor?: string;
  spell?: string | null;
  /** Fill-in-the-blank description. {name} is the member; other blanks come from `words`. */
  description?: string;
  words?: Record<string, string[]>;
}

export interface TraitData {
  name: string;
  /** Out of 100. null = Adarsh hasn't set it yet. */
  chance: number | null;
  /** Classes that use their own chance instead. */
  classChance?: Record<string, number>;
  /** Earned during play, never given to a new member. */
  earned?: boolean;
  text?: string;
  effects?: Record<string, number>;
}

export interface MemberData {
  names: { first: string[]; last: string[] };
  classes: ClassData[];
  /** Relative weights. null = Adarsh hasn't set it yet. */
  memberTypeWeights: Record<MemberType, number | null>;
  traits: TraitData[];
}

export interface Member {
  firstName: string;
  lastName: string;
  className: string;
  memberType: MemberType;
  title: string;
  traits: string[];
  health: { current: number; max: number };
}

export const fullName = (member: Pick<Member, "firstName" | "lastName">): string =>
  `${member.firstName} ${member.lastName}`;

const isWhole = (n: number, min: number, max = Infinity): boolean =>
  Number.isInteger(n) && n >= min && n <= max;

const duplicates = (items: string[]): string[] => [
  ...new Set(items.filter((item, i) => items.indexOf(item) !== i)),
];

/** Everything still missing or wrong in the data files, in plain words. Empty = ready to use. */
export function findDataProblems(data: MemberData): string[] {
  const problems: string[] = [];
  const checkRepeats = (label: string, items: string[]) => {
    for (const item of duplicates(items)) problems.push(`${label}: "${item}" is listed twice`);
  };

  if (data.names.first.length === 0) problems.push("Names: no first names yet");
  if (data.names.last.length === 0) problems.push("Names: no last names yet");
  checkRepeats("First names", data.names.first);
  checkRepeats("Last names", data.names.last);

  const weights = MEMBER_TYPES.map((type) => data.memberTypeWeights[type]);
  MEMBER_TYPES.forEach((type, i) => {
    const weight = weights[i] ?? null;
    if (weight === null) problems.push(`Member types: ${type} has no chance yet`);
    else if (!isWhole(weight, 0))
      problems.push(`Member types: ${type}'s chance must be a whole number, 0 or more`);
  });
  if (weights.every((weight) => weight === 0))
    problems.push("Member types: at least one chance must be above 0");

  if (data.classes.length === 0) problems.push("Classes: none yet");
  checkRepeats(
    "Classes",
    data.classes.map((c) => c.name),
  );
  for (const c of data.classes) {
    if (c.health === null) problems.push(`${c.name}: no health yet`);
    else if (!isWhole(c.health, 1))
      problems.push(`${c.name}: health must be a whole number, 1 or more`);
    for (const type of MEMBER_TYPES) {
      if (c.titles[type].length === 0) problems.push(`${c.name}: no ${type} titles yet`);
      checkRepeats(`${c.name} ${type} titles`, c.titles[type]);
    }
  }

  if (data.traits.length === 0) problems.push("Traits: none yet");
  checkRepeats(
    "Traits",
    data.traits.map((t) => t.name),
  );
  const classNames = new Set(data.classes.map((c) => c.name));
  for (const t of data.traits) {
    if (t.chance === null) problems.push(`${t.name}: no chance yet`);
    else if (!isWhole(t.chance, 0, 100))
      problems.push(`${t.name}: chance must be a whole number from 0 to 100`);
    for (const [className, chance] of Object.entries(t.classChance ?? {})) {
      if (!classNames.has(className))
        problems.push(`${t.name}: has a chance for "${className}", which isn't a class`);
      if (!isWhole(chance, 0, 100))
        problems.push(`${t.name}: ${className} chance must be a whole number from 0 to 100`);
    }
  }
  // Traits are rolled again until one comes up, so every class needs at least one that can.
  if (data.traits.length > 0 && data.traits.every((t) => t.chance !== null)) {
    for (const c of data.classes) {
      if (data.traits.every((t) => traitChance(t, c.name) === 0))
        problems.push(`${c.name}: every trait has a chance of 0`);
    }
  }
  return problems;
}

/**
 * A random first and last name. `takenNames` holds every full name used so far, living or in the
 * Graveyard. Once every combination is taken, any full name can be used again.
 */
export function generateName(
  names: { first: string[]; last: string[] },
  takenNames: ReadonlySet<string>,
  random: Random,
): { firstName: string; lastName: string } {
  const all = names.first.flatMap((firstName) =>
    names.last.map((lastName) => ({ firstName, lastName })),
  );
  const unused = all.filter((name) => !takenNames.has(fullName(name)));
  return random.pick(unused.length > 0 ? unused : all);
}

const traitChance = (trait: TraitData, className: string): number =>
  trait.earned ? 0 : (trait.classChance?.[className] ?? trait.chance ?? 0);

/** Rolls each trait on its own. None: roll again. More than 4: keep 4 at random. */
export function generateTraits(
  traits: TraitData[],
  className: string,
  random: Random,
  /** Extra chance per trait from the member's culture. */
  culture: Record<string, number> = {},
): string[] {
  let rolled: string[];
  do {
    rolled = traits
      .filter((trait) => random.percent(traitChance(trait, className) + (culture[trait.name] ?? 0)))
      .map((trait) => trait.name);
  } while (rolled.length === 0);
  return random.sample(rolled, MAX_TRAITS);
}

export function generateMember(
  data: MemberData,
  takenNames: ReadonlySet<string>,
  random: Random,
): Member {
  const problems = findDataProblems(data);
  if (problems.length > 0) throw new Error(`Member data isn't ready:\n${problems.join("\n")}`);

  const memberClass = random.pick(data.classes);
  const memberType = random.pickWeighted(
    MEMBER_TYPES,
    (type) => data.memberTypeWeights[type] as number,
  );
  const health = memberClass.health as number;
  return {
    ...generateName(data.names, takenNames, random),
    className: memberClass.name,
    memberType,
    title: random.pick(memberClass.titles[memberType]),
    traits: generateTraits(data.traits, memberClass.name, random),
    health: { current: health, max: health },
  };
}

/** Fills in a class's description with random words. */
export function describe(memberClass: ClassData, name: string, random: Random): string {
  return (memberClass.description ?? "{name}")
    .replace("{name}", name)
    .replace(/\{(\w+)\}/g, (_, blank: string) =>
      random.pick(memberClass.words?.[blank] ?? [blank]),
    );
}
