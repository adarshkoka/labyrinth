import Phaser from "phaser";
import { factionData } from "../game/data";
import { route } from "../game/game";
import { SIDES } from "../game/maze";
import type { GameState } from "../game/state";
import { hex, mount, PLACE_COLORS, placeSign } from "./look";

const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

class MapScene extends Phaser.Scene {
  state: GameState | null = null;
  picked = -1;
  private floor!: Phaser.GameObjects.Graphics;
  private walls!: Phaser.GameObjects.Graphics;
  private signs!: Phaser.GameObjects.Graphics;
  private live!: Phaser.GameObjects.Graphics;
  private labels: Phaser.GameObjects.Text[] = [];
  private ready = false;
  private clock = 0;
  private ways = new Map<number, number[]>();

  constructor() {
    super("map");
  }
  create() {
    this.floor = this.add.graphics();
    this.walls = this.add.graphics();
    this.signs = this.add.graphics();
    this.live = this.add.graphics();
    this.ready = true;
    this.draw();
  }
  get cell() {
    return this.state
      ? Math.min(this.scale.width, this.scale.height) / (this.state.world.size + 0.5)
      : 1;
  }
  spot(i: number) {
    const size = this.state!.world.size;
    const c = this.cell;
    const left = (this.scale.width - c * size) / 2;
    const top = (this.scale.height - c * size) / 2;
    return { x: left + ((i % size) + 0.5) * c, y: top + (Math.floor(i / size) + 0.5) * c };
  }
  draw() {
    if (!this.ready || !this.state) return;
    const { world } = this.state;
    const c = this.cell;
    const h = c / 2;
    for (const g of [this.floor, this.walls, this.signs]) g.clear();
    for (const t of this.labels) t.destroy();
    this.labels = [];

    // The table the model stands on.
    const a = this.spot(0);
    const side = c * world.size;
    this.floor
      .fillStyle(0x1a0c08, 1)
      .fillRect(a.x - h - c * 0.12, a.y - h - c * 0.12, side + c * 0.24, side + c * 0.24);
    this.floor.fillStyle(0x100705, 1).fillRect(a.x - h, a.y - h, side, side);

    // Soft light pooling in every known chamber.
    this.floor.setBlendMode(Phaser.BlendModes.NORMAL);
    world.cells.forEach((cell, i) => {
      const { x, y } = this.spot(i);
      if (!cell.seen) {
        // Unlit stone, each block a shade different, so the size of what's unknown is visible.
        const shade = ((i * 2654435761) >>> 28) / 15;
        this.floor
          .fillStyle(
            Phaser.Display.Color.GetColor(24 + shade * 14, 11 + shade * 6, 7 + shade * 4),
            1,
          )
          .fillRect(x - h + 1, y - h + 1, c - 2, c - 2);
        return;
      }
      const near = 1 - cell.depth;
      const tone = Phaser.Display.Color.Interpolate.ColorWithColor(
        new Phaser.Display.Color(74, 21, 12),
        new Phaser.Display.Color(150, 52, 24),
        100,
        near * 100,
      );
      this.floor
        .fillStyle(Phaser.Display.Color.GetColor(tone.r, tone.g, tone.b), 1)
        .fillRect(x - h, y - h, c + 0.5, c + 0.5);
      this.floor.fillStyle(0xff6a2b, 0.07 + near * 0.07).fillCircle(x, y, h * 0.8);
      const holder = world.regions[cell.region]?.holder;
      if (holder && this.state!.world.factions.find((f) => f.id === holder)?.met)
        this.floor
          .fillStyle(hex(factionData(holder).color), 0.1)
          .fillRect(x - h, y - h, c + 0.5, c + 0.5);
    });

    // Walls stand up off the floor: a dark face below, a lit edge on top.
    const thick = Math.max(2, c * 0.16);
    const rise = c * 0.13;
    const lines: [number, number, number, number][] = [];
    world.cells.forEach((cell, i) => {
      if (!cell.seen) return;
      const { x, y } = this.spot(i);
      for (const s of SIDES) {
        if (cell.open & s.bit) continue;
        if (s.dx === 0) lines.push([x - h, y + s.dy * h, x + h, y + s.dy * h]);
        else lines.push([x + s.dx * h, y - h, x + s.dx * h, y + h]);
      }
    });
    const pass = (width: number, color: number, alpha: number, dy: number) => {
      this.walls.fillStyle(color, alpha);
      for (const [x1, y1, x2, y2] of lines)
        this.walls.fillRect(
          Math.min(x1, x2) - width / 2,
          Math.min(y1, y2) - width / 2 + dy,
          Math.abs(x2 - x1) + width,
          Math.abs(y2 - y1) + width,
        );
    };
    pass(thick * 2.6, 0xff4a1a, 0.08, 0);
    pass(thick, 0x3a0f08, 1, rise);
    pass(thick, 0xa93a1c, 1, 0);
    pass(thick * 0.42, 0xff9a5c, 1, -thick * 0.2);

    // Places, and dim marks for what has only been glimpsed.
    world.cells.forEach((cell, i) => {
      if (cell.kind === "passage" || (!cell.seen && !cell.scouted)) return;
      const { x, y } = this.spot(i);
      const spent = cell.cleared || (cell.kind === "cavern" && cell.seen);
      const color = hex(
        cell.legend !== undefined && cell.seen ? "#ff3d1f" : PLACE_COLORS[cell.kind],
      );
      placeSign(
        this.signs,
        cell.kind,
        x,
        y,
        h * (cell.kind === "city" || cell.kind === "hall" ? 0.62 : 0.46),
        color,
        !cell.seen ? 0.45 : spent ? 0.42 : 1,
      );
    });
    for (const job of this.state.jobs) {
      if (!job.taken) continue;
      const { x, y } = this.spot(job.cell);
      const r = h * 0.72;
      this.signs
        .lineStyle(Math.max(2, c * 0.09), hex(factionData(job.from).color), 1)
        .strokePoints(
          [
            new Phaser.Math.Vector2(x, y - r),
            new Phaser.Math.Vector2(x + r, y),
            new Phaser.Math.Vector2(x, y + r),
            new Phaser.Math.Vector2(x - r, y),
          ],
          true,
        );
    }
    this.ways = new Map(this.state.parties.map((p) => [p.id, p.camp ? [] : route(this.state!, p)]));
    this.state.parties.forEach((p) => {
      const { x, y } = this.token(p.id);
      this.labels.push(
        this.add
          .text(x, y, String(p.members.length), {
            fontFamily: "Alegreya Sans, sans-serif",
            fontStyle: "bold",
            fontSize: `${Math.round(c * 0.52)}px`,
            color: "#2a0d06",
          })
          .setOrigin(0.5),
      );
    });
    this.animate();
  }
  private token(id: number) {
    const p = this.state!.parties.find((x) => x.id === id)!;
    const together = this.state!.parties.filter((x) => x.at === p.at);
    const { x, y } = this.spot(p.at);
    return { x: x + (together.indexOf(p) - (together.length - 1) / 2) * this.cell * 0.55, y };
  }
  override update(_: number, delta: number) {
    this.clock += delta;
    if (this.ready && this.state && !still) this.animate();
  }
  private animate() {
    const g = this.live.clear();
    const c = this.cell;
    const beat = still ? 0.6 : 0.5 + 0.5 * Math.sin(this.clock / 520);
    const { world, thread } = this.state!;
    // Ariadne's thread, from the hall toward wherever it pulls next.
    const from = this.spot(world.home);
    const to = this.spot(thread);
    const bend = new Phaser.Math.Vector2(-(to.y - from.y), to.x - from.x).scale(0.18);
    const curve = new Phaser.Curves.QuadraticBezier(
      new Phaser.Math.Vector2(from.x, from.y),
      new Phaser.Math.Vector2((from.x + to.x) / 2 + bend.x, (from.y + to.y) / 2 + bend.y),
      new Phaser.Math.Vector2(to.x, to.y),
    );
    const pts = curve.getPoints(48);
    g.lineStyle(Math.max(1.5, c * 0.07), 0xff2b2b, 0.75);
    for (let i = 0; i < pts.length - 1; i++)
      if ((i + Math.floor(this.clock / 160)) % 4 !== 0)
        g.lineBetween(pts[i]!.x, pts[i]!.y, pts[i + 1]!.x, pts[i + 1]!.y);
    g.lineStyle(Math.max(2, c * 0.1), 0xff2b2b, 0.95).strokeCircle(
      to.x,
      to.y,
      c * (0.42 + beat * 0.14),
    );
    for (const p of this.state!.parties) {
      const way = this.ways.get(p.id) ?? [];
      g.fillStyle(0xffd9a0, 0.55);
      for (const step of way.slice(0, 12)) {
        const at = this.spot(step);
        g.fillCircle(at.x, at.y, c * 0.08);
      }
      const { x, y } = this.token(p.id);
      g.fillStyle(0xffa24a, 0.1 + beat * 0.08).fillCircle(x, y, c * 1.35);
      g.fillStyle(0xffa24a, 0.18).fillCircle(x, y, c * 0.75);
      g.fillStyle(p.camp ? 0xffffff : 0xffc877, 1).fillCircle(x, y, c * 0.36);
    }
    if (this.picked >= 0) {
      const { x, y } = this.spot(this.picked);
      g.lineStyle(Math.max(2, c * 0.1), 0xffffff, 1).strokeRect(x - c * 0.5, y - c * 0.5, c, c);
    }
  }
}

export function createMap(parent: HTMLElement, onPick: (cell: number) => void) {
  const scene = new MapScene();
  const { ratio } = mount(parent, scene, () => scene.draw());
  parent.addEventListener("click", (e) => {
    if (!scene.state) return;
    const box = parent.getBoundingClientRect();
    const size = scene.state.world.size;
    const first = scene.spot(0);
    const x = Math.round(((e.clientX - box.left) * ratio() - first.x) / scene.cell);
    const y = Math.round(((e.clientY - box.top) * ratio() - first.y) / scene.cell);
    if (x >= 0 && y >= 0 && x < size && y < size) onPick(y * size + x);
  });
  return {
    show(state: GameState, picked = -1) {
      scene.state = state;
      scene.picked = picked;
      scene.draw();
    },
  };
}
