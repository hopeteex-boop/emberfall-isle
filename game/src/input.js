// Keyboard and pointer input. Held keys steer; one-shot presses (start, pause, eat, swing,
// build recipes) are queued as bit flags and taken once by the loop, so a press between two
// frames is never lost and never counted twice. The pointer gives the world position the
// player faces and where a building is placed.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_EAT = 4;
export const ACTION_SWING = 8;

const MOVE = {
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0],
  ArrowUp: [0, -1], KeyW: [0, -1],
  ArrowDown: [0, 1], KeyS: [0, 1],
};
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const GATHER = new Set(['KeyE']);

export function createInput(canvas, onPointer) {
  const held = new Set();
  let actions = 0;
  let gatherHeld = false;
  let mouse = { x: 0, y: 0, active: false, movedAt: 0 };
  let selected = null;
  let placed = null;
  let pointerHeld = false;

  window.addEventListener('keydown', (event) => {
    if (MOVE[event.code]) {
      held.add(event.code);
      event.preventDefault();
      return;
    }
    if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
      event.preventDefault();
      return;
    }
    if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
      event.preventDefault();
      return;
    }
    if (GATHER.has(event.code)) {
      gatherHeld = true;
      event.preventDefault();
      return;
    }
    if (event.code === 'KeyQ' && !event.repeat) actions |= ACTION_EAT;
    else if (event.code === 'Digit1' && !event.repeat) selected = 0;
    else if (event.code === 'Digit2' && !event.repeat) selected = 1;
    else if (event.code === 'Digit3' && !event.repeat) selected = 2;
  });
  window.addEventListener('keyup', (event) => {
    held.delete(event.code);
    if (GATHER.has(event.code)) gatherHeld = false;
  });
  window.addEventListener('blur', () => {
    held.clear();
    gatherHeld = false;
  });

  canvas.addEventListener('pointermove', (event) => {
    const rect = canvas.getBoundingClientRect();
    mouse = { x: event.clientX - rect.left, y: event.clientY - rect.top, active: true, movedAt: performance.now() };
    onPointer(mouse.x, mouse.y);
  });
  canvas.addEventListener('pointerdown', (event) => {
    const rect = canvas.getBoundingClientRect();
    mouse = { x: event.clientX - rect.left, y: event.clientY - rect.top, active: true, movedAt: performance.now() };
    onPointer(mouse.x, mouse.y);
    if (event.button === 0) {
      pointerHeld = true;
      placed = { x: mouse.x, y: mouse.y };
    }
  });
  window.addEventListener('pointerup', (event) => {
    if (event.button === 0) pointerHeld = false;
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    /** Normalised steering from the held movement keys. */
    move() {
      let x = 0;
      let y = 0;
      for (const code of held) {
        const [dx, dy] = MOVE[code];
        x += dx;
        y += dy;
      }
      return { x, y };
    },
    gather() { return gatherHeld; },
    mouse() { return mouse; },
    pointerHeld() { return pointerHeld; },
    /** A build recipe picked since the last call (0, 1, 2), or null. */
    takeSelected() {
      const value = selected;
      selected = null;
      return value;
    },
    /** A click since the last call, in canvas pixels, or null. */
    takePlaced() {
      const value = placed;
      placed = null;
      return value;
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
