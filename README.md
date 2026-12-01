# Emberfall Isle — Survive the Island

A complete original 2D survival game, built for the make.fun
`best-survival-game-20261130-2200` bounty. No libraries, no network requests, no
external assets: every pixel is drawn in code on a canvas, every sound is a WebAudio
oscillator.

## The game

You wash up on Emberfall Isle with nothing but a hatchet. The island is procedurally
generated — pines for wood, boulders for stone, berry bushes for food — and the clock
never stops: a full day/night cycle turns every 150 seconds, rain comes and goes,
and when night falls the wolves come out of the pines.

- **Gather** — walk up to a tree, rock or bush and hold `E` (or hold the mouse on it).
  Trees give 3 wood, rocks give stone, bushes give berries and regrow.
- **Eat** — `Q` eats a berry: +28 hunger, a little health. Hunger drains all the time,
  faster in the rain; starving drains health.
- **Build** — `1` campfire (5 wood + 3 stone), `2` shelter (8 wood), `3` spike wall
  (4 wood). Click near yourself to place it. A campfire's light slows wolves and heals
  you; a shelter heals you; spike walls hurt wolves that blunder into them.
- **Fight** — `Space` or click swings the hatchet. Wolves chase you at night, bite for
  6 damage, and take 3 hits to drive off.
- **Survive** — score grows with every second, everything gathered, everything built,
  every wolf driven off and every dawn you live to see. Game over when your health
  reaches zero; press `Space` to wash up again.

## Controls

| Key | Action |
| --- | ------ |
| `WASD` / arrows | Move |
| `E` (hold) or mouse hold on a node | Gather |
| `Space` or click | Swing the hatchet |
| `Q` | Eat a berry |
| `1` / `2` / `3` then click | Build campfire / shelter / spike wall |
| `P` / `Esc` | Pause |

## Play it

```sh
node serve.ts
# open http://localhost:8080
```

## Screenshots

The four screenshots in `screenshots/` are real renders of the game's own code,
staged deterministically with `?shot=` (`cover`, `day`, `build`, `combat`) and a fixed
seed — each one plays the real rules forward with a simple autopilot.

## Files

- `game/index.html`, `game/styles.css` — the page
- `game/src/main.js` — boot, the fixed-step loop, title / play / pause / game-over
- `game/src/survival.js` — the rules: hunger, health, gathering, crafting, day/night, wolves
- `game/src/island.js` — procedural island generation (trees, rocks, bushes, beach)
- `game/src/render.js` — all drawing: island, characters, firelight, HUD
- `game/src/input.js` — keyboard and pointer input
- `game/src/audio.js` — WebAudio sound effects, synthesised live
- `game/src/config.js` — every tuning number and colour
- `game/src/random.js` — seeded RNG (mulberry32)
- `game/src/shots.js` — the deterministic screenshot scenes and their autopilot

## License

MIT — see `LICENSE`.
