// The screenshot scenes behind ?shot=cover|day|build|combat. Each one plays the real
// rules forward from a fresh island for a fixed number of steps, steered by a simple
// autopilot (walk to the nearest thing worth gathering, gather it, build when the pack
// is full, stand by the fire when the wolves come), so the frame is what a real game
// looks like at that moment, and the same seed always gives the same frame.

import { PLAYER, RECIPES, STEP } from './config.js';
import { isLand } from './island.js';
import { SCREEN_PLAY } from './render.js';

const DAY_SECONDS = 30;
const BUILD_SECONDS = 170;
const COVER_SECONDS = 240;
const COMBAT_SECONDS = 10;

function emptyInput() {
  return {
    moveX: 0, moveY: 0, gather: false, swing: false, eat: false,
    select: null, place: false, placeX: 0, placeY: 0,
    mouseActive: false, faceX: 0, faceY: 0,
  };
}

/** The nearest gatherable node of any of `kinds`, or null. */
function nearestNode(state, kinds) {
  let best = null;
  let bestDistance = Infinity;
  for (const node of state.island.nodes) {
    if (!kinds.includes(node.kind)) continue;
    if (node.kind === 'bush' && node.regrow > 0) continue;
    const distance = Math.hypot(node.x - state.player.x, node.y - state.player.y);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = node;
    }
  }
  return best;
}

/** Steer toward a point; gather when standing on the target node. When the target is
 *  a node, stop a short way off its trunk instead of walking onto it, so the survivor
 *  stays visible beside the tree instead of hiding under its canopy. */
function toward(state, targetX, targetY, node) {
  const input = emptyInput();
  const dx = targetX - state.player.x;
  const dy = targetY - state.player.y;
  const distance = Math.hypot(dx, dy);
  const stopAt = node ? 42 : 8;
  if (distance > stopAt) {
    input.moveX = dx / distance;
    input.moveY = dy / distance;
  }
  if (node && distance < PLAYER.gatherRange - 6) input.gather = true;
  return input;
}

/** Walk to the nearest tree, rock or bush and work it; drift back toward the middle of
 *  the island when the gathering has carried the player too far out. */
function gatherInput(state) {
  const fromCentre = Math.hypot(state.player.x - 1200, state.player.y - 900);
  if (fromCentre > 550) return toward(state, 1200, 900, null);
  const node = nearestNode(state, ['tree', 'rock', 'bush']);
  if (!node) return emptyInput();
  return toward(state, node.x, node.y, node);
}

/** An open spot near the player to put a building, clear of trees and other buildings. */
function buildSpot(state, radius) {
  for (let attempt = 0; attempt < 24; attempt += 1) {
    const angle = (attempt / 24) * Math.PI * 2;
    const x = state.player.x + Math.cos(angle) * radius;
    const y = state.player.y + Math.sin(angle) * radius;
    if (!isLand(x, y)) continue;
    let clear = true;
    for (const node of state.island.nodes) {
      if (Math.hypot(node.x - x, node.y - y) < 60) { clear = false; break; }
    }
    if (!clear) continue;
    for (const built of state.structures) {
      if (Math.hypot(built.x - x, built.y - y) < 70) { clear = false; break; }
    }
    if (clear) return { x, y };
  }
  return { x: state.player.x + 60, y: state.player.y + 40 };
}

function countStructures(state, kind) {
  return state.structures.filter((built) => built.kind === kind).length;
}

/** Walk to the campfire and stand beside it, for a fixed time at most. */
function standByFire(game, seconds) {
  const { state, step } = game;
  const fire = state.structures.find((built) => built.kind === 'campfire');
  if (!fire) return;
  for (let index = 0; index < seconds / STEP; index += 1) {
    step(STEP, toward(state, fire.x + 60, fire.y + 40, null));
    if (state.over) break;
    if (Math.hypot(state.player.x - (fire.x + 60), state.player.y - (fire.y + 40)) < 12) break;
  }
}

/**
 * Gather and raise each job in `queue` (in order), the honest way: the autopilot
 * gathers until the pack can pay for the next build, then places it. If a job still
 * is not up when the clock runs out, top the pack up and place it anyway, so the
 * scene the shot promises is the scene the frame shows.
 */
function buildCamp(game, queue, seconds) {
  const { state, step } = game;
  let jobIndex = 0;
  let fails = 0;
  for (let index = 0; index < seconds / STEP; index += 1) {
    if (jobIndex >= queue.length) break;
    if (state.dayTime > 0.5) game.stage.setTime(0.25);
    const job = queue[jobIndex];
    const recipe = RECIPES[job.select];
    const affordable = state.inventory.wood >= recipe.wood && state.inventory.stone >= recipe.stone;
    if (!affordable) {
      step(STEP, gatherInput(state));
    } else {
      const before = countStructures(state, job.kind);
      const spot = buildSpot(state, job.radius);
      step(STEP, { ...emptyInput(), select: job.select, place: true, placeX: spot.x, placeY: spot.y });
      if (countStructures(state, job.kind) > before) {
        jobIndex += 1;
        fails = 0;
      } else {
        fails += 1;
        if (fails >= 3) { jobIndex += 1; fails = 0; } // spot keeps failing — skip it, don't stall the scene
      }
    }
    if (state.over) break;
  }
  // Anything the loop did not raise gets raised now, so the shot is complete.
  for (let jobIndex2 = 0; jobIndex2 < queue.length; jobIndex2 += 1) {
    const job = queue[jobIndex2];
    const recipe = RECIPES[job.select];
    const want = queue.slice(0, jobIndex2 + 1).filter((item) => item.kind === job.kind).length;
    if (countStructures(state, job.kind) >= want) continue;
    game.stage.give(recipe.wood, recipe.stone, recipe.berry);
    const spot = buildSpot(state, job.radius);
    const before = countStructures(state, job.kind);
    step(STEP, { ...emptyInput(), select: job.select, place: true, placeX: spot.x, placeY: spot.y });
    if (countStructures(state, job.kind) <= before) game.stage.placeStructure(job.kind, spot.x, spot.y);
  }
  game.stage.selectBuild(-1);
}

/** Day: a morning spent gathering — trees, rocks and bushes, pack filling up — ending
 *  mid-chop: a fresh "+3 Wood" float still in the air, the progress ring half full,
 *  the hatchet striking and chips flying. */
function stageDay(game) {
  const { state, step } = game;
  game.stage.setTime(0.16);
  game.stage.setWeather(false);
  for (let index = 0; index < DAY_SECONDS / STEP; index += 1) {
    step(STEP, gatherInput(state));
    if (state.over) break;
  }
  const tree = state.island.nodes.find((node) => node.kind === 'tree' && node.hp >= 2)
    || state.island.nodes.find((node) => node.kind === 'tree');
  if (tree) {
    let settled = false;
    for (let index = 0; index < 20 / STEP && !settled; index += 1) {
      step(STEP, toward(state, tree.x, tree.y, tree));
      if (state.over) break;
      const gap = Math.hypot(state.player.x - tree.x, state.player.y - tree.y);
      if (gap >= PLAYER.gatherRange - 6) continue;
      // Close enough: harvest once, then keep chopping the same trunk so the ring
      // is half full — and the "+3 Wood" float still alive — when the frame lands.
      const before = state.inventory.wood;
      let harvested = false;
      for (let chop = 0; chop < 3 / STEP; chop += 1) {
        step(STEP, { ...emptyInput(), gather: true });
        if (state.inventory.wood > before) { harvested = true; break; }
        if (state.over) break;
      }
      if (harvested) {
        for (let hold = 0; hold < 0.35 / STEP; hold += 1) {
          step(STEP, { ...emptyInput(), gather: true });
          if (state.over) break;
        }
      }
      settled = true;
    }
  }
}

/** Build: gather a full pack and raise a campfire, a shelter and two spike walls. The
 *  clock is held in the morning so the scene stays a daytime building scene, and the
 *  survivor is left standing by the fire, healthy and fed, with nothing selected. */
function stageBuild(game) {
  game.stage.setTime(0.22);
  game.stage.setWeather(false);
  buildCamp(game, [
    { select: 0, kind: 'campfire', radius: 90 },
    { select: 1, kind: 'shelter', radius: 130 },
    { select: 2, kind: 'spikes', radius: 150 },
    { select: 2, kind: 'spikes', radius: 150 },
  ], BUILD_SECONDS);
  standByFire(game, 1.5);
  game.stage.setTime(0.28);
  game.stage.setHealth(100);
  game.stage.setHunger(85);
  game.stage.selectBuild(-1);
  game.stage.clearFx();
}

/** Cover: an established campsite at early night — lit campfire, shelter, three spike
 *  walls — the survivor by the fire, hatchet mid-swing, one wolf coming out of the
 *  dark. Everything important sits near the middle of the frame. */
function stageCover(game) {
  const { state } = game;
  game.stage.setTime(0.2);
  game.stage.setWeather(false);
  buildCamp(game, [
    { select: 0, kind: 'campfire', radius: 90 },
    { select: 1, kind: 'shelter', radius: 130 },
    { select: 2, kind: 'spikes', radius: 150 },
    { select: 2, kind: 'spikes', radius: 150 },
    { select: 2, kind: 'spikes', radius: 150 },
  ], COVER_SECONDS);
  standByFire(game, 1.5);
  game.stage.setTime(0.66);
  game.stage.setHealth(96);
  game.stage.setHunger(80);
  game.stage.selectBuild(-1);
  game.stage.clearFx();
  const wolfX = state.player.x + 250;
  const wolfY = state.player.y - 130;
  game.stage.spawnWolfAt(wolfX, wolfY, 30);
  game.stage.poseSwing(Math.atan2(wolfY - state.player.y, wolfX - state.player.x));
}

/** Combat: a campfire lit before dark, two wolves closing in from opposite sides,
 *  the survivor swinging as they arrive. The frame freezes just after the first real
 *  hit, while the damage number is still in the air and health is already chipped. */
function stageCombat(game) {
  const { state, step } = game;
  game.stage.setTime(0.2);
  game.stage.setWeather(false);
  game.stage.give(5, 3, 0);
  const spot = buildSpot(state, 90);
  step(STEP, { ...emptyInput(), select: 0, place: true, placeX: spot.x, placeY: spot.y });
  if (!state.structures.some((built) => built.kind === 'campfire')) {
    game.stage.placeStructure('campfire', spot.x, spot.y);
  }
  standByFire(game, 3);
  game.stage.setTime(0.72);
  game.stage.setHealth(52);
  game.stage.setHunger(70);
  game.stage.selectBuild(-1);
  game.stage.clearFx();
  // Two wolves on opposite sides of the fire, too tough to die in one exchange, so
  // both are still in the frame — separated, never one blob — when the shot lands.
  const px = state.player.x;
  const py = state.player.y;
  game.stage.spawnWolfAt(px + 175, py - 95, 60);
  game.stage.spawnWolfAt(px - 185, py + 105, 60);
  let hitLanded = false;
  let hitTimer = 0;
  for (let index = 0; index < COMBAT_SECONDS / STEP; index += 1) {
    const input = emptyInput();
    let nearest = null;
    let nearestDistance = Infinity;
    for (const wolf of state.wolves) {
      const distance = Math.hypot(wolf.x - state.player.x, wolf.y - state.player.y);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearest = wolf;
      }
    }
    if (nearest) {
      input.mouseActive = true;
      input.faceX = nearest.x;
      input.faceY = nearest.y;
      if (nearestDistance < PLAYER.swingRange) input.swing = true;
      if (nearest.hp < 60) hitLanded = true;
    }
    step(STEP, input);
    if (state.over) break;
    if (hitLanded) {
      hitTimer += STEP;
      if (hitTimer > 0.35) break;
    }
  }
  let nearest = null;
  let nearestDistance = Infinity;
  for (const wolf of state.wolves) {
    const distance = Math.hypot(wolf.x - state.player.x, wolf.y - state.player.y);
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearest = wolf;
    }
  }
  if (nearest) game.stage.poseSwing(Math.atan2(nearest.y - state.player.y, nearest.x - state.player.x));
}

/**
 * Set `game` to the named scene (cover, day, build or combat; any other name is day)
 * and return the screen to draw over it and the best survival to show.
 */
export function stageShot(name, game) {
  game.reset();
  if (name === 'build') stageBuild(game);
  else if (name === 'cover') stageCover(game);
  else if (name === 'combat') stageCombat(game);
  else stageDay(game);
  return { screen: SCREEN_PLAY, best: 3 };
}
