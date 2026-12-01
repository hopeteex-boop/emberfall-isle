// Drawing only: the island, the survivor, the wolves, the firelight and the HUD — the
// world's state and the current screen in, pixels out. A 1280x720 window follows the player
// around the island, scaled to fit the browser window. All art is canvas vector shapes;
// there are no image or font files anywhere in the game.

import { CAMERA_ZOOM, CAM_VIEW, FONT, PALETTE, PLAYER, RECIPES, VIEW, WORLD } from './config.js';
import { isBeach, isLand, NODE_BUSH, NODE_ROCK, NODE_TREE } from './island.js';
import { darknessOf, phaseOf } from './survival.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const TAU = Math.PI * 2;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function roundRect(context, x, y, width, height, radius) {
  context.beginPath();
  context.moveTo(x + radius, y);
  context.arcTo(x + width, y, x + width, y + height, radius);
  context.arcTo(x + width, y + height, x, y + height, radius);
  context.arcTo(x, y + height, x, y, radius);
  context.arcTo(x, y, x + width, y, radius);
  context.closePath();
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const camera = { x: 0, y: 0 };
  const fonts = new Map();
  let mouse = { x: VIEW.width / 2, y: VIEW.height / 2, active: false };

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / VIEW.width, height / VIEW.height);
    view.x = (width - VIEW.width * view.scale) / 2;
    view.y = (height - VIEW.height * view.scale) / 2;
  }

  function text(value, x, y, size, color, align, weight) {
    const key = `${size}|${weight || ''}`;
    if (!fonts.has(key)) fonts.set(key, `${weight || ''} ${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function bar(x, y, width, height, fraction, fill, label, valueText) {
    roundRect(context, x, y, width, height, height / 2);
    context.fillStyle = 'rgba(0, 0, 0, 0.45)';
    context.fill();
    const inner = Math.max(0, Math.min(1, fraction));
    if (inner > 0) {
      roundRect(context, x + 2, y + 2, (width - 4) * inner, height - 4, (height - 4) / 2);
      context.fillStyle = fill;
      context.fill();
    }
    text(label, x + 10, y + height / 2 + 5, 14, '#ffffff', 'left', 'bold');
    text(valueText, x + width - 8, y + height / 2 + 5, 14, '#ffffff', 'right', 'bold');
  }

  // ---- the world ----

  function drawWater(state, time) {
    context.fillStyle = PALETTE.waterDeep;
    context.fillRect(camera.x - 40, camera.y - 40, CAM_VIEW.width + 80, CAM_VIEW.height + 80);
    // Slow rolling swell lines, drawn only where the camera looks.
    context.strokeStyle = 'rgba(255, 255, 255, 0.10)';
    context.lineWidth = 2;
    for (let row = 0; row < 5; row += 1) {
      const baseY = camera.y + ((row * 173 + Math.floor(time * 12)) % (CAM_VIEW.height + 120)) - 60;
      context.beginPath();
      for (let x = camera.x - 20; x <= camera.x + CAM_VIEW.width + 20; x += 40) {
        const y = baseY + Math.sin((x + time * 30) / 90 + row * 2) * 6;
        if (x === camera.x - 20) context.moveTo(x, y);
        else context.lineTo(x, y);
      }
      context.stroke();
    }
  }

  function drawGround(state) {
    // Sand beach: the ellipse ring, drawn as a fat stroked ellipse.
    context.fillStyle = PALETTE.sand;
    context.beginPath();
    context.ellipse(WORLD.width / 2, WORLD.height / 2, 1060, 790, 0, 0, TAU);
    context.fill();
    // Grass: a slightly smaller ellipse on top, leaving the sand ring showing.
    context.fillStyle = PALETTE.grass;
    context.beginPath();
    context.ellipse(WORLD.width / 2, WORLD.height / 2, 1060 * 0.86, 790 * 0.86, 0, 0, TAU);
    context.fill();
    // Grass tufts, drawn as little blade clusters — flat translucent ellipses read
    // as rendering smudges once the camera zooms in, so the blades stay crisp.
    for (let index = 0; index < state.island.tufts.length; index += 1) {
      const tuft = state.island.tufts[index];
      if (tuft.x < camera.x - 30 || tuft.x > camera.x + CAM_VIEW.width + 30) continue;
      if (tuft.y < camera.y - 30 || tuft.y > camera.y + CAM_VIEW.height + 30) continue;
      const s = tuft.size;
      context.strokeStyle = tuft.shade > 0.5 ? PALETTE.grassLight : PALETTE.grassDark;
      context.lineWidth = 1.6;
      context.beginPath();
      for (let blade = -2; blade <= 2; blade += 1) {
        const bx = tuft.x + blade * 3.4 * s;
        const lean = blade * 1.6 * s;
        const height = (7 - Math.abs(blade) * 1.5) * s;
        context.moveTo(bx, tuft.y + 3 * s);
        context.lineTo(bx + lean, tuft.y - height);
      }
      context.stroke();
    }
    for (const flower of state.island.flowers) {
      if (flower.x < camera.x - 20 || flower.x > camera.x + CAM_VIEW.width + 20) continue;
      context.fillStyle = flower.color;
      context.beginPath();
      context.arc(flower.x, flower.y, 3, 0, TAU);
      context.fill();
      context.fillStyle = PALETTE.grassDark;
      context.fillRect(flower.x - 1, flower.y + 3, 2, 5);
    }
  }

  function drawNode(node, time) {
    const sway = Math.sin(time * 1.2 + node.sway) * 0.04;
    context.save();
    context.translate(node.x, node.y);
    context.rotate(sway);
    if (node.kind === NODE_TREE) {
      context.fillStyle = 'rgba(0, 0, 0, 0.18)';
      context.beginPath();
      context.ellipse(4, 8, 22 * node.size, 8 * node.size, 0, 0, TAU);
      context.fill();
      context.fillStyle = PALETTE.treeTrunk;
      context.fillRect(-4 * node.size, -6, 8 * node.size, 16);
      context.fillStyle = PALETTE.treeLeaf;
      context.beginPath();
      context.arc(0, -18 * node.size, 20 * node.size, 0, TAU);
      context.fill();
      context.fillStyle = PALETTE.treeLeafLight;
      context.beginPath();
      context.arc(-6 * node.size, -24 * node.size, 12 * node.size, 0, TAU);
      context.fill();
      context.beginPath();
      context.arc(7 * node.size, -22 * node.size, 9 * node.size, 0, TAU);
      context.fill();
    } else if (node.kind === NODE_ROCK) {
      context.fillStyle = 'rgba(0, 0, 0, 0.18)';
      context.beginPath();
      context.ellipse(3, 8, 20 * node.size, 7 * node.size, 0, 0, TAU);
      context.fill();
      context.fillStyle = PALETTE.rock;
      context.beginPath();
      context.moveTo(-18 * node.size, 6);
      context.lineTo(-12 * node.size, -14 * node.size);
      context.lineTo(4 * node.size, -18 * node.size);
      context.lineTo(18 * node.size, -4);
      context.lineTo(12 * node.size, 8);
      context.closePath();
      context.fill();
      context.fillStyle = PALETTE.rockDark;
      context.beginPath();
      context.moveTo(-12 * node.size, -14 * node.size);
      context.lineTo(4 * node.size, -18 * node.size);
      context.lineTo(10 * node.size, -6);
      context.lineTo(-4 * node.size, -4);
      context.closePath();
      context.fill();
    } else {
      const picked = node.regrow > 0;
      context.fillStyle = 'rgba(0, 0, 0, 0.15)';
      context.beginPath();
      context.ellipse(3, 6, 18 * node.size, 7 * node.size, 0, 0, TAU);
      context.fill();
      context.fillStyle = PALETTE.berryLeaf;
      context.beginPath();
      context.arc(-8 * node.size, -4, 11 * node.size, 0, TAU);
      context.arc(8 * node.size, -4, 11 * node.size, 0, TAU);
      context.arc(0, -12 * node.size, 12 * node.size, 0, TAU);
      context.fill();
      if (!picked) {
        context.fillStyle = PALETTE.berry;
        for (const [bx, by] of [[-9, -8], [6, -14], [10, -4], [-2, -16], [0, -6]]) {
          context.beginPath();
          context.arc(bx * node.size, by * node.size, 3.4, 0, TAU);
          context.fill();
        }
      }
    }
    context.restore();
    // Hits left, as small pips above a worked node.
    if (node.hp < node.maxHp && node.kind !== NODE_BUSH) {
      for (let pip = 0; pip < node.hp; pip += 1) {
        context.fillStyle = '#ffffff';
        context.beginPath();
        context.arc(node.x - 8 + pip * 8, node.y - 34 * node.size, 2.5, 0, TAU);
        context.fill();
      }
    }
  }

  function drawStructure(built, time) {
    if (built.kind === 'campfire') {
      const flicker = 1 + Math.sin(time * 9 + built.flame) * 0.12 + Math.sin(time * 23 + built.flame) * 0.06;
      context.fillStyle = 'rgba(0, 0, 0, 0.2)';
      context.beginPath();
      context.ellipse(built.x, built.y + 10, 26, 9, 0, 0, TAU);
      context.fill();
      context.fillStyle = PALETTE.rockDark;
      for (let stone = 0; stone < 7; stone += 1) {
        const angle = (stone / 7) * TAU;
        context.beginPath();
        context.arc(built.x + Math.cos(angle) * 20, built.y + Math.sin(angle) * 12, 5, 0, TAU);
        context.fill();
      }
      context.fillStyle = PALETTE.treeTrunk;
      context.fillRect(built.x - 14, built.y - 2, 28, 5);
      context.save();
      context.translate(built.x, built.y - 4);
      context.rotate(Math.PI / 4);
      context.fillRect(-13, -2, 26, 5);
      context.restore();
      context.fillStyle = PALETTE.fireEdge;
      context.beginPath();
      context.arc(built.x, built.y - 10 * flicker, 16 * flicker, 0, TAU);
      context.fill();
      context.fillStyle = PALETTE.fireMid;
      context.beginPath();
      context.arc(built.x, built.y - 8 * flicker, 11 * flicker, 0, TAU);
      context.fill();
      context.fillStyle = PALETTE.fireCore;
      context.beginPath();
      context.arc(built.x, built.y - 6 * flicker, 6 * flicker, 0, TAU);
      context.fill();
    } else if (built.kind === 'shelter') {
      // A lean-to you can read at a glance: log back wall, layered thatch roof,
      // two front support posts, a doorway with firelight inside, and a log pile.
      context.fillStyle = 'rgba(0, 0, 0, 0.22)';
      context.beginPath();
      context.ellipse(built.x, built.y + 18, 52, 11, 0, 0, TAU);
      context.fill();
      // Back wall: horizontal logs.
      context.fillStyle = '#7a5a35';
      context.fillRect(built.x - 36, built.y - 26, 72, 44);
      context.strokeStyle = '#5d4126';
      context.lineWidth = 1.5;
      for (let log = 0; log < 4; log += 1) {
        const ly = built.y - 22 + log * 11;
        context.beginPath();
        context.moveTo(built.x - 36, ly);
        context.lineTo(built.x + 36, ly);
        context.stroke();
      }
      context.fillStyle = '#8a6b48';
      context.beginPath();
      context.arc(built.x - 36, built.y - 4, 4, 0, TAU);
      context.arc(built.x + 36, built.y - 4, 4, 0, TAU);
      context.fill();
      // Thatch roof: a wide triangle with layered strokes for the thatch.
      context.fillStyle = '#6d8a3f';
      context.beginPath();
      context.moveTo(built.x - 48, built.y - 22);
      context.lineTo(built.x, built.y - 62);
      context.lineTo(built.x + 48, built.y - 22);
      context.closePath();
      context.fill();
      context.strokeStyle = '#55702f';
      context.lineWidth = 2;
      for (let layer = 0; layer < 3; layer += 1) {
        const ly = built.y - 52 + layer * 11;
        const half = 40 - layer * 12;
        context.beginPath();
        context.moveTo(built.x - half, ly);
        context.lineTo(built.x + half, ly);
        context.stroke();
      }
      context.strokeStyle = '#3f5222';
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(built.x - 48, built.y - 22);
      context.lineTo(built.x, built.y - 62);
      context.lineTo(built.x + 48, built.y - 22);
      context.stroke();
      // Two front support posts.
      context.fillStyle = '#6b4a2b';
      context.fillRect(built.x - 40, built.y - 24, 6, 42);
      context.fillRect(built.x + 34, built.y - 24, 6, 42);
      // Doorway: dark opening with a warm glow from inside.
      context.fillStyle = '#2a1a0e';
      context.beginPath();
      context.moveTo(built.x - 13, built.y + 18);
      context.lineTo(built.x - 13, built.y - 6);
      context.quadraticCurveTo(built.x, built.y - 16, built.x + 13, built.y - 6);
      context.lineTo(built.x + 13, built.y + 18);
      context.closePath();
      context.fill();
      context.fillStyle = 'rgba(255, 170, 60, 0.55)';
      context.beginPath();
      context.ellipse(built.x, built.y + 12, 7, 5, 0, 0, TAU);
      context.fill();
      // A small pile of spare logs beside the door.
      context.fillStyle = '#8a6b48';
      context.beginPath();
      context.arc(built.x + 44, built.y + 12, 4, 0, TAU);
      context.arc(built.x + 50, built.y + 14, 4, 0, TAU);
      context.arc(built.x + 47, built.y + 6, 4, 0, TAU);
      context.fill();
    } else {
      // Spike wall: a ring of sharpened stakes.
      for (let spike = 0; spike < 8; spike += 1) {
        const angle = (spike / 8) * TAU;
        const sx = built.x + Math.cos(angle) * 22;
        const sy = built.y + Math.sin(angle) * 14;
        context.fillStyle = '#8a6b48';
        context.beginPath();
        context.moveTo(sx - 4, sy + 8);
        context.lineTo(sx, sy - 14);
        context.lineTo(sx + 4, sy + 8);
        context.closePath();
        context.fill();
      }
    }
  }

  function drawWolf(wolf, time, darkness) {
    const bob = Math.sin(time * 10 + wolf.x) * 2;
    context.fillStyle = 'rgba(0, 0, 0, 0.25)';
    context.beginPath();
    context.ellipse(wolf.x, wolf.y + 12, 20, 6, 0, 0, TAU);
    context.fill();
    context.save();
    context.translate(wolf.x, wolf.y + bob);
    context.rotate(wolf.face || 0);
    // Four legs, so it never reads as a sliding blob.
    context.fillStyle = PALETTE.wolfDark;
    for (const legX of [-13, -4, 5, 14]) {
      context.beginPath();
      context.ellipse(legX, 10, 3, 6, 0, 0, TAU);
      context.fill();
    }
    // Tail, held low and clearly separate from the body.
    context.strokeStyle = PALETTE.wolfDark;
    context.lineWidth = 5;
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(-18, -2);
    context.quadraticCurveTo(-28, -2, -32, 4);
    context.stroke();
    context.strokeStyle = PALETTE.wolfBelly;
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(-18, -2);
    context.quadraticCurveTo(-28, -2, -32, 4);
    context.stroke();
    // Body: warm grey-brown with a pale belly, outlined so it never melts into grass.
    context.fillStyle = PALETTE.wolf;
    context.beginPath();
    context.ellipse(0, 0, 21, 12, 0, 0, TAU);
    context.fill();
    context.strokeStyle = '#2e2a24';
    context.lineWidth = 2;
    context.stroke();
    context.fillStyle = PALETTE.wolfBelly;
    context.beginPath();
    context.ellipse(2, 6, 14, 5, 0, 0, TAU);
    context.fill();
    // Back ridge.
    context.strokeStyle = PALETTE.wolfDark;
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(-16, -8);
    context.quadraticCurveTo(0, -13, 14, -8);
    context.stroke();
    // Snout with a dark nose, and two tall pointed ears.
    context.fillStyle = PALETTE.wolf;
    context.beginPath();
    context.ellipse(20, 0, 10, 6, 0, 0, TAU);
    context.fill();
    context.strokeStyle = '#2e2a24';
    context.lineWidth = 1.5;
    context.stroke();
    context.fillStyle = '#241f1a';
    context.beginPath();
    context.arc(29, 0, 2.6, 0, TAU);
    context.fill();
    context.fillStyle = PALETTE.wolf;
    context.beginPath();
    context.moveTo(-6, -8);
    context.lineTo(-3, -19);
    context.lineTo(3, -9);
    context.closePath();
    context.fill();
    context.strokeStyle = '#2e2a24';
    context.lineWidth = 1.5;
    context.stroke();
    context.beginPath();
    context.moveTo(-13, -8);
    context.lineTo(-17, -18);
    context.lineTo(-8, -9);
    context.closePath();
    context.fill();
    context.stroke();
    context.fillStyle = PALETTE.wolfDark;
    context.beginPath();
    context.moveTo(-5, -10);
    context.lineTo(-3, -16);
    context.lineTo(0, -10);
    context.closePath();
    context.fill();
    // Eyes: bright and glowing, so a wolf in the dark is two unmistakable dots.
    const eyeGlow = darkness > 0.15 ? 0.9 : 0.35;
    context.globalAlpha = eyeGlow;
    context.fillStyle = PALETTE.wolfEye;
    context.beginPath();
    context.arc(13, -4, 4.6, 0, TAU);
    context.fill();
    context.globalAlpha = 1;
    context.fillStyle = '#fff6c8';
    context.beginPath();
    context.arc(13, -4, 2.2, 0, TAU);
    context.fill();
    context.fillStyle = '#241f1a';
    context.beginPath();
    context.arc(13.8, -4, 1, 0, TAU);
    context.fill();
    // Hit flash: a white wash the moment the hatchet lands.
    if (wolf.hitFlash > 0) {
      context.globalAlpha = clamp(wolf.hitFlash / 0.25, 0, 1) * 0.75;
      context.fillStyle = '#ffffff';
      context.beginPath();
      context.ellipse(0, 0, 21, 12, 0, 0, TAU);
      context.fill();
      context.globalAlpha = 1;
    }
    // At night, a warm rim on the fire side so the shape holds against the dark.
    if (darkness > 0.15) {
      context.globalAlpha = 0.55;
      context.strokeStyle = '#ffd9a0';
      context.lineWidth = 2;
      context.beginPath();
      context.ellipse(0, 0, 21, 12, 0, -0.6, 0.9);
      context.stroke();
      context.globalAlpha = 1;
    }
    context.restore();
  }

  function drawPlayer(player, time, darkness) {
    const walking = player.moving ? Math.sin(time * 12) * 3 : 0;
    context.fillStyle = 'rgba(0, 0, 0, 0.25)';
    context.beginPath();
    context.ellipse(player.x, player.y + 14, 17, 6, 0, 0, TAU);
    context.fill();
    if (player.invulnerable > 0 && Math.floor(player.invulnerable * 12) % 2 === 0) return; // blink while hurt
    // The swing arc: a visible amber wedge while the hatchet is out.
    if (player.swingAnim > 0) {
      const progress = 1 - player.swingAnim / 0.25;
      context.fillStyle = 'rgba(255, 210, 63, 0.22)';
      context.beginPath();
      context.moveTo(player.x, player.y);
      context.arc(player.x, player.y, PLAYER.swingRange * 0.92, player.face - PLAYER.swingArc / 2, player.face + PLAYER.swingArc / 2);
      context.closePath();
      context.fill();
      context.strokeStyle = 'rgba(255, 210, 63, 0.85)';
      context.lineWidth = 3;
      context.beginPath();
      context.arc(player.x, player.y, PLAYER.swingRange * 0.92, player.face - PLAYER.swingArc / 2, player.face - PLAYER.swingArc / 2 + progress * PLAYER.swingArc);
      context.stroke();
    }
    context.save();
    context.translate(player.x, player.y + walking * 0.3);
    context.rotate(player.face + Math.PI / 2);
    // Body: a bright tunic with a light outline, so the survivor never blends into grass.
    context.fillStyle = PALETTE.playerTunic;
    context.beginPath();
    context.arc(0, 2, 14, 0, TAU);
    context.fill();
    context.strokeStyle = PALETTE.playerOutline;
    context.lineWidth = 2.5;
    context.stroke();
    context.fillStyle = PALETTE.playerTunicDark;
    context.beginPath();
    context.arc(0, 8, 8, 0, TAU);
    context.fill();
    context.strokeStyle = '#5a1f0e';
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(-13, 2);
    context.lineTo(13, 2);
    context.stroke();
    context.fillStyle = PALETTE.playerSkin;
    context.beginPath();
    context.arc(0, -10, 10, 0, TAU);
    context.fill();
    context.strokeStyle = PALETTE.playerOutline;
    context.lineWidth = 1.5;
    context.stroke();
    context.fillStyle = PALETTE.playerHair;
    context.beginPath();
    context.arc(0, -12, 10, Math.PI, TAU);
    context.fill();
    context.fillStyle = '#3c2a18';
    context.fillRect(-10, -14, 20, 4);
    // The hatchet, always in hand — mid-swing, mid-chop, or held ready.
    let hatchetAngle = -0.5;
    if (player.swingAnim > 0) hatchetAngle = -(1 - player.swingAnim / 0.25) * 2.2;
    else if (player.chopAnim > 0) hatchetAngle = -1.9 + player.chopAnim * 2.3;
    const hx = 12 + Math.cos(hatchetAngle) * 18;
    const hy = 4 + Math.sin(hatchetAngle) * 18;
    context.strokeStyle = '#d8c49a';
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(12, 4);
    context.lineTo(hx, hy);
    context.stroke();
    // The head is a wedge, not a ball: a blade with its edge facing the swing.
    const dx = Math.cos(hatchetAngle);
    const dy = Math.sin(hatchetAngle);
    const px = -dy;
    const py = dx;
    context.fillStyle = '#b9c2b0';
    context.beginPath();
    context.moveTo(hx + dx * 2 + px * 7, hy + dy * 2 + py * 7);
    context.lineTo(hx + dx * 10 + px * 4, hy + dy * 10 + py * 4);
    context.lineTo(hx + dx * 10 - px * 4, hy + dy * 10 - py * 4);
    context.lineTo(hx + dx * 2 - px * 7, hy + dy * 2 - py * 7);
    context.closePath();
    context.fill();
    context.strokeStyle = '#7d8894';
    context.lineWidth = 1.5;
    context.stroke();
    // At night, a warm rim on the fire side so the survivor holds against the dark.
    if (darkness > 0.15) {
      context.globalAlpha = 0.6;
      context.strokeStyle = '#ffd9a0';
      context.lineWidth = 2;
      context.beginPath();
      context.arc(0, 2, 15.5, -0.4, 1.1);
      context.stroke();
      context.globalAlpha = 1;
    }
    context.restore();
  }

  function drawParticles(state) {
    for (const particle of state.particles) {
      context.globalAlpha = clamp(particle.life / particle.maxLife, 0, 1);
      context.fillStyle = particle.color;
      context.beginPath();
      context.arc(particle.x, particle.y, particle.size, 0, TAU);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function drawFloats(state) {
    for (const word of state.floats) {
      context.globalAlpha = clamp(word.life, 0, 1);
      const size = word.size || 16;
      const key = `${size}|bold`;
      if (!fonts.has(key)) fonts.set(key, `bold ${size}px ${FONT}`);
      context.font = fonts.get(key);
      context.textAlign = 'center';
      context.textBaseline = 'alphabetic';
      context.lineWidth = 4;
      context.strokeStyle = 'rgba(10, 12, 16, 0.85)';
      context.strokeText(word.text, word.x, word.y);
      context.fillStyle = word.color;
      context.fillText(word.text, word.x, word.y);
    }
    context.globalAlpha = 1;
  }

  function drawBuildGhost(state) {
    if (state.buildSelected < 0) return;
    const recipe = RECIPES[state.buildSelected];
    if (!recipe) return;
    const worldMouse = screenToWorld(mouse.x, mouse.y);
    const distance = Math.hypot(worldMouse.x - state.player.x, worldMouse.y - state.player.y);
    const inRange = distance <= 240 && isLand(worldMouse.x, worldMouse.y);
    const affordable = state.inventory.wood >= recipe.wood && state.inventory.stone >= recipe.stone && state.inventory.berry >= recipe.berry;
    const ok = inRange && affordable;
    context.globalAlpha = 0.55;
    context.strokeStyle = ok ? '#7dff8a' : '#ff6b7a';
    context.lineWidth = 2;
    context.setLineDash(ok ? [] : [6, 5]);
    context.beginPath();
    context.arc(worldMouse.x, worldMouse.y, recipe.kind === 'campfire' ? 26 : 34, 0, TAU);
    context.stroke();
    context.setLineDash([]);
    context.globalAlpha = 1;
    // Never promise a placement the pack cannot pay for: show the shortfall instead.
    const label = affordable
      ? `${recipe.name} — click to place`
      : `Need ${recipe.wood} wood${recipe.stone ? ` + ${recipe.stone} stone` : ''} — you have ${state.inventory.wood} wood${recipe.stone ? ` + ${state.inventory.stone} stone` : ''}`;
    context.font = `bold 13px ${FONT}`;
    const labelWidth = context.measureText(label).width + 24;
    roundRect(context, worldMouse.x - labelWidth / 2, worldMouse.y - 58, labelWidth, 24, 8);
    context.fillStyle = 'rgba(12, 18, 26, 0.85)';
    context.fill();
    text(label, worldMouse.x, worldMouse.y - 41, 13, ok ? '#7dff8a' : '#ff6b7a', 'center', 'bold');
    if (recipe.kind === 'campfire') {
      context.globalAlpha = 0.12;
      context.fillStyle = PALETTE.fireMid;
      context.beginPath();
      context.arc(worldMouse.x, worldMouse.y, 230, 0, TAU);
      context.fill();
      context.globalAlpha = 1;
    }
  }

  function drawGatherRing(state) {
    // One prompt at a time, and none at all while a wolf is close or a build is
    // being placed: gathering can wait until the fight is over.
    if (state.buildSelected >= 0) return;
    if (state.player.wolfNear) return;
    const target = state.player.gatherTarget;
    if (!target) return;
    context.strokeStyle = 'rgba(0, 0, 0, 0.35)';
    context.lineWidth = 6;
    context.beginPath();
    context.arc(target.x, target.y, target.radius + 8, 0, TAU);
    context.stroke();
    context.strokeStyle = '#ffffff';
    context.lineWidth = 4;
    context.beginPath();
    context.arc(target.x, target.y, target.radius + 8, -Math.PI / 2, -Math.PI / 2 + state.player.gatherProgress * TAU);
    context.stroke();
    // The words live in the HUD (drawGatherPrompt), not here: a pill pasted over the
    // node ends up covering the survivor standing beside it.
  }

  /** The one active interaction prompt, as a fixed HUD pill above the hotbar — never
   *  pasted over the world, so it can never cover the survivor or the node it names.
   *  The ring around the node still marks what the prompt is about. */
  function drawGatherPrompt(state) {
    if (state.buildSelected >= 0) return;
    if (state.player.wolfNear) return;
    const target = state.player.gatherTarget;
    if (!target) return;
    const verb = target.kind === NODE_TREE ? 'Chop wood' : target.kind === NODE_ROCK ? 'Mine stone' : 'Pick berries';
    const label = `${verb} — hold E`;
    context.font = `bold 16px ${FONT}`;
    const labelWidth = context.measureText(label).width + 28;
    const cx = VIEW.width / 2;
    const cy = VIEW.height - 92;
    roundRect(context, cx - labelWidth / 2, cy - 15, labelWidth, 30, 10);
    context.fillStyle = 'rgba(12, 18, 26, 0.88)';
    context.fill();
    context.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    context.lineWidth = 1;
    context.stroke();
    text(label, cx, cy + 6, 16, '#ffffff', 'center', 'bold');
  }

  function drawRain(state, time) {
    if (!state.weather.raining) return;
    context.strokeStyle = 'rgba(180, 210, 255, 0.35)';
    context.lineWidth = 1.5;
    context.beginPath();
    for (let drop = 0; drop < 90; drop += 1) {
      const x = camera.x + ((drop * 137 + time * 420) % (CAM_VIEW.width + 40)) - 20;
      const y = camera.y + ((drop * 211 + time * 900) % (CAM_VIEW.height + 40)) - 20;
      context.moveTo(x, y);
      context.lineTo(x - 4, y + 14);
    }
    context.stroke();
  }

  function drawNightLight(state, time) {
    const darkness = darknessOf(state.dayTime);
    if (darkness <= 0.02) return;
    context.fillStyle = `rgba(6, 10, 32, ${darkness * 0.82})`;
    context.fillRect(camera.x - 40, camera.y - 40, CAM_VIEW.width + 80, CAM_VIEW.height + 80);
    // Firelight and the moon's cold glow punch back through the dark.
    context.globalCompositeOperation = 'lighter';
    for (const built of state.structures) {
      if (built.kind !== 'campfire') continue;
      const flicker = 1 + Math.sin(time * 9 + built.flame) * 0.08;
      const gradient = context.createRadialGradient(built.x, built.y, 10, built.x, built.y, 230 * flicker);
      gradient.addColorStop(0, 'rgba(255, 196, 90, 0.62)');
      gradient.addColorStop(0.5, 'rgba(255, 146, 46, 0.24)');
      gradient.addColorStop(1, 'rgba(255, 146, 46, 0)');
      context.fillStyle = gradient;
      context.beginPath();
      context.arc(built.x, built.y, 230 * flicker, 0, TAU);
      context.fill();
    }
    // A warm halo around the survivor and each wolf inside the firelight, so their
    // shapes hold as lit silhouettes instead of sinking into the dark.
    for (const [gx, gy, radius] of [[state.player.x, state.player.y, 52], ...state.wolves.map((wolf) => [wolf.x, wolf.y, 44])]) {
      const gradient = context.createRadialGradient(gx, gy, 4, gx, gy, radius);
      gradient.addColorStop(0, 'rgba(255, 180, 80, 0.14)');
      gradient.addColorStop(1, 'rgba(255, 180, 80, 0)');
      context.fillStyle = gradient;
      context.beginPath();
      context.arc(gx, gy, radius, 0, TAU);
      context.fill();
    }
    context.globalCompositeOperation = 'source-over';
    // Fireflies drift over the grass at night.
    for (const fly of state.island.fireflies) {
      const glow = 0.4 + 0.6 * Math.abs(Math.sin(time * fly.speed + fly.phase));
      context.globalAlpha = glow * darkness;
      context.fillStyle = '#d8ff7a';
      context.beginPath();
      context.arc(fly.x + Math.sin(time * 0.5 + fly.phase) * 20, fly.y + Math.cos(time * 0.4 + fly.phase) * 14, 2.4, 0, TAU);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function screenToWorld(sx, sy) {
    return {
      x: camera.x + (sx - view.x) / view.scale / CAMERA_ZOOM,
      y: camera.y + (sy - view.y) / view.scale / CAMERA_ZOOM,
    };
  }

  /** Canvas CSS pixels (what pointer events report) into the 1280x720 logical field. */
  function toLogical(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(rect.width / VIEW.width, rect.height / VIEW.height);
    const offsetX = (rect.width - VIEW.width * scale) / 2;
    const offsetY = (rect.height - VIEW.height * scale) / 2;
    return {
      x: (clientX - rect.left - offsetX) / scale,
      y: (clientY - rect.top - offsetY) / scale,
    };
  }

  // ---- the HUD ----

  function drawDayDial(state) {
    const cx = VIEW.width / 2;
    const cy = 34;
    const radius = 26;
    roundRect(context, cx - 130, 10, 260, 48, 12);
    context.fillStyle = PALETTE.panel;
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1;
    context.stroke();
    // The dial: a sun by day, a moon by night, travelling the arc of the cycle.
    const phase = phaseOf(state.dayTime);
    context.save();
    context.translate(cx - 96, cy);
    context.beginPath();
    context.arc(0, 0, radius - 6, 0, TAU);
    context.fillStyle = phase === 'night' ? '#1c2b52' : '#ffe9a8';
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.stroke();
    if (phase === 'night' || phase === 'dusk') {
      context.fillStyle = '#f4f1e6';
      context.beginPath();
      context.arc(2, -2, 8, 0, TAU);
      context.fill();
      context.fillStyle = '#1c2b52';
      context.beginPath();
      context.arc(6, -4, 7, 0, TAU);
      context.fill();
    } else {
      context.fillStyle = '#f2a33c';
      context.beginPath();
      context.arc(0, 0, 8, 0, TAU);
      context.fill();
      context.strokeStyle = '#f2a33c';
      context.lineWidth = 2;
      for (let ray = 0; ray < 8; ray += 1) {
        const a = (ray / 8) * TAU;
        context.beginPath();
        context.moveTo(Math.cos(a) * 11, Math.sin(a) * 11);
        context.lineTo(Math.cos(a) * 15, Math.sin(a) * 15);
        context.stroke();
      }
    }
    context.restore();
    const phaseName = phase === 'day' ? 'Daytime' : phase === 'dusk' ? 'Dusk' : phase === 'night' ? 'Night' : 'Dawn';
    text(`Day ${state.day}  ·  ${phaseName}`, cx - 62, cy - 2, 18, PALETTE.text, 'left', 'bold');
    text(state.weather.raining ? 'Rain' : phase === 'night' ? 'Wolves hunt' : 'Safe to gather', cx - 62, cy + 18, 13, PALETTE.muted, 'left');
  }

  function drawHud(state) {
    // Top-left: health and hunger, with numbers, so both read at a glance.
    roundRect(context, 16, 10, 250, 64, 12);
    context.fillStyle = PALETTE.panel;
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1;
    context.stroke();
    bar(28, 20, 226, 18, state.player.health / 100, PALETTE.health, '♥ HP', `${Math.ceil(state.player.health)}`);
    bar(28, 46, 226, 18, state.player.hunger / 100, PALETTE.hunger, '🍖 Food', `${Math.ceil(state.player.hunger)}`);

    drawDayDial(state);

    drawGatherPrompt(state);

    // Top-right: score and the survival tally.
    roundRect(context, VIEW.width - 216, 10, 200, 64, 12);
    context.fillStyle = PALETTE.panel;
    context.fill();
    context.stroke();
    text('Score', VIEW.width - 200, 34, 13, PALETTE.muted, 'left', 'bold');
    text(String(state.score), VIEW.width - 32, 36, 26, PALETTE.gold, 'right', 'bold');
    text(`Days ${state.day} · Wolves ${state.stats.wolvesDown} · Built ${state.stats.built}`, VIEW.width - 200, 60, 13, PALETTE.text, 'left');

    // Toasts under the dial.
    let toastY = 92;
    for (const note of state.toasts) {
      context.globalAlpha = clamp(note.life, 0, 1);
      context.font = `14px ${FONT}`;
      const width = context.measureText(note.text).width + 28;
      roundRect(context, VIEW.width / 2 - width / 2, toastY, width, 30, 8);
      context.fillStyle = PALETTE.panel;
      context.fill();
      text(note.text, VIEW.width / 2, toastY + 20, 14, PALETTE.text, 'center');
      context.globalAlpha = 1;
      toastY += 36;
    }

    // Bottom: the hotbar — what you carry, and what you can build with it.
    const slots = [
      { label: 'Wood', value: state.inventory.wood, color: '#c98f4e', key: '' },
      { label: 'Stone', value: state.inventory.stone, color: '#c9ced6', key: '' },
      { label: 'Berries', value: state.inventory.berry, color: '#ff6b7a', key: 'Q' },
    ];
    const hotbarWidth = 3 * 104 + 3 * 110 + 16 * 2 + 10;
    const hotbarX = (VIEW.width - hotbarWidth) / 2;
    const hotbarY = VIEW.height - 66;
    roundRect(context, hotbarX, hotbarY, hotbarWidth, 54, 12);
    context.fillStyle = PALETTE.panel;
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.stroke();
    let slotX = hotbarX + 8;
    for (const slot of slots) {
      roundRect(context, slotX, hotbarY + 8, 96, 38, 8);
      context.fillStyle = 'rgba(255, 255, 255, 0.08)';
      context.fill();
      context.fillStyle = slot.color;
      context.beginPath();
      context.arc(slotX + 14, hotbarY + 27, 6, 0, TAU);
      context.fill();
      text(slot.label, slotX + 26, hotbarY + 23, 14, PALETTE.text, 'left', 'bold');
      text(String(slot.value), slotX + 26, hotbarY + 40, 14, PALETTE.muted, 'left');
      if (slot.key) {
        // The key hint gets its own little keycap on the value line, clear of the
        // label — "Berries" and "Q" used to run together into "BerriesQ".
        roundRect(context, slotX + 74, hotbarY + 29, 16, 15, 4);
        context.fillStyle = 'rgba(255, 255, 255, 0.16)';
        context.fill();
        text(slot.key, slotX + 82, hotbarY + 41, 11, PALETTE.text, 'center', 'bold');
      }
      slotX += 104;
    }
    for (let index = 0; index < RECIPES.length; index += 1) {
      const recipe = RECIPES[index];
      const selected = state.buildSelected === index;
      const affordable = state.inventory.wood >= recipe.wood && state.inventory.stone >= recipe.stone;
      roundRect(context, slotX, hotbarY + 8, 102, 38, 8);
      context.fillStyle = selected ? 'rgba(242, 201, 76, 0.30)' : 'rgba(255, 255, 255, 0.08)';
      context.fill();
      context.strokeStyle = selected ? PALETTE.gold : 'rgba(255, 255, 255, 0.18)';
      context.lineWidth = selected ? 2 : 1;
      context.stroke();
      text(`${recipe.key} ${recipe.name}`, slotX + 8, hotbarY + 23, 13, affordable || selected ? PALETTE.text : PALETTE.muted, 'left', 'bold');
      text(`${recipe.wood} wood${recipe.stone ? ` + ${recipe.stone} stone` : ''}`, slotX + 8, hotbarY + 40, 13, PALETTE.muted, 'left');
      slotX += 110;
    }
    text('WASD move · E gather · Space swing · Q eat berries · 1/2/3 build · P pause', 16, hotbarY - 10, 13, 'rgba(244, 241, 230, 0.75)', 'left');
  }

  function drawPanel(title, lines, prompt, accent) {
    const width = 640;
    const lineHeight = 30;
    const height = 150 + lines.length * lineHeight + 64;
    const x = (VIEW.width - width) / 2;
    const y = (VIEW.height - height) / 2;
    roundRect(context, x, y, width, height, 16);
    context.fillStyle = 'rgba(12, 18, 26, 0.92)';
    context.fill();
    context.strokeStyle = accent || PALETTE.panelEdge;
    context.lineWidth = 2;
    context.stroke();
    text(title, VIEW.width / 2, y + 64, 44, PALETTE.text, 'center', 'bold');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], VIEW.width / 2, y + 118 + index * lineHeight, 19, PALETTE.muted, 'center');
    }
    text(prompt, VIEW.width / 2, y + height - 30, 20, PALETTE.gold, 'center', 'bold');
  }

  // ---- the frame ----

  function drawWorld(state, time) {
    // The zoomed camera shows a CAM_VIEW window of the world, centred on the player;
    // the HUD is drawn separately in the full 1280x720 field and is not zoomed.
    camera.x = clamp(state.player.x - CAM_VIEW.width / 2, 0, WORLD.width - CAM_VIEW.width);
    camera.y = clamp(state.player.y - CAM_VIEW.height / 2, 0, WORLD.height - CAM_VIEW.height);
    const darkness = darknessOf(state.dayTime);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    context.save();
    context.scale(CAMERA_ZOOM, CAMERA_ZOOM);
    context.translate(-camera.x, -camera.y);
    drawWater(state, time);
    drawGround(state);
    // Draw order: bushes, structures, trees and rocks, wolves — near things last — and
    // the survivor always on top, so the player is never hidden behind a tree.
    const drawables = [];
    for (const node of state.island.nodes) drawables.push({ y: node.y, draw: () => drawNode(node, time) });
    for (const built of state.structures) drawables.push({ y: built.y, draw: () => drawStructure(built, time) });
    for (const wolf of state.wolves) drawables.push({ y: wolf.y, draw: () => drawWolf(wolf, time, darkness) });
    drawables.sort((a, b) => a.y - b.y);
    for (const item of drawables) item.draw();
    drawPlayer(state.player, time, darkness);
    drawParticles(state);
    drawFloats(state);
    drawGatherRing(state);
    drawBuildGhost(state);
    // Clouds drift over everything, rain falls through them.
    for (const cloud of state.island.clouds) {
      const cx = ((cloud.x + time * cloud.speed) % (WORLD.width + 300)) - 150;
      context.globalAlpha = 0.16;
      context.fillStyle = '#ffffff';
      context.beginPath();
      context.ellipse(cx, cloud.y, cloud.size, cloud.size * 0.32, 0, 0, TAU);
      context.fill();
    }
    context.globalAlpha = 1;
    drawRain(state, time);
    drawNightLight(state, time);
    context.restore();
  }

  /** Paint one frame: the island, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, best, time) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = '#0c121a';
    context.fillRect(0, 0, canvas.width, canvas.height);
    drawWorld(state, time || 0);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    if (screen === SCREEN_TITLE) {
      const lines = [
        'You wash up on Emberfall Isle with nothing but a hatchet.',
        'Gather wood, stone and berries. Build a campfire before dark.',
        'At night the wolves come out of the pines.',
        'Survive as many days as you can.',
        '',
        'Move WASD / arrows · Gather E or click · Swing Space or click',
        'Eat berries Q · Build 1 campfire · 2 shelter · 3 spike wall · Pause P',
        best > 0 ? `Best run: ${best} day${best === 1 ? '' : 's'}` : 'Your first landing — good luck, survivor.',
      ];
      drawPanel('EMBERFALL ISLE', lines, 'Press Space or click to land', PALETTE.gold);
      return;
    }
    drawHud(state);
    if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The island waits for you. The wolves do not.'], 'Press P to keep surviving');
    } else if (screen === SCREEN_OVER) {
      const lines = [
        state.overReason || 'The island keeps your bones.',
        `You survived ${state.day} day${state.day === 1 ? '' : 's'} · Score ${state.score}`,
        `Gathered ${state.stats.gathered} · Built ${state.stats.built} · Wolves driven off ${state.stats.wolvesDown} · Berries eaten ${state.stats.eaten}`,
        best > 0 ? `Best run: ${best} day${best === 1 ? '' : 's'}` : '',
      ];
      drawPanel('The island wins… this time', lines, 'Press Space or click to wash up again', PALETTE.health);
    }
  }

  function setMouse(x, y, active) {
    mouse = { x, y, active };
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, setMouse, screenToWorld, toLogical };
}
