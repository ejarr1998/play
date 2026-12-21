/**
 * The illustrated night scenes: palettes and SVG path generators shared by the phone team scenes
 * and the TV village. Everything is deterministic (seeded), so the TV and every phone draw the
 * same stars, trees and lights on every load.
 */
import type { TeamId } from './types';

export type SceneKey = 'tinsel' | 'krampus' | 'frost' | 'mistletoe';

export const SCENE_OF: Record<TeamId, SceneKey> = { t0: 'tinsel', t1: 'krampus', t2: 'frost', t3: 'mistletoe' };

export interface Palette {
  tag: string;
  accent: string;
  glow: string;
  skyTop: string;
  skyMid: string;
  skyBot: string;
  far: string;
  mid: string;
  pineFar: string;
  ground: string;
  moon: string;
  moonX: number;
  /** Where the moon's shadow disc sits (off-canvas = full moon). */
  moonX2: number;
  pineNear: string;
  bankShade: string;
  wall: string;
  roof: string;
}

export const PALETTES: Record<SceneKey, Palette> = {
  tinsel: {
    tag: 'The village that never sleeps', accent: '#F0B941', glow: 'rgba(240,185,65,.55)',
    skyTop: '#0A1230', skyMid: '#2A2350', skyBot: '#6B4A5E', far: '#1E2346', mid: '#262B4E', pineFar: '#161A34', ground: '#C9D3E6',
    moon: '#FFE3A1', moonX: 300, moonX2: -200, pineNear: '#0A0F1E', bankShade: '#8E9CC0', wall: '#2B2440', roof: '#3B2A3A',
  },
  krampus: {
    tag: 'Naughty list, and proud of it', accent: '#FF6378', glow: 'rgba(229,86,106,.6)',
    skyTop: '#12070E', skyMid: '#2E0F1E', skyBot: '#5E1F2C', far: '#2A111C', mid: '#341622', pineFar: '#1E0B14', ground: '#D9CDD4',
    moon: '#F5E6E8', moonX: 96, moonX2: 108, pineNear: '#0E060A', bankShade: '#A88E9C', wall: '#3A1A22', roof: '#4A1E24',
  },
  frost: {
    tag: 'Cold-blooded on the ice', accent: '#7CC4F0', glow: 'rgba(124,196,240,.55)',
    skyTop: '#040A1C', skyMid: '#0E2444', skyBot: '#24507A', far: '#173055', mid: '#1C3D66', pineFar: '#10243F', ground: '#D8E8F6',
    moon: '#F2F8FF', moonX: 320, moonX2: -200, pineNear: '#050C18', bankShade: '#93B3D3', wall: '#1E2B45', roof: '#243552',
  },
  mistletoe: {
    tag: 'Last train to first place', accent: '#8EDDB0', glow: 'rgba(142,221,176,.5)',
    skyTop: '#04120D', skyMid: '#0E2C22', skyBot: '#2F5A44', far: '#0F2A21', mid: '#143528', pineFar: '#0A1F18', ground: '#CFDDD5',
    moon: '#EAF5EE', moonX: 86, moonX2: 74, pineNear: '#04100B', bankShade: '#8FAA9C', wall: '#1C3027', roof: '#24392E',
  },
};

/** The TV's in-game sky: a plain winter night that belongs to no team. */
export const NIGHT: Palette = {
  tag: '', accent: '#F0B941', glow: 'rgba(240,185,65,.5)',
  skyTop: '#060C20', skyMid: '#15244A', skyBot: '#34476E', far: '#142140', mid: '#1A2A4D', pineFar: '#0F1932', ground: '#CDD8EA',
  moon: '#F4F1E6', moonX: 0, moonX2: -200, pineNear: '#060B17', bankShade: '#8E9EC0', wall: '#262A44', roof: '#33304A',
};

/** Seeded pseudo-random in [0, 1). */
export const rnd = (i: number, s: number) => {
  const x = Math.sin(i * 12.9898 + s * 78.233) * 43758.5453;
  return x - Math.floor(x);
};
const r = (n: number) => Math.round(n * 10) / 10;

export const rect = (x: number, y: number, w: number, h: number) => `M${r(x)} ${r(y)} h${r(w)} v${r(h)} h${r(-w)}Z `;

/** A three-tier pine with its base at (x, b), `h` tall. */
export function pine(x: number, b: number, h: number, trunk = 2) {
  const w = h * 0.34;
  return `M${r(x)} ${r(b - h)} L${r(x - w * 0.48)} ${r(b - h * 0.56)} L${r(x - w * 0.26)} ${r(b - h * 0.56)} L${r(x - w * 0.76)} ${r(b - h * 0.22)} L${r(x - w * 0.42)} ${r(b - h * 0.22)} L${r(x - w)} ${r(b)} L${r(x + w)} ${r(b)} L${r(x + w * 0.42)} ${r(b - h * 0.22)} L${r(x + w * 0.76)} ${r(b - h * 0.22)} L${r(x + w * 0.26)} ${r(b - h * 0.56)} L${r(x + w * 0.48)} ${r(b - h * 0.56)}Z M${r(x - trunk)} ${r(b)} h${trunk * 2} v${r(h * 0.08)} h${-trunk * 2}Z `;
}

/** Snow caps for `pine(x, b, h)`. */
export function pineSnow(x: number, b: number, h: number) {
  const w = h * 0.34;
  return (
    `M${r(x)} ${r(b - h)} L${r(x - w * 0.2)} ${r(b - h * 0.82)} L${r(x + w * 0.2)} ${r(b - h * 0.82)}Z ` +
    `M${r(x - w * 0.5)} ${r(b - h * 0.55)} L${r(x)} ${r(b - h * 0.66)} L${r(x + w * 0.5)} ${r(b - h * 0.55)} L${r(x)} ${r(b - h * 0.62)}Z ` +
    `M${r(x - w * 0.78)} ${r(b - h * 0.21)} L${r(x)} ${r(b - h * 0.34)} L${r(x + w * 0.78)} ${r(b - h * 0.21)} L${r(x)} ${r(b - h * 0.29)}Z `
  );
}

export const pines = (list: [number, number, number][], trunk = 2) => list.map(([x, b, h]) => pine(x, b, h, trunk)).join('');

/** `n` round dots scattered across [0, width] x [y0, y1]. */
export function dots(n: number, seed: number, width: number, y0: number, y1: number, rad: number) {
  return Array.from({ length: n }, (_, i) => {
    const x = r(rnd(i, seed) * width);
    const y = r(y0 + rnd(i, seed + 1) * (y1 - y0));
    const rr = r(rad * (0.5 + rnd(i, seed + 2)));
    return `M${r(x - rr)} ${y} a${rr} ${rr} 0 1 0 ${r(2 * rr)} 0 a${rr} ${rr} 0 1 0 ${r(-2 * rr)} 0Z `;
  }).join('');
}

/** Houses with snowy roofs and lit windows. Each house: [x, width, height, roofHeight]. */
export function village(houses: [number, number, number, number][], base: number, doorOver: number) {
  let walls = '';
  let roofs = '';
  let snow = '';
  let win = '';
  for (const [x, w, h, rh] of houses) {
    const t = base - h;
    const e = Math.max(5, w / 10);
    walls += rect(x, t, w, h);
    roofs += `M${x - e} ${t} L${x + w / 2} ${t - rh} L${x + w + e} ${t}Z `;
    snow += `M${x - e - 3} ${t + 2} L${x + w / 2} ${t - rh - 3} L${x + w + e + 3} ${t + 2} L${x + w + e - 2} ${t - 1} L${x + w / 2} ${t - rh + 5} L${x - e + 2} ${t - 1}Z `;
    win += rect(x + w * 0.16, t + h * 0.28, w * 0.24, h * 0.23) + rect(x + w * 0.6, t + h * 0.28, w * 0.24, h * 0.23);
    if (h > doorOver) win += rect(x + w * 0.38, t + h * 0.66, w * 0.24, h * 0.34);
  }
  return { walls, roofs, snow, win };
}

/** The big lit tree. */
export function bigTree(x: number, b: number, h: number, lights: number, rad: number, trunk = 2) {
  const l = Array.from({ length: lights }, (_, i) => {
    const t = 0.12 + rnd(i, 31) * 0.84;
    const half = h * 0.34 * t * 0.9;
    const lx = r(x + (rnd(i, 32) * 2 - 1) * half);
    const ly = r(b - h + t * h * 0.95);
    return `M${r(lx - rad)} ${ly} a${rad} ${rad} 0 1 0 ${rad * 2} 0 a${rad} ${rad} 0 1 0 ${-rad * 2} 0Z `;
  }).join('');
  return { body: pine(x, b, h, trunk), snow: pineSnow(x, b, h), lights: l };
}

/** A five-point star centred at (cx, cy). */
export function star(cx: number, cy: number, R: number) {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? R * 0.45 : R;
    pts.push(`${r(cx + Math.cos(a) * rr)},${r(cy + Math.sin(a) * rr)}`);
  }
  return pts.join(' ');
}

/** Falling snowflakes as absolutely positioned dots. `fallTo` is how far they fall (CSS length). */
export function flakes(n: number, maxSize: number, minDur: number, spread: number) {
  return Array.from({ length: n }, (_, i) => {
    const sz = 2 + Math.round(rnd(i, 41) * maxSize);
    return {
      left: `${Math.round(rnd(i, 42) * 100)}%`,
      width: sz,
      height: sz,
      opacity: Number((0.45 + rnd(i, 43) * 0.55).toFixed(2)),
      filter: sz > maxSize ? 'blur(1px)' : undefined,
      animationDuration: `${(minDur + rnd(i, 44) * spread).toFixed(1)}s`,
      animationDelay: `-${(rnd(i, 45) * (minDur + spread)).toFixed(1)}s`,
    };
  });
}
