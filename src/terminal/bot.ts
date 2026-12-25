// A simple player, used to test balance and to check that whole games run without breaking.
import {
  breakCamp,
  buy,
  canPromote,
  equip,
  hire,
  hirePrice,
  idleMembers,
  newGame,
  nextDay,
  promote,
  promotePrice,
  selfCamp,
  sendParty,
  takeJob,
  upgradeScore,
  waiting,
  wantsHome,
  weeklyWages,
  type Action,
} from "../game/game";
import type { GameState } from "../game/state";

export interface Strategy {
  name: string;
  size: number;
  parties: number;
  prefer?: Action;
}
export function manage(g: GameState, s: Strategy) {
  for (const p of waiting(g)) {
    selfCamp(g, p, s.prefer);
    const low = wantsHome(g, p);
    breakCamp(g, p, low ? { type: "home" } : undefined);
  }
  for (const m of g.members)
    if (canPromote(m) && g.gold > promotePrice(m) + 30)
      promote(g, m.id, m.traits.length < 4 ? "trait" : "health") || promote(g, m.id, "health");
  const want = s.size * s.parties + 1;
  for (const m of [...g.hires].sort((a, b) => hirePrice(a) - hirePrice(b)))
    if (g.members.length < want && g.gold - hirePrice(m) >= weeklyWages(g) * 0.8) hire(g, m.id);
  for (const item of [...g.store]) {
    if (item.kind === "spell") continue;
    const best = idleMembers(g).sort((a, b) => upgradeScore(b, item) - upgradeScore(a, item))[0];
    if (best && upgradeScore(best, item) > 0.5) {
      g.store = g.store.filter((x) => x !== item);
      const old = equip(best, item);
      if (old) g.store.push(old);
    }
  }
  // Sell what nobody uses.
  for (const item of [...g.store])
    if (item.kind !== "spell" && g.store.length > 6) {
      g.store = g.store.filter((x) => x !== item);
      g.gold += 8 * (item.tier + 1);
    }
  for (const o of [...g.market]) if (g.gold > o.price + weeklyWages(g) + 60) buy(g, o.item.id);
  for (const j of g.jobs)
    if (!j.taken && g.jobs.filter((x) => x.taken).length < 3) takeJob(g, j.id);
  const fit = idleMembers(g)
    .filter((m) => m.health.current / m.health.max > 0.85)
    .sort((a, b) => b.fights - a.fights);
  while (
    g.parties.length < s.parties &&
    fit.length >= Math.min(s.size, Math.max(1, Math.floor(g.members.length / s.parties)))
  ) {
    const team = fit.splice(0, s.size);
    if (team.length === 0) break;
    const ready = team.reduce((n, m) => n + m.fights, 0) / team.length > 4 + g.strands * 3;
    const job = g.jobs.find(
      (j) =>
        j.taken && !g.parties.some((p) => p.heading.type === "go" && p.heading.cell === j.cell),
    );
    const tomes = g.store
      .filter((i) => i.kind === "spell")
      .slice(0, 2)
      .map((i) => i.id);
    const chasing = g.parties.some((p) => p.heading.type === "go" && p.heading.cell === g.thread);
    sendParty(
      g,
      team.map((m) => m.id),
      ready && !chasing
        ? { type: "go", cell: g.thread }
        : job
          ? { type: "go", cell: job.cell }
          : { type: "explore" },
      "ask",
      tomes,
    );
  }
}
export function play(seed: number, s: Strategy) {
  const g = newGame(seed);
  while (!g.over && g.day < 260) {
    manage(g, s);
    nextDay(g);
  }
  return g;
}
