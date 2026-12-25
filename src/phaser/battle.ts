import Phaser from "phaser";
import type { Battle, BattleEvent, CellKind, FighterView } from "../game/state";
import { ELEMENT_COLORS, figure, hex, mount } from "./look";

/** Two flat tones per place, standing in for real backdrops. */
const BACK: Record<CellKind, [string, string, string]> = {
  hall: ["#2c120a", "#5a2512", "#8c4a22"],
  passage: ["#1a0b07", "#3a170d", "#5c2613"],
  cavern: ["#170a08", "#3d150d", "#6b2614"],
  ruin: ["#20110b", "#4a2716", "#7a4a2c"],
  tomb: ["#15100e", "#332621", "#5a463b"],
  city: ["#2a140a", "#63300f", "#a35a20"],
  tavern: ["#2a1409", "#5e2f10", "#96531f"],
  campfire: ["#1c0c07", "#48200e", "#8a3f18"],
  lair: ["#200504", "#560d08", "#8f1c10"],
  gate: ["#241109", "#6b3a1c", "#d08a4a"],
};
interface Actor {
  view: FighterView;
  box: Phaser.GameObjects.Container;
  bar: Phaser.GameObjects.Graphics;
  health: number;
  s: number;
  x: number;
  y: number;
}

class BattleScene extends Phaser.Scene {
  battle: Battle | null = null;
  speed = 1;
  at = 0;
  running = false;
  onLine: (text: string) => void = () => {};
  onEnd: () => void = () => {};
  private actors = new Map<string, Actor>();
  private ready = false;
  private wait = 0;
  constructor() {
    super("battle");
  }
  create() {
    this.ready = true;
    this.begin();
  }
  begin() {
    if (!this.ready) return;
    this.tweens.killAll();
    this.children.removeAll(true);
    this.actors.clear();
    if (!this.battle || this.scale.width < 20) return;
    this.backdrop(this.battle.kind);
    for (const side of [0, 1] as const)
      this.line(
        this.battle.fighters.filter((f) => f.side === side),
        side,
      );
    // Catch up if the view was resized mid-fight.
    for (const e of this.battle.events.slice(0, this.at)) this.settle(e);
    this.wait = 500;
  }
  private backdrop(kind: CellKind) {
    const { width: w, height: h } = this.scale;
    const [far, middle, near] = BACK[kind].map(hex) as [number, number, number];
    const g = this.add.graphics();
    const floor = h * 0.52;
    g.fillGradientStyle(far, far, middle, middle, 1).fillRect(0, 0, w, h);
    const poly = (color: number, alpha: number, ...pts: [number, number][]) =>
      g.fillStyle(color, alpha).fillPoints(
        pts.map(([x, y]) => new Phaser.Math.Vector2(x * w, y * h)),
        true,
      );
    if (kind === "cavern" || kind === "lair" || kind === "campfire") {
      for (let i = 0; i < 9; i++)
        poly(
          near,
          0.35,
          [i / 9, 0],
          [(i + 0.9) / 9, 0],
          [(i + 0.45) / 9, 0.12 + ((i * 37) % 10) / 45],
        );
      for (let i = 0; i < 6; i++)
        poly(
          near,
          0.3,
          [i / 6, 0.52],
          [(i + 0.8) / 6, 0.52],
          [(i + 0.4) / 6, 0.52 - 0.08 - ((i * 23) % 7) / 60],
        );
    } else if (kind === "tomb" || kind === "hall") {
      for (let i = 0; i < 5; i++) {
        g.fillStyle(near, 0.3).fillRoundedRect(
          w * (0.04 + i * 0.196),
          h * 0.14,
          w * 0.13,
          floor - h * 0.14,
          { tl: w * 0.065, tr: w * 0.065, bl: 0, br: 0 },
        );
        g.fillStyle(far, 0.7).fillRoundedRect(
          w * (0.06 + i * 0.196),
          h * 0.2,
          w * 0.09,
          floor - h * 0.2,
          { tl: w * 0.045, tr: w * 0.045, bl: 0, br: 0 },
        );
      }
    } else if (kind === "ruin") {
      for (let i = 0; i < 7; i++) {
        const top = [0.1, 0.3, 0.16, 0.38, 0.12, 0.26, 0.2][i]!;
        g.fillStyle(near, 0.4).fillRect(
          w * (0.03 + i * 0.145),
          h * top,
          w * 0.055,
          floor - h * top,
        );
        if (i % 2 === 0) g.fillRect(w * (0.018 + i * 0.145), h * top, w * 0.08, h * 0.025);
      }
    } else if (kind === "city" || kind === "tavern") {
      for (let i = 0; i < 8; i++) {
        const top = [0.26, 0.16, 0.32, 0.2, 0.28, 0.12, 0.3, 0.22][i]!;
        poly(
          near,
          0.42,
          [i / 8, 0.52],
          [i / 8, top],
          [(i + 0.46) / 8, top - 0.08],
          [(i + 0.92) / 8, top],
          [(i + 0.92) / 8, 0.52],
        );
        g.fillStyle(0xffd27a, 0.7).fillRect(
          w * ((i + 0.36) / 8),
          h * (top + 0.07),
          w * 0.018,
          h * 0.03,
        );
      }
    } else if (kind === "gate") {
      g.fillStyle(near, 0.5).fillRect(w * 0.3, h * 0.05, w * 0.4, floor - h * 0.05);
      g.fillStyle(0xfff3d6, 0.9).fillRect(w * 0.492, h * 0.05, w * 0.016, floor - h * 0.05);
      g.fillStyle(0xfff3d6, 0.12).fillTriangle(w * 0.5, h * 0.1, w * 0.2, h, w * 0.8, h);
    } else {
      poly(near, 0.35, [0, 0], [0.32, 0.18], [0.32, 0.45], [0, 0.6]);
      poly(near, 0.35, [1, 0], [0.68, 0.18], [0.68, 0.45], [1, 0.6]);
      poly(far, 0.8, [0.32, 0.18], [0.68, 0.18], [0.68, 0.45], [0.32, 0.45]);
    }
    g.fillStyle(far, 0.88).fillRect(0, floor, w, h - floor);
    g.fillStyle(near, 0.22).fillEllipse(w / 2, h * 0.78, w * 0.98, h * 0.36);
  }
  private line(fighters: FighterView[], side: 0 | 1) {
    const { width: w, height: h } = this.scale;
    const n = fighters.length;
    const rows = n <= 3 ? n : n <= 8 ? Math.ceil(n / 2) : Math.ceil(n / 3);
    const cols = Math.ceil(n / rows);
    const top = h * 0.46;
    const room = h * 0.5;
    const s = Math.min((w * 0.44) / cols / 1.9, room / Math.max(1.6, rows) / 1.75, h * 0.13);
    fighters.forEach((view, i) => {
      const row = i % rows;
      const col = Math.floor(i / rows);
      const size = s * (view.boss ? Math.min(1.7, (h * 0.17) / s) : 1);
      const lean = (row - (rows - 1) / 2) * s * 0.35;
      const x =
        (side === 0 ? w * 0.4 - col * s * 1.95 : w * 0.6 + col * s * 1.95) -
        lean * (side === 0 ? 1 : -1) +
        (view.boss ? size * 0.4 : 0);
      const y = rows === 1 ? h * 0.7 : top + (room * (row + 0.5)) / rows;
      const body = this.add.graphics();
      figure(body, view.shape, size, hex(view.color));
      const letter = this.add
        .text(0, size * (view.shape === "human" ? 0.32 : 0.12), view.letter, {
          fontFamily: "Alegreya Sans, sans-serif",
          fontStyle: "bold",
          fontSize: `${Math.round(size * 0.7)}px`,
          color: "#1c0a06",
        })
        .setOrigin(0.5);
      const bar = this.add.graphics();
      const box = this.add.container(x, y, [body, letter, bar]).setDepth(y);
      const actor: Actor = { view, box, bar, health: view.health, s: size, x, y };
      this.actors.set(view.id, actor);
      this.health(actor);
    });
  }
  private health(a: Actor) {
    const w = a.s * 1.3;
    const y = -a.s * 1.22;
    a.bar.clear();
    if (a.health <= 0) return;
    a.bar.fillStyle(0x0b0403, 0.85).fillRect(-w / 2 - 1, y - 1, w + 2, a.s * 0.14 + 2);
    a.bar
      .fillStyle(a.view.side === 0 ? 0xffc877 : 0xe2432a, 1)
      .fillRect(-w / 2, y, (w * a.health) / a.view.max, a.s * 0.14);
  }
  private settle(e: BattleEvent) {
    if (e.t === "hit" || e.t === "heal") {
      const b = this.actors.get(e.b)!;
      b.health = e.hp;
      this.health(b);
    }
    if (e.t === "down") {
      const b = this.actors.get(e.b)!;
      b.health = 0;
      b.box.setAlpha(0.22).setAngle(b.view.side === 0 ? -78 : 78);
      this.health(b);
    }
  }
  private pop(a: Actor, text: string, color: string, big = false) {
    const size = Math.max(13 * Math.min(3, window.devicePixelRatio || 1), a.s * (big ? 0.72 : 0.5));
    const t = this.add
      .text(a.box.x + (Math.random() - 0.5) * a.s, a.box.y - a.s * 1.2, text, {
        fontFamily: "Alegreya Sans, sans-serif",
        fontStyle: "bold",
        fontSize: `${Math.round(size)}px`,
        color,
        stroke: "#160805",
        strokeThickness: size * 0.2,
      })
      .setOrigin(0.5)
      .setDepth(9999);
    this.tweens.add({
      targets: t,
      y: t.y - a.s * 0.9,
      alpha: 0,
      duration: 850 / this.speed,
      ease: "Quad.easeOut",
      onComplete: () => t.destroy(),
    });
  }
  override update(_: number, delta: number) {
    if (!this.running || !this.battle || this.actors.size === 0) return;
    this.wait -= delta * this.speed;
    if (this.wait > 0) return;
    const e = this.battle.events[this.at++];
    if (!e) {
      this.running = false;
      this.time.delayedCall(450, () => this.onEnd());
      return;
    }
    this.wait = this.show(e);
  }
  private show(e: BattleEvent): number {
    const name = (id: string) => this.actors.get(id)!.view.name;
    this.settle(e);
    const ms = (n: number) => n / this.speed;
    switch (e.t) {
      case "hit": {
        const a = this.actors.get(e.a)!;
        const b = this.actors.get(e.b)!;
        const way = a.view.side === 0 ? 1 : -1;
        this.tweens.add({
          targets: a.box,
          x: { from: a.x, to: a.x + way * a.s * 0.5 },
          duration: ms(90),
          yoyo: true,
        });
        this.tweens.add({
          targets: b.box,
          x: { from: b.x, to: b.x + way * b.s * 0.22 },
          duration: ms(70),
          yoyo: true,
          delay: ms(70),
        });
        this.pop(b, `${e.n}${e.crit ? "!" : ""}`, ELEMENT_COLORS[e.el], e.crit || e.tag === "weak");
        this.onLine(
          `${name(e.a)} hits ${name(e.b)} for ${e.n}${e.tag === "weak" ? ". It bites deep" : e.tag === "strong" ? ". It barely marks them" : ""}`,
        );
        return 250;
      }
      case "miss":
        this.pop(this.actors.get(e.b)!, "dodge", "#f0dcc4");
        this.onLine(`${name(e.b)} slips away from ${name(e.a)}`);
        return 200;
      case "spell": {
        const a = this.actors.get(e.a)!;
        const ring = this.add.graphics({ x: a.box.x, y: a.box.y }).setDepth(9998);
        ring.lineStyle(a.s * 0.14, hex(ELEMENT_COLORS[e.el]), 1).strokeCircle(0, 0, a.s * 0.7);
        this.tweens.add({
          targets: ring,
          scale: 2.1,
          alpha: 0,
          duration: ms(420),
          onComplete: () => ring.destroy(),
        });
        this.pop(a, e.name, ELEMENT_COLORS[e.el]);
        this.onLine(`${name(e.a)} casts ${e.name}`);
        return 330;
      }
      case "heal":
        this.pop(this.actors.get(e.b)!, `+${e.n}`, "#ffe9b8");
        return 130;
      case "shield":
        this.pop(this.actors.get(e.b)!, `shield ${e.n}`, "#ffc24a");
        return 60;
      case "stun":
        this.pop(this.actors.get(e.b)!, "stunned", "#fff6ee");
        return 130;
      case "down":
        this.onLine(`${name(e.b)} falls`);
        return 330;
    }
  }
}

export function createBattle(parent: HTMLElement) {
  const scene = new BattleScene();
  const { game } = mount(parent, scene, () => scene.begin());
  return {
    play(battle: Battle, speed: number, onLine: (text: string) => void, onEnd: () => void) {
      Object.assign(scene, { battle, speed, at: 0, onLine, onEnd, running: true });
      game.loop.wake();
      scene.begin();
    },
    speed(n: number) {
      scene.speed = n;
    },
    stop() {
      scene.running = false;
      scene.battle = null;
      game.loop.sleep();
    },
    progress: () => (scene.battle ? scene.at / Math.max(1, scene.battle.events.length) : 1),
  };
}
