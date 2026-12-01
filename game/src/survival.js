// The game's rules and state, with no drawing and no browser in it: the survivor, hunger and
// health, gathering, crafting, the day/night cycle, weather, and the wolves that hunt at night.
// step() advances one fixed step from an input and returns the sound/toast events it caused,
// so the caller can react without the world knowing about screens or speakers.

import {
  DAY_LENGTH, HUNGER, PLAYER, RECIPES, REGEN,
  SCORE, SPIKES, WOLF, WORLD,
} from './config.js';
import { createIsland, isLand, NODE_BUSH, NODE_ROCK, NODE_TREE } from './island.js';

export const EVENT_CHOP = 'chop';
export const EVENT_PICKUP = 'pickup';
export const EVENT_BUILD = 'build';
export const EVENT_EAT = 'eat';
export const EVENT_HURT = 'hurt';
export const EVENT_HOWL = 'howl';
export const EVENT_SWING = 'swing';
export const EVENT_WOLF_DOWN = 'wolfDown';
export const EVENT_SPIKE = 'spike';
export const EVENT_DAY = 'day';
export const EVENT_RAIN = 'rain';

const TAU = Math.PI * 2;

function angleTo(ax, ay, bx, by) {
  return Math.atan2(by - ay, bx - ax);
}

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  return d;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function phaseOf(dayTime) {
  if (dayTime < 0.05 || dayTime >= 0.95) return 'dawn';
  if (dayTime < 0.55) return 'day';
  if (dayTime < 0.65) return 'dusk';
  return 'night';
}

/** 0 in full daylight, 1 in the deep of night. */
export function darknessOf(dayTime) {
  const phase = phaseOf(dayTime);
  if (phase === 'day') return 0;
  if (phase === 'dusk') return (dayTime - 0.55) / 0.1 * 0.5;
  if (phase === 'night') return 0.62;
  return dayTime >= 0.95 ? 0.62 * (1 - (dayTime - 0.95) / 0.05) : 0.62 * (1 - dayTime / 0.05);
}

export function createGame(random) {
  let island = createIsland(random);

  const player = {
    x: WORLD.width / 2, y: WORLD.height / 2 + 40, face: -Math.PI / 2,
    health: PLAYER.maxHealth, hunger: PLAYER.maxHunger,
    swingCooldown: 0, swingAnim: 0, invulnerable: 0,
    gatherProgress: 0, gatherTarget: null, moving: false,
    chopAnim: 0, chopTimer: 0, wolfNear: false,
  };
  const state = {
    island,
    player,
    inventory: { wood: 0, stone: 0, berry: 0 },
    structures: [],
    wolves: [],
    particles: [],
    floats: [],
    toasts: [],
    dayTime: 0.08,
    day: 1,
    elapsed: 0,
    score: 0,
    builtScore: 0,
    phase: 'day',
    stats: { gathered: 0, built: 0, wolvesDown: 0, eaten: 0 },
    buildSelected: -1,
    weather: { raining: false, rainTimer: 0, nextRainIn: 45 + random() * 40 },
    spawnTimer: 8,
    over: false,
    overReason: '',
  };

  function reset() {
    island = createIsland(random);
    state.island = island;
    player.x = WORLD.width / 2;
    player.y = WORLD.height / 2 + 40;
    player.face = -Math.PI / 2;
    player.health = PLAYER.maxHealth;
    player.hunger = PLAYER.maxHunger;
    player.swingCooldown = 0;
    player.swingAnim = 0;
    player.invulnerable = 0;
    player.gatherProgress = 0;
    player.gatherTarget = null;
    player.moving = false;
    player.chopAnim = 0;
    player.chopTimer = 0;
    player.wolfNear = false;
    state.inventory = { wood: 0, stone: 0, berry: 0 };
    state.structures = [];
    state.wolves = [];
    state.particles = [];
    state.floats = [];
    state.toasts = [];
    state.dayTime = 0.08;
    state.day = 1;
    state.elapsed = 0;
    state.score = 0;
    state.builtScore = 0;
    state.phase = 'day';
    state.stats = { gathered: 0, built: 0, wolvesDown: 0, eaten: 0 };
    state.buildSelected = -1;
    state.weather = { raining: false, rainTimer: 0, nextRainIn: 45 + random() * 40 };
    state.spawnTimer = 8;
    state.over = false;
    state.overReason = '';
  }

  function toast(text) {
    state.toasts.push({ text, life: 4 });
    if (state.toasts.length > 3) state.toasts.shift();
  }

  function floatText(x, y, text, color, size) {
    state.floats.push({ x, y, text, color, size: size || 16, life: 1.2 });
  }

  function burst(x, y, color, count, speed) {
    for (let index = 0; index < count; index += 1) {
      const angle = random() * TAU;
      const velocity = speed * (0.4 + random() * 0.8);
      state.particles.push({
        x, y, vx: Math.cos(angle) * velocity, vy: Math.sin(angle) * velocity - 30,
        life: 0.5 + random() * 0.4, maxLife: 0.9, color, size: 2 + random() * 3,
      });
    }
  }

  function nearestNode(range) {
    let best = null;
    let bestDistance = range;
    for (const node of state.island.nodes) {
      if (node.kind === NODE_BUSH && node.regrow > 0) continue;
      const distance = Math.hypot(node.x - player.x, node.y - player.y);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = node;
      }
    }
    return best;
  }

  function harvest(node, events) {
    let gained = 0;
    let label = '';
    let color = '#ffffff';
    if (node.kind === NODE_TREE) { gained = 3; state.inventory.wood += 3; label = '+3 Wood'; color = '#c98f4e'; events.push(EVENT_CHOP); }
    else if (node.kind === NODE_ROCK) { gained = 2; state.inventory.stone += 2; label = '+2 Stone'; color = '#c9ced6'; events.push(EVENT_CHOP); }
    else { gained = 3; state.inventory.berry += 3; label = '+3 Berries'; color = '#ff6b7a'; events.push(EVENT_PICKUP); }
    state.stats.gathered += gained;
    floatText(node.x, node.y - 24, label, color);
    burst(node.x, node.y, color, 8, 90);
    node.hp -= 1;
    if (node.hp <= 0) {
      if (node.kind === NODE_BUSH) {
        node.regrow = 25;
        node.hp = node.maxHp;
        floatText(node.x, node.y - 44, 'Bush picked clean — it regrows', '#b9c2b0');
      } else {
        const at = state.island.nodes.indexOf(node);
        if (at !== -1) state.island.nodes.splice(at, 1);
        burst(node.x, node.y, '#8a6b48', 14, 120);
      }
    }
  }

  function tryBuild(recipe, x, y, events) {
    const inv = state.inventory;
    if (inv.wood < recipe.wood || inv.stone < recipe.stone || inv.berry < recipe.berry) {
      toast(`Need ${recipe.wood} wood${recipe.stone ? ` + ${recipe.stone} stone` : ''} for a ${recipe.name}`);
      return false;
    }
    if (Math.hypot(x - player.x, y - player.y) > 240) {
      toast('Too far — build closer to yourself');
      return false;
    }
    if (!isLand(x, y)) {
      toast('Too close to the water');
      return false;
    }
    for (const node of state.island.nodes) {
      if (Math.hypot(node.x - x, node.y - y) < 56) { toast('Something is in the way'); return false; }
    }
    for (const built of state.structures) {
      if (Math.hypot(built.x - x, built.y - y) < 64) { toast('Too close to another building'); return false; }
    }
    inv.wood -= recipe.wood;
    inv.stone -= recipe.stone;
    inv.berry -= recipe.berry;
    state.structures.push({ kind: recipe.kind, x, y, flame: random() * TAU });
    state.stats.built += 1;
    state.builtScore += recipe.score;
    burst(x, y, '#f2c94c', 12, 100);
    floatText(x, y - 30, `${recipe.name} built!`, '#f2c94c');
    toast(`${recipe.name} built — ${recipe.kind === 'campfire' ? 'its light keeps wolves slow and heals you' : recipe.kind === 'shelter' ? 'rest here to recover' : 'wolves hurt themselves on it'}`);
    events.push(EVENT_BUILD);
    return true;
  }

  function spawnWolf(distance) {
    const angle = random() * TAU;
    const radius = 0.9 + random() * 0.07;
    const x = WORLD.width / 2 + Math.cos(angle) * 1060 * radius;
    const y = WORLD.height / 2 + Math.sin(angle) * 790 * radius;
    const wolf = {
      x: distance === undefined ? x : player.x + Math.cos(angle) * distance,
      y: distance === undefined ? y : player.y + Math.sin(angle) * distance,
      hp: WOLF.health, attackCooldown: 0, spikeCooldown: 0, howl: 0, hitFlash: 0,
    };
    if (!isLand(wolf.x, wolf.y)) {
      wolf.x = player.x + 320;
      wolf.y = player.y - 200;
    }
    state.wolves.push(wolf);
    return wolf;
  }

  function stepWolves(dt, events) {
    for (let index = state.wolves.length - 1; index >= 0; index -= 1) {
      const wolf = state.wolves[index];
      wolf.attackCooldown = Math.max(0, wolf.attackCooldown - dt);
      wolf.spikeCooldown = Math.max(0, wolf.spikeCooldown - dt);
      wolf.hitFlash = Math.max(0, (wolf.hitFlash || 0) - dt);
      const distance = Math.hypot(player.x - wolf.x, player.y - wolf.y);
      let speed = WOLF.speed;
      for (const built of state.structures) {
        if (built.kind === 'campfire' && Math.hypot(player.x - built.x, player.y - built.y) < 280) {
          speed *= WOLF.lightSlow;
          break;
        }
      }
      if (distance > WOLF.attackRange) {
        const angle = angleTo(wolf.x, wolf.y, player.x, player.y);
        wolf.x += Math.cos(angle) * speed * dt;
        wolf.y += Math.sin(angle) * speed * dt;
        wolf.face = angle;
      }
      // Spike walls bite wolves that blunder into them.
      for (const built of state.structures) {
        if (built.kind !== 'spikes') continue;
        if (Math.hypot(wolf.x - built.x, wolf.y - built.y) < 34 && wolf.spikeCooldown <= 0) {
          wolf.hp -= SPIKES.damage;
          wolf.spikeCooldown = SPIKES.hitCooldown;
          const away = angleTo(built.x, built.y, wolf.x, wolf.y);
          wolf.x += Math.cos(away) * 40;
          wolf.y += Math.sin(away) * 40;
          floatText(wolf.x, wolf.y - 22, `-${SPIKES.damage}`, '#ff8c2e');
          events.push(EVENT_SPIKE);
        }
      }
      // Wolves keep a clear distance from each other, so two never read as one blob.
      for (let other = 0; other < state.wolves.length; other += 1) {
        if (other === index) continue;
        const mate = state.wolves[other];
        const gap = Math.hypot(mate.x - wolf.x, mate.y - wolf.y);
        if (gap < 72) {
          // Two wolves dropped on the same spot still split apart: a zero gap has
          // no direction of its own, so each one takes its own fixed heading.
          const away = gap > 0 ? angleTo(mate.x, mate.y, wolf.x, wolf.y) : index * 1.7;
          wolf.x += Math.cos(away) * 90 * dt;
          wolf.y += Math.sin(away) * 90 * dt;
        }
      }
      const after = Math.hypot(player.x - wolf.x, player.y - wolf.y);
      if (after < WOLF.attackRange && wolf.attackCooldown <= 0 && player.invulnerable <= 0) {
        player.health -= WOLF.damage;
        player.invulnerable = PLAYER.invulnerable;
        wolf.attackCooldown = WOLF.attackCooldown;
        const away = angleTo(wolf.x, wolf.y, player.x, player.y);
        player.x += Math.cos(away) * 26;
        player.y += Math.sin(away) * 26;
        burst(player.x, player.y, '#e2483a', 10, 110);
        floatText(player.x, player.y - 28, `-${WOLF.damage}`, '#ff6b7a');
        events.push(EVENT_HURT);
        if (player.health <= 0) {
          player.health = 0;
          state.over = true;
          state.overReason = 'Torn down by wolves in the dark';
          events.push(EVENT_HOWL);
          return;
        }
      }
      if (wolf.hp <= 0) {
        state.wolves.splice(index, 1);
        state.stats.wolvesDown += 1;
        burst(wolf.x, wolf.y, '#8d9299', 14, 130);
        floatText(wolf.x, wolf.y - 26, `+${SCORE.perWolf} Wolf driven off`, '#f2c94c');
        events.push(EVENT_WOLF_DOWN);
      }
    }
  }

  /** Particles, floating words and toasts age out. */
  function ageFx(dt) {
    for (let index = state.particles.length - 1; index >= 0; index -= 1) {
      const particle = state.particles[index];
      particle.life -= dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vy += 140 * dt;
      if (particle.life <= 0) state.particles.splice(index, 1);
    }
    for (let index = state.floats.length - 1; index >= 0; index -= 1) {
      const word = state.floats[index];
      word.life -= dt;
      word.y -= 26 * dt;
      if (word.life <= 0) state.floats.splice(index, 1);
    }
    for (let index = state.toasts.length - 1; index >= 0; index -= 1) {
      const note = state.toasts[index];
      note.life -= dt;
      if (note.life <= 0) state.toasts.splice(index, 1);
    }
  }

  /**
   * One fixed step. `input` carries movement (-1..1 on each axis), whether gather / swing /
   * eat are held, which build recipe is selected, and a placement click in world coordinates.
   * Returns the events the step caused (sounds and toasts), as plain strings.
   * With `harmless` set (the title screen's backdrop) time passes but nothing hunts,
   * nothing starves and nothing scores.
   */
  function step(dt, input, harmless) {
    const events = [];
    if (state.over) return events;
    state.elapsed += dt;

    // --- the clock: day turns, dusk falls, night hunts, dawn breaks ---
    const previousDayTime = state.dayTime;
    state.dayTime = (state.dayTime + dt / DAY_LENGTH) % 1;
    if (state.dayTime < previousDayTime) {
      state.day += 1;
      toast(`Day ${state.day} — you survived the night (+${SCORE.perDaySurvived})`);
      events.push(EVENT_DAY);
    }
    const phase = phaseOf(state.dayTime);
    if (phase !== state.phase) {
      state.phase = phase;
      if (phase === 'night') {
        toast('Night falls — wolves hunt in the dark. Stay near firelight!');
        events.push(EVENT_HOWL);
        state.spawnTimer = 2;
      } else if (phase === 'dusk') {
        toast('Dusk — gather what you need before dark');
      }
    }

    // --- weather: rain comes and goes, and hunger drains faster in it ---
    const weather = state.weather;
    if (weather.raining) {
      weather.rainTimer -= dt;
      if (weather.rainTimer <= 0) weather.raining = false;
    } else {
      weather.nextRainIn -= dt;
      if (weather.nextRainIn <= 0) {
        weather.raining = true;
        weather.rainTimer = 15 + random() * 15;
        weather.nextRainIn = 45 + random() * 60;
        toast('Rain rolls in — hunger drains faster');
        events.push(EVENT_RAIN);
      }
    }

    if (harmless) {
      ageFx(dt);
      return events;
    }

    // --- movement, blocked by trunks, boulders and buildings, kept off the water ---
    const moveLength = Math.hypot(input.moveX, input.moveY);
    player.moving = moveLength > 0.1;
    if (player.moving) {
      const nx = input.moveX / (moveLength || 1);
      const ny = input.moveY / (moveLength || 1);
      let nextX = player.x + nx * PLAYER.speed * dt;
      let nextY = player.y + ny * PLAYER.speed * dt;
      if (!isLand(nextX, nextY)) {
        const r = Math.hypot((nextX - WORLD.width / 2) / 1060, (nextY - WORLD.height / 2) / 790);
        if (r >= 0.99) { nextX = player.x; nextY = player.y; }
      }
      for (const node of state.island.nodes) {
        if (node.kind === NODE_BUSH) continue;
        const gap = Math.hypot(nextX - node.x, nextY - node.y);
        const minGap = node.radius + PLAYER.radius - 4;
        if (gap < minGap && gap > 0) {
          const push = angleTo(node.x, node.y, nextX, nextY);
          nextX = node.x + Math.cos(push) * minGap;
          nextY = node.y + Math.sin(push) * minGap;
        }
      }
      for (const built of state.structures) {
        if (built.kind === 'spikes') continue;
        const gap = Math.hypot(nextX - built.x, nextY - built.y);
        if (gap < 34 && gap > 0) {
          const push = angleTo(built.x, built.y, nextX, nextY);
          nextX = built.x + Math.cos(push) * 34;
          nextY = built.y + Math.sin(push) * 34;
        }
      }
      player.x = nextX;
      player.y = nextY;
      if (!input.mouseActive) player.face = Math.atan2(ny, nx);
    }
    if (input.mouseActive) player.face = angleTo(player.x, player.y, input.faceX, input.faceY);
    player.swingCooldown = Math.max(0, player.swingCooldown - dt);
    player.swingAnim = Math.max(0, player.swingAnim - dt);
    player.invulnerable = Math.max(0, player.invulnerable - dt);

    // --- gathering: hold E (or click) beside a tree, rock or bush ---
    // A wolf close by means combat, not chores: the prompt is hidden while one is
    // near (see drawGatherRing), but the flag is worked out here, every step.
    let nearestWolfDistance = Infinity;
    for (const wolf of state.wolves) {
      nearestWolfDistance = Math.min(nearestWolfDistance, Math.hypot(wolf.x - player.x, wolf.y - player.y));
    }
    player.wolfNear = nearestWolfDistance < 240;
    const target = nearestNode(PLAYER.gatherRange);
    player.gatherTarget = target;
    if (input.gather && target !== null) {
      // Face the work, and keep the hatchet striking: every chop throws chips.
      player.face = angleTo(player.x, player.y, target.x, target.y);
      player.chopTimer += dt;
      if (player.chopTimer >= 0.28) {
        player.chopTimer -= 0.28;
        burst(target.x, target.y - 8, target.kind === NODE_TREE ? '#c98f4e' : target.kind === NODE_ROCK ? '#c9ced6' : '#ff6b7a', 3, 70);
      }
      player.chopAnim = player.chopTimer / 0.28;
      player.gatherProgress += dt / PLAYER.gatherSeconds;
      if (player.gatherProgress >= 1) {
        player.gatherProgress = 0;
        harvest(target, events);
      }
    } else {
      player.gatherProgress = Math.max(0, player.gatherProgress - dt * 2);
      player.chopAnim = 0;
      player.chopTimer = 0;
    }

    // --- swinging the hatchet at wolves ---
    if (input.swing && player.swingCooldown <= 0) {
      player.swingCooldown = PLAYER.swingCooldown;
      player.swingAnim = 0.25;
      events.push(EVENT_SWING);
      for (let index = state.wolves.length - 1; index >= 0; index -= 1) {
        const wolf = state.wolves[index];
        const distance = Math.hypot(wolf.x - player.x, wolf.y - player.y);
        const toWolf = angleTo(player.x, player.y, wolf.x, wolf.y);
        if (distance < PLAYER.swingRange && Math.abs(angleDiff(toWolf, player.face)) < PLAYER.swingArc / 2) {
          wolf.hp -= PLAYER.swingDamage;
          wolf.hitFlash = 0.25;
          wolf.x += Math.cos(toWolf) * 46;
          wolf.y += Math.sin(toWolf) * 46;
          floatText(wolf.x, wolf.y - 24, `-${PLAYER.swingDamage}`, '#ffd23f', 26);
          burst(wolf.x, wolf.y, '#ffd23f', 6, 90);
          if (wolf.hp <= 0) {
            state.wolves.splice(index, 1);
            state.stats.wolvesDown += 1;
            burst(wolf.x, wolf.y, '#8d9299', 14, 130);
            floatText(wolf.x, wolf.y - 26, `+${SCORE.perWolf} Wolf driven off`, '#f2c94c');
            events.push(EVENT_WOLF_DOWN);
          }
        }
      }
    }

    // --- eating: Q spends a berry for hunger and a little health ---
    if (input.eat) {
      if (state.inventory.berry > 0 && player.hunger < PLAYER.maxHunger) {
        state.inventory.berry -= 1;
        player.hunger = Math.min(PLAYER.maxHunger, player.hunger + HUNGER.berryRestore);
        player.health = Math.min(PLAYER.maxHealth, player.health + HUNGER.berryHeal);
        state.stats.eaten += 1;
        floatText(player.x, player.y - 30, `+${HUNGER.berryRestore} hunger`, '#ff6b7a');
        burst(player.x, player.y - 6, '#d93a4e', 6, 60);
        events.push(EVENT_EAT);
      } else if (state.inventory.berry <= 0) {
        toast('No berries — pick them from bushes');
      }
    }

    // --- building: pick a recipe (1/2/3), click near yourself to place it ---
    if (typeof input.select === 'number') state.buildSelected = input.select;
    if (input.place && state.buildSelected >= 0) {
      const recipe = RECIPES[state.buildSelected];
      if (recipe) tryBuild(recipe, input.placeX, input.placeY, events);
    }

    // --- hunger drains; starving hurts; firelight and shelter heal ---
    const drain = (PLAYER.maxHunger / HUNGER.drainSeconds) * (weather.raining ? HUNGER.rainMultiplier : 1);
    player.hunger = Math.max(0, player.hunger - drain * dt);
    if (player.hunger <= 0) {
      player.health -= HUNGER.starveDamage * dt;
      if (player.health <= 0) {
        player.health = 0;
        state.over = true;
        state.overReason = 'Starved on the island';
        return events;
      }
    } else {
      let regen = 0;
      for (const built of state.structures) {
        const distance = Math.hypot(built.x - player.x, built.y - player.y);
        if (built.kind === 'campfire' && distance < 280) regen = Math.max(regen, REGEN.campfire);
        if (built.kind === 'shelter' && distance < 200) regen = Math.max(regen, REGEN.shelter);
      }
      if (regen === 0 && player.hunger > 70) regen = REGEN.wellFed;
      if (regen > 0) player.health = Math.min(PLAYER.maxHealth, player.health + regen * dt);
    }

    // --- wolves: they come at night, and keep coming while it lasts ---
    if (phase === 'night') {
      state.spawnTimer -= dt;
      const cap = Math.min(2 + state.day, 5);
      if (state.spawnTimer <= 0 && state.wolves.length < cap) {
        spawnWolf();
        state.spawnTimer = 6 + random() * 3;
        events.push(EVENT_HOWL);
      }
    }
    stepWolves(dt, events);

    // --- berry bushes regrow after being picked clean ---
    for (const node of state.island.nodes) {
      if (node.kind === NODE_BUSH && node.regrow > 0) {
        node.regrow -= dt;
        if (node.regrow <= 0) floatText(node.x, node.y - 24, 'Berries grew back', '#ff6b7a');
      }
    }

    // --- particles, floating words and toasts age out ---
    ageFx(dt);

    state.score = Math.floor(state.elapsed) * SCORE.perSecond
      + state.stats.gathered * SCORE.perGathered
      + state.builtScore
      + state.stats.wolvesDown * SCORE.perWolf
      + (state.day - 1) * SCORE.perDaySurvived;
    return events;
  }

  reset();

  // Staging helpers for the screenshot scenes: they set the clock, the weather and the
  // wolves directly, so ?shot= can frame a fixed moment of a real game.
  const stage = {
    setTime(dayTime) {
      state.dayTime = dayTime;
      state.phase = phaseOf(dayTime);
    },
    setDay(day) { state.day = day; },
    give(wood, stone, berry) {
      state.inventory.wood += wood;
      state.inventory.stone += stone;
      state.inventory.berry += berry;
    },
    setHunger(value) { player.hunger = value; },
    setHealth(value) { player.health = value; },
    setWeather(raining) {
      state.weather.raining = raining;
      state.weather.nextRainIn = 999;
    },
    spawnWolves(count, distance) {
      for (let index = 0; index < count; index += 1) spawnWolf(distance);
    },
    /** Put one wolf at an exact spot (staged shots place them so they never overlap). */
    spawnWolfAt(x, y, hp) {
      state.wolves.push({
        x, y, hp: hp || WOLF.health, attackCooldown: 0, spikeCooldown: 0, howl: 0, hitFlash: 0,
        face: angleTo(x, y, player.x, player.y),
      });
    },
    /** Freeze the survivor mid-swing, facing `faceAngle`, for a staged frame. */
    poseSwing(faceAngle) {
      player.face = faceAngle;
      player.swingAnim = 0.25;
      player.swingCooldown = PLAYER.swingCooldown;
    },
    selectBuild(index) { state.buildSelected = index; },
    /** Wipe floating words and toasts, so a staged frame shows the scene, not the
     *  build-up chatter (the "built!" floats and toasts from raising a camp). */
    clearFx() {
      state.floats.length = 0;
      state.toasts.length = 0;
    },
    placeStructure(kind, x, y) {
      const recipe = RECIPES.find((item) => item.kind === kind);
      if (recipe) state.structures.push({ kind, x, y, flame: random() * TAU });
    },
  };

  return { state, reset, step, stage, phaseOf, darknessOf };
}
