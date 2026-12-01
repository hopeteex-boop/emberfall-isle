// Boot and the one loop: input is read every frame, the island advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between four screens: title, play, paused and game over.
//
// ?seed=N fixes the island. ?shot=day|build|night|dusk (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createGame } from './survival.js';
import { ACTION_CONFIRM, ACTION_EAT, ACTION_PAUSE, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const game = createGame(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

// Handle for automated play-testing (screenshots and the test driver read state through it).
window.__emberfall = { game };

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best run then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, game);
  let painted = 0;
  function paint() {
    renderer.draw(game.state, scene.screen, scene.best, 12);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, (x, y) => {
    const logical = renderer.toLogical(x, y);
    renderer.setMouse(logical.x, logical.y, true);
  });
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let swingQueued = false;
  let eatQueued = false;
  let placeQueued = null;

  window.addEventListener('keydown', () => audio.unlock());
  window.addEventListener('pointerdown', () => audio.unlock());

  // Screen readers (and anyone watching the page's text) hear the screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    game.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('You wash up on Emberfall Isle. Gather wood, stone and berries before dark.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (game.state.day > best) {
      best = game.state.day;
      saveBest(best);
    }
    announce(`The island wins. You survived ${game.state.day} days. Score ${game.state.score}.`);
  }

  /** Turn this frame's clicks and keys into the input one simulation step eats. */
  function buildStepInput() {
    const move = input.move();
    const mouse = input.mouse();
    const mouseActive = performance.now() - mouse.movedAt < 2000;
    const logicalMouse = renderer.toLogical(mouse.x, mouse.y);
    const worldMouse = renderer.screenToWorld(logicalMouse.x, logicalMouse.y);
    const state = game.state;

    // A click with a recipe chosen places the building; a click elsewhere swings the
    // hatchet toward it; holding the button on a nearby node gathers from it.
    let place = null;
    let swing = swingQueued;
    if (placeQueued !== null) {
      place = placeQueued;
      placeQueued = null;
    }
    let gather = input.gather();
    if (input.pointerHeld() && state.buildSelected < 0) {
      const target = state.player.gatherTarget;
      if (target && Math.hypot(worldMouse.x - target.x, worldMouse.y - target.y) < 70) gather = true;
    }

    const stepInput = {
      moveX: move.x, moveY: move.y,
      gather, swing, eat: eatQueued,
      select: input.takeSelected(),
      place: place !== null,
      placeX: place ? place.x : 0,
      placeY: place ? place.y : 0,
      mouseActive, faceX: worldMouse.x, faceY: worldMouse.y,
    };
    swingQueued = false;
    eatQueued = false;
    return stepInput;
  }

  function handleActions() {
    const actions = input.takeActions();
    const clicked = input.takePlaced();
    if (clicked !== null) {
      const logical = renderer.toLogical(clicked.x, clicked.y);
      const world = renderer.screenToWorld(logical.x, logical.y);
      if (screen === SCREEN_TITLE || screen === SCREEN_OVER) {
        startGame();
        return;
      }
      if (screen === SCREEN_PLAY) {
        if (game.state.buildSelected >= 0) placeQueued = world;
        else swingQueued = true;
      }
    }
    if (actions & ACTION_CONFIRM) {
      if (screen === SCREEN_TITLE || screen === SCREEN_OVER) startGame();
      else if (screen === SCREEN_PLAY) swingQueued = true;
      else if (screen === SCREEN_PAUSED) screen = SCREEN_PLAY;
    }
    if (actions & ACTION_PAUSE) {
      if (screen === SCREEN_PLAY) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
    }
    if (actions & ACTION_EAT && screen === SCREEN_PLAY) eatQueued = true;
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      // The title screen's backdrop: the island lives, nothing can hurt you yet.
      const events = game.step(STEP, {
        moveX: 0, moveY: 0, gather: false, swing: false, eat: false,
        select: null, place: false, placeX: 0, placeY: 0,
        mouseActive: false, faceX: 0, faceY: 0,
      }, true);
      for (const event of events) audio.play(event);
      return;
    }
    const events = game.step(STEP, buildStepInput());
    for (const event of events) audio.play(event);
    if (game.state.over) endGame();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(game.state, screen, best, now / 1000);
  }

  // Leaving the tab pauses a running game rather than letting hunger drain unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Emberfall Isle. Press Space or click to land.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
