// Every tuning number and colour for Emberfall Isle, in one place. The camera shows a
// 1280x720 window onto a 2400x1800 island; no rule below depends on the screen size.

export const VIEW = { width: 1280, height: 720 };
export const WORLD = { width: 2400, height: 1800 };

/** How far the gameplay camera zooms in: the world is drawn 1.6x larger than before,
// so the survivor and the wolves read at a glance. The HUD is laid out in the
// 1280x720 logical field and is NOT scaled by this — it keeps its own size. */
export const CAMERA_ZOOM = 1.6;
/** The world window the zoomed camera shows, in world units (VIEW / CAMERA_ZOOM). */
export const CAM_VIEW = { width: VIEW.width / CAMERA_ZOOM, height: VIEW.height / CAMERA_ZOOM };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Seconds for one full day/night cycle. Day is most of it; night is when the wolves hunt. */
export const DAY_LENGTH = 150;

export const PLAYER = {
  radius: 15,
  speed: 235,
  maxHealth: 100,
  maxHunger: 100,
  swingRange: 84,
  swingArc: 1.9,
  swingDamage: 12,
  swingCooldown: 0.45,
  invulnerable: 0.8,
  gatherRange: 82,
  gatherSeconds: 0.55,
};

export const HUNGER = {
  /** Seconds for a full belly to empty while walking around in fair weather. */
  drainSeconds: 260,
  rainMultiplier: 1.5,
  berryRestore: 28,
  berryHeal: 4,
  starveDamage: 2.5,
};

export const REGEN = {
  campfire: 3.0,
  shelter: 2.0,
  wellFed: 0.5,
};

export const RECIPES = [
  { key: '1', kind: 'campfire', name: 'Campfire', wood: 5, stone: 3, berry: 0, light: 280, score: 25 },
  { key: '2', kind: 'shelter', name: 'Shelter', wood: 8, stone: 0, berry: 0, light: 0, score: 25 },
  { key: '3', kind: 'spikes', name: 'Spike Wall', wood: 4, stone: 0, berry: 0, light: 0, score: 15 },
];

export const WOLF = {
  radius: 16,
  speed: 148,
  health: 30,
  damage: 6,
  attackCooldown: 1.3,
  attackRange: 34,
  lightSlow: 0.45,
  score: 15,
};

export const SPIKES = { damage: 10, hitCooldown: 0.8 };

export const SCORE = {
  perSecond: 1,
  perGathered: 2,
  perDaySurvived: 100,
  perWolf: 15,
};

export const PALETTE = {
  waterDeep: '#14425e',
  water: '#1d5c7d',
  waterShallow: '#2a7d9c',
  sand: '#e0c98f',
  grass: '#5d9b4a',
  grassDark: '#4c8340',
  grassLight: '#79b45e',
  dirt: '#8a6b48',
  treeTrunk: '#6b4a2b',
  treeLeaf: '#2f7a33',
  treeLeafLight: '#4da34d',
  rock: '#8d9299',
  rockDark: '#6e737a',
  berryLeaf: '#3d8a3f',
  berry: '#d93a4e',
  playerTunic: '#ff5a2e',
  playerTunicDark: '#c93a1a',
  playerSkin: '#e8b98a',
  playerHair: '#4a3220',
  playerOutline: '#fff3c4',
  wolf: '#9a8a76',
  wolfDark: '#5d5347',
  wolfBelly: '#c9bda6',
  wolfEye: '#ffcf3f',
  fireCore: '#ffd23f',
  fireMid: '#ff8c2e',
  fireEdge: '#e2483a',
  night: '#0a1230',
  dusk: '#ff9a52',
  dawn: '#ffd9a0',
  panel: 'rgba(16, 24, 32, 0.82)',
  panelEdge: 'rgba(255, 255, 255, 0.16)',
  text: '#f4f1e6',
  muted: '#b9c2b0',
  health: '#e2483a',
  hunger: '#f2a33c',
  gold: '#f2c94c',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best survival (days) is kept between visits (this browser only). */
export const BEST_KEY = 'emberfall-isle.best-days';
