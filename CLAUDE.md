# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

Vanilla JS Tetris on HTML5 Canvas. No dependencies, no `package.json`, no build step, no tests, no linter. UI text and README are in Spanish; keep user-facing strings in Spanish.

## Running

Open `index.html` directly, or serve the folder statically (preferred):

```bash
python -m http.server 8000   # then http://localhost:8000
npx serve .
```

Verification is manual in the browser.

## Architecture

Three files: `index.html` (DOM + two canvases + overlay), `style.css` (dark theme), `game.js` (all logic, single script, global mutable state, no modules).

Key points in `game.js` that span multiple functions:

- **Board model**: `board` is a `ROWS × COLS` matrix; `0` = empty, `1–8` = piece type, which doubles as the index into `palette.colors`. Type 8 is the hollow 3×3 "Tuerca" (challenge piece), spawned by `randomPiece()` with probability `NUT_CHANCE`; the other 7 are uniform. Piece matrices in `PIECES` store their own type number in filled cells, so `merge()` copies the value straight into the board.
- **State** lives in top-level `let` variables (`board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId`), reset by `init()`. `init()` is also the restart handler.
- **Piece lifecycle**: `spawn()` promotes `next` to `current` and triggers `endGame()` if it collides on spawn. Any landing path (gravity in `loop`, `softDrop`, `hardDrop`) goes through `lockPiece()` → `merge()` → `clearLines()` → `spawn()`.
- **Movement validity**: everything uses `collide(shape, x, y)`; cells with `y < 0` are allowed (above the board). `tryRotate()` tries kicks `[0, -1, 1, -2, 2]` columns.
- **Timing**: `loop()` runs on `requestAnimationFrame`, accumulates `dt` into `dropAccum`, drops one row when `≥ dropInterval`. Pause/game over cancel `animId`; unpausing resets `lastTime` and calls `loop` directly.
- **Scoring/level**: `LINE_SCORES[cleared] * level`; hard drop +2/cell, soft drop +1/row. `level = floor(lines/10) + 1`; `dropInterval = max(100, 1000 - (level-1)*90)`. Both recomputed only inside `clearLines()`.
- **Rendering**: `draw()` redraws everything each frame (grid, board, ghost at alpha 0.2 via `ghostY()`, current piece). `drawNext()` renders only on spawn into the 120×120 `#next-canvas` (4 cells × 30 px).

## Coupling to watch

- `COLS × BLOCK` and `ROWS × BLOCK` must match the `<canvas id="board">` `width`/`height` in `index.html` (currently 300×600).
- DOM element IDs (`board`, `next-canvas`, `score`, `lines`, `level`, `overlay`, `overlay-title`, `overlay-score`, `restart-btn`, `theme-toggle`, `skin-select`) are looked up at script load; `game.js` is loaded at the end of `<body>`.

- **Theming / skins**: page colors live in CSS variables (`:root` = dark, `[data-theme="light"]` = light). Canvas look lives in `SKINS` in `game.js` (`retro`, `neon`, `pastel`, `pixel`), each `{ name, palettes: { dark, light }, draw(context, px, py, s, color) }`; palettes hold `bg`, `grid`, `colors[0..8]` plus skin-specific extras (`shine/shade`, `highlight/edge`, `light/dark/dither`). Skin and light/dark theme are orthogonal: `palette = SKINS[currentSkin].palettes[currentTheme]`, set by `updatePalette()`, which also redraws both canvases. `drawBlock()` keeps its signature, sets `globalAlpha` (ghost = 0.2) and delegates to the skin's `draw`; a skin's `draw` must not leak context state (Neon wraps `shadowBlur` in `save()/restore()`). `applyTheme()` persists in `localStorage` `tetris-theme`; `applySkin()` validates against `SKINS` keys (fallback `retro`) and persists in `tetris-skin`. `#skin-select` options are generated from `SKINS`; it blurs on change, and the keydown handler ignores events whose target is a `select`/`input`.

## CI (GitHub Actions)

All workflows use `anthropics/claude-code-action@v1` with the `CLAUDE_CODE_OAUTH_TOKEN` secret.

- `claude.yml`: responds to `@claude` mentions in issues/PRs.
- `claude-code-review.yml`: reviews every PR.
- `claude-issue-triage.yml`: on issue opened / title-or-body edited, applies labels (type + `area:*` + `priority:*`, `needs-triage` if info is missing) and posts/updates a single "Diagnóstico automático" comment. The `area:*`/`priority:*`/`needs-triage` labels are created idempotently by the workflow itself.

