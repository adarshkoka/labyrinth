import { FACTIONS, RULES } from "./data";
import type { Random } from "./random";
import type { Cell, CellKind, World } from "./state";

export const SIDES = [
  { bit: 1, back: 4, dx: 0, dy: -1 },
  { bit: 2, back: 8, dx: 1, dy: 0 },
  { bit: 4, back: 1, dx: 0, dy: 1 },
  { bit: 8, back: 2, dx: -1, dy: 0 },
] as const;

type Grid = Pick<World, "size" | "cells">;

export const xy = (grid: Pick<World, "size">, cell: number) => ({
  x: cell % grid.size,
  y: Math.floor(cell / grid.size),
});
export function beside(grid: Pick<World, "size">, cell: number, side: (typeof SIDES)[number]) {
  const { x, y } = xy(grid, cell);
  const nx = x + side.dx;
  const ny = y + side.dy;
  return nx < 0 || ny < 0 || nx >= grid.size || ny >= grid.size ? -1 : ny * grid.size + nx;
}
export const gap = (grid: Pick<World, "size">, a: number, b: number) => {
  const p = xy(grid, a);
  const q = xy(grid, b);
  return Math.abs(p.x - q.x) + Math.abs(p.y - q.y);
};
/** Chambers you can walk to directly from this one. */
export const doors = (grid: Grid, cell: number): number[] =>
  SIDES.filter((s) => grid.cells[cell]!.open & s.bit).map((s) => beside(grid, cell, s));

/** Walking distance from `from` to every chamber, moving only through chambers `may` allows. */
export function distances(grid: Grid, from: number, may: (cell: number) => boolean = () => true) {
  const dist = new Array<number>(grid.cells.length).fill(-1);
  const came = new Array<number>(grid.cells.length).fill(-1);
  dist[from] = 0;
  const queue = [from];
  for (let i = 0; i < queue.length; i++) {
    const cell = queue[i]!;
    if (cell !== from && !may(cell)) continue; // may stop here, but not pass through
    for (const next of doors(grid, cell)) {
      if (dist[next] !== -1) continue;
      dist[next] = dist[cell]! + 1;
      came[next] = cell;
      queue.push(next);
    }
  }
  return { dist, came };
}
export function pathTo(came: number[], from: number, to: number): number[] {
  const path: number[] = [];
  for (let at = to; at !== from && at !== -1; at = came[at]!) path.unshift(at);
  return path;
}
export function setDoor(grid: Grid, cell: number, side: (typeof SIDES)[number], open: boolean) {
  const other = beside(grid, cell, side);
  if (other < 0) return;
  const a = grid.cells[cell]!;
  const b = grid.cells[other]!;
  a.open = open ? a.open | side.bit : a.open & ~side.bit;
  b.open = open ? b.open | side.back : b.open & ~side.back;
}

export function buildMaze(random: Random) {
  const size = RULES.maze.size;
  const count = size * size;
  const home = (count - 1) / 2;
  const cells: Cell[] = Array.from({ length: count }, () => ({
    open: 0,
    region: -1,
    depth: 0,
    kind: "passage" as CellKind,
    seen: false,
  }));
  const grid = { size, cells };

  // Carve a maze, then knock through some extra walls so there is more than one way round.
  const visited = new Set([home]);
  const stack = [home];
  while (stack.length > 0) {
    const cell = stack[stack.length - 1]!;
    const options = SIDES.filter((s) => {
      const next = beside(grid, cell, s);
      return next >= 0 && !visited.has(next);
    });
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const side = random.pick(options);
    const next = beside(grid, cell, side);
    setDoor(grid, cell, side, true);
    visited.add(next);
    stack.push(next);
  }
  for (let cell = 0; cell < count; cell++)
    for (const side of SIDES.slice(1, 3))
      if (beside(grid, cell, side) >= 0 && random.next() < RULES.maze.extraPassages)
        setDoor(grid, cell, side, true);
  for (const side of SIDES) setDoor(grid, home, side, true);

  // Eight regions around the guild hall.
  const mid = (size - 1) / 2;
  const turn = random.next() * Math.PI * 2;
  const hearts = FACTIONS.regions.map((_, i) => {
    const angle = turn + (i / FACTIONS.regions.length) * Math.PI * 2;
    const reach = mid * (i % 2 ? 0.86 : 0.6);
    const clamp = (n: number) => Math.max(1, Math.min(size - 2, Math.round(n)));
    return clamp(mid + Math.sin(angle) * reach) * size + clamp(mid + Math.cos(angle) * reach);
  });
  const { dist } = distances(grid, home);
  const deepest = Math.max(...dist);
  cells.forEach((cell, i) => {
    cell.depth = dist[i]! / deepest;
    if (i === home) return;
    let best = Infinity;
    hearts.forEach((heart, r) => {
      const a = xy(grid, i);
      const b = xy(grid, heart);
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d < best) {
        best = d;
        cell.region = r;
      }
    });
  });

  cells[home]!.kind = "hall";
  const free = (i: number) => cells[i]!.kind === "passage" && gap(grid, i, home) > 1;
  hearts.forEach((heart, r) => {
    cells[heart]!.kind = "city";
    const rest = cells.map((_, i) => i).filter((i) => cells[i]!.region === r && free(i));
    const place = (kind: CellKind, n: number) => {
      for (let k = 0; k < n && rest.length > 0; k++)
        cells[rest.splice(random.below(rest.length), 1)[0]!]!.kind = kind;
    };
    place("tavern", 1);
    place("campfire", 2);
    place("tomb", 2);
    place("ruin", 3);
    place("cavern", Math.floor(rest.length * 0.35));
  });

  // Three strands of the thread in three far-off lairs, and the Gate on the outer wall.
  const deepFirst = cells
    .map((_, i) => i)
    .filter((i) => cells[i]!.kind !== "city" && i !== home)
    .toSorted((a, b) => dist[b]! - dist[a]!);
  const edge = (i: number) => {
    const { x, y } = xy(grid, i);
    return x === 0 || y === 0 || x === size - 1 || y === size - 1;
  };
  const gate = deepFirst.find(edge)!;
  cells[gate]!.kind = "gate";
  const lairs: number[] = [];
  for (const i of deepFirst) {
    if (lairs.length === 3) break;
    const far = [gate, ...lairs].every((other) => gap(grid, i, other) >= size * 0.45);
    const depth = cells[i]!.depth;
    if (
      far &&
      depth > 0.3 &&
      depth < 0.85 &&
      !lairs.some((l) => cells[l]!.region === cells[i]!.region)
    )
      lairs.push(i);
  }
  for (const i of deepFirst) {
    if (lairs.length === 3) break;
    if (i !== gate && !lairs.includes(i) && lairs.every((l) => gap(grid, i, l) >= 4)) lairs.push(i);
  }
  lairs.sort((a, b) => dist[a]! - dist[b]!);
  lairs.forEach((i, strand) => Object.assign(cells[i]!, { kind: "lair", strand }));
  return { size, cells, home, gate, hearts, lairs };
}
