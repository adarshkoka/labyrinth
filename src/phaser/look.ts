// Placeholder graphics only: plain shapes and letters, all meant to be replaced by real art.
import Phaser from "phaser";
import type { Element } from "../game/data";
import type { CellKind } from "../game/state";

export const hex = (color: string) => Phaser.Display.Color.HexStringToColor(color).color;
export const ELEMENT_COLORS: Record<Element, string> = {
  steel: "#e2d3bd",
  fire: "#ff6a2b",
  ice: "#fff6ee",
  storm: "#ffe67d",
  dark: "#b8698f",
  light: "#ffc24a",
};
export const PLACE_COLORS: Record<CellKind, string> = {
  hall: "#ffd9a0",
  passage: "#8a3a20",
  cavern: "#a8492a",
  ruin: "#c98a5e",
  tomb: "#b8a08a",
  city: "#ffcf86",
  tavern: "#f0a552",
  campfire: "#ff8a3a",
  lair: "#ff3d1f",
  gate: "#fff1d6",
};
type G = Phaser.GameObjects.Graphics;

/** A small sign for each kind of place, drawn around 0,0 in a box about 2 wide. */
export function placeSign(
  g: G,
  kind: CellKind,
  x: number,
  y: number,
  s: number,
  color: number,
  alpha = 1,
) {
  g.fillStyle(color, alpha);
  g.lineStyle(Math.max(1, s * 0.22), color, alpha);
  const poly = (...pts: [number, number][]) =>
    g.fillPoints(
      pts.map(([a, b]) => new Phaser.Math.Vector2(x + a * s, y + b * s)),
      true,
    );
  switch (kind) {
    case "hall":
      g.strokeCircle(x, y, s * 1.05);
      g.fillCircle(x, y, s * 0.5);
      break;
    case "city":
      poly([-1, 0.8], [-1, -0.2], [-0.65, -0.7], [-0.3, -0.2], [-0.3, 0.8]);
      poly([-0.2, 0.8], [-0.2, -0.6], [0.1, -1.1], [0.4, -0.6], [0.4, 0.8]);
      poly([0.5, 0.8], [0.5, 0], [0.78, -0.4], [1.05, 0], [1.05, 0.8]);
      break;
    case "tavern":
      poly([-0.8, 0.75], [-0.8, -0.1], [0, -0.85], [0.8, -0.1], [0.8, 0.75]);
      break;
    case "campfire":
      poly([-0.6, 0.6], [-0.35, -0.25], [0, -0.95], [0.3, -0.2], [0.6, 0.6]);
      break;
    case "tomb":
      g.fillRoundedRect(x - s * 0.55, y - s * 0.8, s * 1.1, s * 1.55, {
        tl: s * 0.55,
        tr: s * 0.55,
        bl: 0,
        br: 0,
      });
      break;
    case "ruin":
      g.fillRect(x - s * 0.75, y - s * 0.7, s * 0.36, s * 1.4);
      g.fillRect(x - s * 0.18, y - s * 0.15, s * 0.36, s * 0.85);
      g.fillRect(x + s * 0.4, y - s * 0.45, s * 0.36, s * 1.15);
      break;
    case "cavern":
      g.beginPath();
      g.arc(x, y + s * 0.45, s * 0.75, Math.PI, 0);
      g.closePath();
      g.fillPath();
      break;
    case "lair":
      poly(
        [-0.95, -0.9],
        [-0.4, -0.45],
        [0.4, -0.45],
        [0.95, -0.9],
        [0.6, 0.2],
        [0, 0.95],
        [-0.6, 0.2],
      );
      break;
    case "gate":
      g.strokeRect(x - s * 0.8, y - s * 0.85, s * 1.6, s * 1.7);
      g.lineBetween(x, y - s * 0.85, x, y + s * 0.85);
      break;
    default:
  }
}

/** A person, creature or boss as a plain shape. `s` is half its height. */
export function figure(g: G, shape: string, s: number, color: number) {
  const poly = (...pts: [number, number][]) =>
    g.fillPoints(
      pts.map(([a, b]) => new Phaser.Math.Vector2(a * s, b * s)),
      true,
    );
  g.fillStyle(0x000000, 0.45);
  g.fillEllipse(0, s, s * 1.5, s * 0.34);
  g.fillStyle(color, 1);
  switch (shape) {
    case "human":
      g.fillCircle(0, -s * 0.62, s * 0.33);
      poly([-0.5, 1], [-0.44, -0.12], [-0.2, -0.28], [0.2, -0.28], [0.44, -0.12], [0.5, 1]);
      break;
    case "bull":
      poly([-0.7, 1], [-0.8, -0.1], [-0.4, -0.35], [0.4, -0.35], [0.8, -0.1], [0.7, 1]);
      poly(
        [-1.05, -1.15],
        [-0.5, -0.75],
        [0.5, -0.75],
        [1.05, -1.15],
        [0.62, -0.35],
        [0, -0.05],
        [-0.62, -0.35],
      );
      break;
    case "tri":
      poly([0, -0.9], [0.75, 1], [-0.75, 1]);
      break;
    case "wedge":
      poly([-0.95, 0.15], [0.7, -0.55], [0.9, 1], [-0.3, 1]);
      break;
    case "diamond":
      poly([0, -0.95], [0.7, 0.05], [0, 1], [-0.7, 0.05]);
      break;
    case "hex":
      poly([-0.45, -0.95], [0.45, -0.95], [0.9, 0], [0.55, 1], [-0.55, 1], [-0.9, 0]);
      break;
    case "drop":
      poly(
        [0, -1],
        [0.42, -0.25],
        [0.55, 0.35],
        [0.35, 1],
        [0.1, 0.72],
        [-0.12, 1],
        [-0.35, 0.72],
        [-0.55, 0.35],
        [-0.42, -0.25],
      );
      break;
    case "star": {
      const pts: [number, number][] = [];
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const r = i % 2 ? 0.55 : 1;
        pts.push([Math.cos(a) * r, 0.1 + Math.sin(a) * r * 0.9]);
      }
      poly(...pts);
      break;
    }
    default:
      poly([-0.62, -0.8], [0.62, -0.8], [0.62, 1], [-0.62, 1]);
  }
}

/** A Phaser game that fills `parent` at the screen's real sharpness. */
export function mount(parent: HTMLElement, scene: Phaser.Scene, onResize: () => void) {
  const ratio = () => Math.min(3, window.devicePixelRatio || 1);
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: 10,
    height: 10,
    transparent: true,
    banner: false,
    audio: { noAudio: true },
    input: { keyboard: false, mouse: false, touch: false },
    scale: { mode: Phaser.Scale.NONE },
    render: { antialias: true },
    scene,
  });
  const fit = () => {
    const w = parent.clientWidth;
    const h = parent.clientHeight;
    if (w < 2 || h < 2 || !game.canvas) return;
    game.scale.resize(Math.round(w * ratio()), Math.round(h * ratio()));
    Object.assign(game.canvas.style, { width: `${w}px`, height: `${h}px`, display: "block" });
    onResize();
  };
  game.events.once(Phaser.Core.Events.READY, fit);
  new ResizeObserver(fit).observe(parent);
  return { game, fit, ratio };
}
