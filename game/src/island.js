// The island itself: an elliptical patch of land in open water, with a sand beach ring,
// grass inside, and the things a survivor gathers — pine trees for wood, boulders for stone,
// berry bushes for food — plus grass tufts, flowers and fireflies for decoration. Everything
// is placed from the seeded random, so one seed always builds the same island.

import { WORLD } from './config.js';

export const NODE_TREE = 'tree';
export const NODE_ROCK = 'rock';
export const NODE_BUSH = 'bush';

const CENTRE = { x: WORLD.width / 2, y: WORLD.height / 2 };
const RADII = { x: 1060, y: 790 };
/** Normalised island radius where the beach starts; inside it is grass, outside it is water. */
const BEACH_START = 0.86;

function ellipseRadius(x, y) {
  const dx = (x - CENTRE.x) / RADII.x;
  const dy = (y - CENTRE.y) / RADII.y;
  return Math.sqrt(dx * dx + dy * dy);
}

export function isLand(x, y) {
  return ellipseRadius(x, y) < 1;
}

export function isBeach(x, y) {
  const r = ellipseRadius(x, y);
  return r >= BEACH_START && r < 1;
}

/** A random point on the island, kept away from the landing clearing at the centre. */
function islandPoint(random, minFromCentre) {
  for (let tries = 0; tries < 40; tries += 1) {
    const angle = random() * Math.PI * 2;
    const radius = 0.18 + random() * 0.72;
    const x = CENTRE.x + Math.cos(angle) * RADII.x * radius;
    const y = CENTRE.y + Math.sin(angle) * RADII.y * radius;
    const fromCentre = Math.hypot(x - CENTRE.x, y - CENTRE.y);
    if (fromCentre >= minFromCentre) return { x, y };
  }
  return { x: CENTRE.x + 260, y: CENTRE.y - 180 };
}

function scatter(random, count, minFromCentre) {
  const points = [];
  for (let index = 0; index < count; index += 1) points.push(islandPoint(random, minFromCentre));
  return points;
}

/**
 * Build the island for a seed. Nodes are the gatherable things (trees, rocks, bushes);
 * tufts and flowers are decoration; fireflies drift at night.
 */
export function createIsland(random) {
  const nodes = [];
  for (const point of scatter(random, 46, 130)) {
    nodes.push({ kind: NODE_TREE, x: point.x, y: point.y, hp: 3, maxHp: 3, radius: 16, size: 0.8 + random() * 0.5, sway: random() * Math.PI * 2 });
  }
  for (const point of scatter(random, 26, 130)) {
    nodes.push({ kind: NODE_ROCK, x: point.x, y: point.y, hp: 3, maxHp: 3, radius: 18, size: 0.8 + random() * 0.5, sway: 0 });
  }
  for (const point of scatter(random, 20, 130)) {
    nodes.push({ kind: NODE_BUSH, x: point.x, y: point.y, hp: 2, maxHp: 2, radius: 15, size: 0.8 + random() * 0.4, sway: random() * Math.PI * 2, regrow: 0 });
  }

  const tufts = [];
  for (const point of scatter(random, 150, 60)) {
    tufts.push({ x: point.x, y: point.y, size: 0.7 + random() * 0.7, shade: random() });
  }
  const flowers = [];
  for (const point of scatter(random, 40, 90)) {
    flowers.push({ x: point.x, y: point.y, color: ['#e86a8a', '#f2d13c', '#ffffff', '#c77dff'][Math.floor(random() * 4)] });
  }
  const fireflies = [];
  for (let index = 0; index < 36; index += 1) {
    const point = islandPoint(random, 0);
    fireflies.push({ x: point.x, y: point.y, phase: random() * Math.PI * 2, speed: 0.3 + random() * 0.7 });
  }
  const clouds = [];
  for (let index = 0; index < 7; index += 1) {
    clouds.push({ x: random() * WORLD.width, y: random() * WORLD.height, speed: 6 + random() * 10, size: 90 + random() * 130 });
  }

  return { nodes, tufts, flowers, fireflies, clouds, centre: CENTRE };
}
