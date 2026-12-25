// Plays whole games with simple bots, to see whether one strategy beats the rest.
//   npm run balance -- [games per strategy]
import { RULES } from "../game/data";
import type { GameState } from "../game/state";
import { play, type Strategy } from "./bot";

const games = Number(process.argv[2] ?? 60);
// Try other values without editing the data: npm run balance -- 40 danger.base=1 danger.depth=1.2
for (const arg of process.argv.slice(3)) {
  const [path, value] = arg.split("=") as [string, string];
  const [group, key] = path.split(".") as [string, string];
  (RULES as unknown as Record<string, Record<string, number>>)[group]![key] = Number(value);
}
const strategies: Strategy[] = [
  { name: "mixed, solo x3", size: 1, parties: 3 },
  { name: "mixed, party of 3", size: 3, parties: 1 },
  { name: "mixed, 2 parties of 3", size: 3, parties: 2 },
  { name: "mixed, party of 5", size: 5, parties: 1 },
  { name: "mixed, 2 parties of 5", size: 5, parties: 2 },
  { name: "mixed, party of 9", size: 9, parties: 1 },
  ...(["sharpen", "enchant", "tend", "scout", "learn"] as const).map((prefer) => ({
    name: `always ${prefer}, 2 of 3`,
    size: 3,
    parties: 2,
    prefer,
  })),
];
console.log(
  "strategy".padEnd(26),
  "escaped",
  " lost",
  " days",
  "fights won",
  "deaths",
  "strands",
  " gold",
  "chambers",
  "wrath",
);
for (const s of strategies) {
  const all = Array.from({ length: games }, (_, i) => play(i + 1, s));
  const avg = (f: (g: GameState) => number) => all.reduce((n, g) => n + f(g), 0) / all.length;
  const wins = all.filter((g) => g.over?.won);
  console.log(
    s.name.padEnd(26),
    `${Math.round((wins.length / games) * 100)}%`.padStart(7),
    `${Math.round((all.filter((g) => g.over && !g.over.won).length / games) * 100)}%`.padStart(5),
    (wins.length ? wins.reduce((n, g) => n + g.day, 0) / wins.length : 0).toFixed(0).padStart(5),
    `${Math.round(avg((g) => g.stats.won / Math.max(1, g.stats.fights)) * 100)}%`.padStart(10),
    avg((g) => g.fallen.length)
      .toFixed(1)
      .padStart(6),
    avg((g) => g.strands)
      .toFixed(1)
      .padStart(7),
    avg((g) => g.gold)
      .toFixed(0)
      .padStart(5),
    avg((g) => g.stats.chambers)
      .toFixed(0)
      .padStart(8),
    avg((g) => g.wrath)
      .toFixed(0)
      .padStart(5),
  );
}
