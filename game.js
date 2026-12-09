'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

// Paletas por tema (índice = tipo de pieza: I, O, T, S, Z, J, L, Tuerca)
const THEMES = {
  dark: {
    bg: '#1a1a25',
    grid: '#2a2a3a',
    colors: [null, '#4dd0e1', '#ffd54f', '#ba68c8', '#81c784', '#e57373', '#90caf9', '#ffb74d', '#b0bec5'],
    shine: 'rgba(255,255,255,0.25)',
    shade: 'rgba(0,0,0,0.3)',
  },
  light: {
    bg: '#ffffff',
    grid: '#d6d9e8',
    colors: [null, '#00acc1', '#f9a825', '#8e24aa', '#43a047', '#e53935', '#1e66d0', '#ef6c00', '#607d8b'],
    shine: 'rgba(255,255,255,0.5)',
    shade: 'rgba(0,0,0,0.22)',
  },
};
let palette = THEMES.dark;

const PIECES = [
  null,
  [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]], // I
  [[2,2],[2,2]],                               // O
  [[0,3,0],[3,3,3],[0,0,0]],                  // T
  [[0,4,4],[4,4,0],[0,0,0]],                  // S
  [[5,5,0],[0,5,5],[0,0,0]],                  // Z
  [[6,0,0],[6,6,6],[0,0,0]],                  // J
  [[0,0,7],[7,7,7],[0,0,0]],                  // L
  [[8,8,8],[8,0,8],[8,8,8]],                  // Tuerca (3×3 hueca, reto)
];

const NUT_TYPE = 8;
const NUT_CHANCE = 0.08; // ~1 de cada 12 piezas

const LINE_SCORES = [0, 100, 300, 500, 800];

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('next-canvas');
const nextCtx = nextCanvas.getContext('2d');
const scoreEl = document.getElementById('score');
const linesEl = document.getElementById('lines');
const levelEl = document.getElementById('level');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayScore = document.getElementById('overlay-score');
const restartBtn = document.getElementById('restart-btn');
const themeBtn = document.getElementById('theme-toggle');
const pauseMenu = document.getElementById('pause-menu');
const pmResume = document.getElementById('pm-resume');
const pmRestart = document.getElementById('pm-restart');
const pmControls = document.getElementById('pm-controls');
const pmControlsList = document.getElementById('pm-controls-list');
const pmLevel = document.getElementById('pm-level');
const pmItems = [pmResume, pmRestart, pmControls, pmLevel];

const THEME_KEY = 'tetris-theme';
const START_LEVEL_KEY = 'tetris-start-level';
const MAX_START_LEVEL = 10;
const RESUME_LOCK_MS = 200; // ignora controles justo al reanudar

// Teclas pulsadas con el menú abierto: se ignoran hasta su keyup (evita autorepetición al reanudar)
const heldKeys = new Set();
let inputLockUntil = 0;

function clampLevel(n) {
  return Math.min(MAX_START_LEVEL, Math.max(1, Math.floor(n) || 1));
}

function loadStartLevel() {
  try { return clampLevel(Number(localStorage.getItem(START_LEVEL_KEY))); }
  catch { return 1; }
}

let startLevel = loadStartLevel(); // preferencia para la próxima partida

function setStartLevel(n) {
  startLevel = clampLevel(n);
  pmLevel.value = String(startLevel);
  try { localStorage.setItem(START_LEVEL_KEY, String(startLevel)); } catch {}
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const light = theme === 'light';
  themeBtn.setAttribute('aria-label', light ? 'Cambiar a modo oscuro' : 'Cambiar a modo claro');
  themeBtn.setAttribute('aria-pressed', String(light));
  palette = THEMES[light ? 'light' : 'dark'];
  if (current) { draw(); drawNext(); }
}

function loadTheme() {
  try { return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark'; }
  catch { return 'dark'; }
}

let board, current, next, score, lines, level, gameStartLevel, paused, gameOver, lastTime, dropAccum, dropInterval, animId;

function createBoard() {
  return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
}

function randomPiece() {
  const type = Math.random() < NUT_CHANCE ? NUT_TYPE : Math.floor(Math.random() * 7) + 1;
  const shape = PIECES[type].map(row => [...row]);
  return { type, shape, x: Math.floor(COLS / 2) - Math.floor(shape[0].length / 2), y: 0 };
}

function collide(shape, ox, oy) {
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const nx = ox + c;
      const ny = oy + r;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ny >= 0 && board[ny][nx]) return true;
    }
  }
  return false;
}

function rotateCW(shape) {
  const rows = shape.length, cols = shape[0].length;
  const result = Array.from({ length: cols }, () => new Array(rows).fill(0));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      result[c][rows - 1 - r] = shape[r][c];
  return result;
}

function tryRotate() {
  const rotated = rotateCW(current.shape);
  const kicks = [0, -1, 1, -2, 2];
  for (const kick of kicks) {
    if (!collide(rotated, current.x + kick, current.y)) {
      current.shape = rotated;
      current.x += kick;
      return;
    }
  }
}

function merge() {
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        board[current.y + r][current.x + c] = current.shape[r][c];
}

function clearLines() {
  let cleared = 0;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r].every(v => v !== 0)) {
      board.splice(r, 1);
      board.unshift(new Array(COLS).fill(0));
      cleared++;
      r++;
    }
  }
  if (cleared) {
    lines += cleared;
    score += (LINE_SCORES[cleared] || 0) * level;
    level = Math.max(gameStartLevel, Math.floor(lines / 10) + 1);
    dropInterval = Math.max(100, 1000 - (level - 1) * 90);
    updateHUD();
  }
}

function ghostY() {
  let gy = current.y;
  while (!collide(current.shape, current.x, gy + 1)) gy++;
  return gy;
}

function hardDrop() {
  const gy = ghostY();
  score += (gy - current.y) * 2;
  current.y = gy;
  lockPiece();
}

function softDrop() {
  if (!collide(current.shape, current.x, current.y + 1)) {
    current.y++;
    score += 1;
    updateHUD();
  } else {
    lockPiece();
  }
}

function lockPiece() {
  merge();
  clearLines();
  spawn();
}

function spawn() {
  current = next;
  next = randomPiece();
  if (collide(current.shape, current.x, current.y)) {
    endGame();
  }
  drawNext();
}

function updateHUD() {
  scoreEl.textContent = score.toLocaleString();
  linesEl.textContent = lines;
  levelEl.textContent = level;
}

function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  const px = x * size + 1, py = y * size + 1, s = size - 2;
  context.globalAlpha = alpha ?? 1;
  context.fillStyle = palette.colors[colorIndex];
  context.fillRect(px, py, s, s);
  // bisel: luz arriba/izquierda, sombra abajo/derecha
  context.fillStyle = palette.shine;
  context.fillRect(px, py, s, 3);
  context.fillRect(px, py, 3, s);
  context.fillStyle = palette.shade;
  context.fillRect(px, py + s - 3, s, 3);
  context.fillRect(px + s - 3, py, 3, s);
  context.globalAlpha = 1;
}

function drawGrid() {
  ctx.strokeStyle = palette.grid;
  ctx.lineWidth = 0.5;
  for (let c = 1; c < COLS; c++) {
    ctx.beginPath();
    ctx.moveTo(c * BLOCK, 0);
    ctx.lineTo(c * BLOCK, ROWS * BLOCK);
    ctx.stroke();
  }
  for (let r = 1; r < ROWS; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * BLOCK);
    ctx.lineTo(COLS * BLOCK, r * BLOCK);
    ctx.stroke();
  }
}

function draw() {
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  drawGrid();

  // board
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      drawBlock(ctx, c, r, board[r][c], BLOCK);

  // ghost
  const gy = ghostY();
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        drawBlock(ctx, current.x + c, gy + r, current.shape[r][c], BLOCK, 0.2);

  // current piece
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      drawBlock(ctx, current.x + c, current.y + r, current.shape[r][c], BLOCK);
}

function drawNext() {
  const NB = 30;
  nextCtx.fillStyle = palette.bg;
  nextCtx.fillRect(0, 0, nextCanvas.width, nextCanvas.height);
  const shape = next.shape;
  const offX = Math.floor((4 - shape[0].length) / 2);
  const offY = Math.floor((4 - shape.length) / 2);
  for (let r = 0; r < shape.length; r++)
    for (let c = 0; c < shape[r].length; c++)
      drawBlock(nextCtx, offX + c, offY + r, shape[r][c], NB);
}

function endGame() {
  gameOver = true;
  cancelAnimationFrame(animId);
  overlayTitle.textContent = 'GAME OVER';
  overlayScore.textContent = `Puntuación: ${score.toLocaleString()}`;
  overlay.classList.remove('hidden');
}

function showPauseMenu() {
  pmLevel.value = String(startLevel);
  pauseMenu.classList.remove('hidden');
  pmResume.focus();
}

function hidePauseMenu() {
  // quita el foco de cualquier botón (menú o tema) para que Enter/Espacio no lo activen jugando
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  pauseMenu.classList.add('hidden');
}

function togglePause() {
  if (gameOver) return;
  paused = !paused;
  if (!paused) {
    hidePauseMenu();
    inputLockUntil = performance.now() + RESUME_LOCK_MS;
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    showPauseMenu();
  }
}

function toggleControlsList() {
  const open = pmControlsList.hidden;
  pmControlsList.hidden = !open;
  pmControls.setAttribute('aria-expanded', String(open));
  pmControls.textContent = open ? 'Ocultar controles' : 'Ver controles';
}

// Teclado dentro del menú de pausa: ↑/↓ mueven el foco, ←/→ cambian el nivel, P/Esc reanudan.
// Enter/Espacio sobre un botón los activa de forma nativa.
function handleMenuKey(e) {
  heldKeys.add(e.code);
  if (e.code === 'KeyP' || e.code === 'Escape') {
    e.preventDefault();
    if (!e.repeat) togglePause();
    return;
  }
  if (e.altKey) return; // p. ej. Alt+↓ abre el desplegable nativo del selector
  const idx = pmItems.indexOf(document.activeElement);
  switch (e.code) {
    case 'Tab': // mantiene el foco dentro del menú
    case 'ArrowDown':
    case 'ArrowUp': {
      e.preventDefault();
      if (e.repeat && e.code !== 'Tab') return; // tecla mantenida desde antes de pausar
      const dir = e.code === 'ArrowDown' || (e.code === 'Tab' && !e.shiftKey) ? 1 : -1;
      const n = pmItems.length;
      const target = idx < 0 ? (dir > 0 ? 0 : n - 1) : (idx + dir + n) % n;
      pmItems[target].focus();
      break;
    }
    case 'ArrowLeft':
    case 'ArrowRight':
      if (document.activeElement === pmLevel) {
        e.preventDefault();
        if (!e.repeat) setStartLevel(startLevel + (e.code === 'ArrowRight' ? 1 : -1));
      }
      break;
    case 'Enter':
      if (idx < 0) { e.preventDefault(); pmResume.focus(); }
      break;
    case 'Space':
      if (!(document.activeElement instanceof HTMLButtonElement)) e.preventDefault();
      break;
  }
}

function isFormField(el) {
  return el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement;
}

function loop(ts) {
  if (gameOver || paused) return; // descarta frames obsoletos
  const dt = ts - lastTime;
  lastTime = ts;
  dropAccum += dt;
  if (dropAccum >= dropInterval) {
    dropAccum = 0;
    if (!collide(current.shape, current.x, current.y + 1)) {
      current.y++;
    } else {
      lockPiece();
    }
  }
  draw();
  if (gameOver) return; // endGame() canceló el bucle: no volver a programarlo
  animId = requestAnimationFrame(loop);
}

function init() {
  board = createBoard();
  score = 0;
  lines = 0;
  gameStartLevel = startLevel;
  level = gameStartLevel;
  paused = false;
  gameOver = false;
  dropInterval = Math.max(100, 1000 - (level - 1) * 90);
  dropAccum = 0;
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  hidePauseMenu();
  inputLockUntil = performance.now() + RESUME_LOCK_MS;
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey) return; // atajos del navegador (Ctrl+P = imprimir…)
  if (paused) { handleMenuKey(e); return; }
  if (e.code === 'KeyP' || e.code === 'Escape') {
    if (!e.repeat && !heldKeys.has(e.code)) togglePause(); // togglePause() ignora el game over
    return;
  }
  if (gameOver || isFormField(e.target)) return;
  if (heldKeys.has(e.code) || performance.now() < inputLockUntil) {
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    return;
  }
  switch (e.code) {
    case 'ArrowLeft':
      if (!collide(current.shape, current.x - 1, current.y)) current.x--;
      break;
    case 'ArrowRight':
      if (!collide(current.shape, current.x + 1, current.y)) current.x++;
      break;
    case 'ArrowDown':
      softDrop();
      break;
    case 'ArrowUp':
    case 'KeyX':
      tryRotate();
      break;
    case 'Space':
      e.preventDefault();
      hardDrop();
      break;
  }
  updateHUD();
});

document.addEventListener('keyup', e => heldKeys.delete(e.code));
window.addEventListener('blur', () => heldKeys.clear()); // los keyup se pierden sin foco
document.addEventListener('visibilitychange', () => heldKeys.clear());

restartBtn.addEventListener('click', init);

pmResume.addEventListener('click', () => { if (paused) togglePause(); });
pmRestart.addEventListener('click', () => { pmRestart.blur(); init(); });
pmControls.addEventListener('click', toggleControlsList);
pmLevel.addEventListener('change', () => setStartLevel(Number(pmLevel.value)));
pmLevel.value = String(startLevel);

themeBtn.addEventListener('click', () => {
  const theme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  applyTheme(theme);
  try { localStorage.setItem(THEME_KEY, theme); } catch {}
  themeBtn.blur(); // evita que Espacio (caída) reactive el botón
});

applyTheme(loadTheme());

init();
