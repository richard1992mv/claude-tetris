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
const startScreen = document.getElementById('start-screen');
const startTableBody = document.querySelector('#start-table tbody');
const startBestsEl = document.getElementById('start-bests');
const playBtn = document.getElementById('play-btn');
const resetRecordsBtn = document.getElementById('reset-records-btn');
const gameoverRecords = document.getElementById('gameover-records');
const gameStatsEl = document.getElementById('game-stats');
const newRecordEl = document.getElementById('new-record');
const nameForm = document.getElementById('name-form');
const nameInput = document.getElementById('player-name');
const gameoverTable = document.getElementById('gameover-table');
const gameoverTableBody = gameoverTable.querySelector('tbody');
const gameoverBestsEl = document.getElementById('gameover-bests');
const menuBtn = document.getElementById('menu-btn');

const THEME_KEY = 'tetris-theme';

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const light = theme === 'light';
  themeBtn.setAttribute('aria-label', light ? 'Cambiar a modo oscuro' : 'Cambiar a modo claro');
  themeBtn.setAttribute('aria-pressed', String(light));
  palette = THEMES[light ? 'light' : 'dark'];
  if (current) { draw(); drawNext(); } else drawEmpty();
}

function loadTheme() {
  try { return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark'; }
  catch { return 'dark'; }
}

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId;
let combo, maxCombo;      // combo = piezas consecutivas que limpian ≥1 línea
let pendingRecord = false; // la puntuación entra en el top y falta guardar el nombre

// ---- Récords (localStorage) ----
const RECORDS_KEY = 'tetris-records';
const MAX_RECORDS = 5;
const NAME_MAX = 12;
const DEFAULT_NAME = 'Jugador';
const NAME_FOCUS_DELAY = 500; // ms

function toCount(v) {
  return Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0;
}

function loadRecords() {
  const empty = { top: [], bestCombo: 0, maxLines: 0 };
  let data;
  try { data = JSON.parse(localStorage.getItem(RECORDS_KEY)); }
  catch { return empty; }
  if (!data || typeof data !== 'object') return empty;
  const top = (Array.isArray(data.top) ? data.top : [])
    .filter(e => e && typeof e === 'object' && Number.isFinite(e.score))
    .map(e => ({
      name: (typeof e.name === 'string' && e.name.trim() ? e.name.trim() : DEFAULT_NAME).slice(0, NAME_MAX),
      score: toCount(e.score),
      lines: toCount(e.lines),
      date: typeof e.date === 'string' ? e.date : '',
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_RECORDS);
  return { top, bestCombo: toCount(data.bestCombo), maxLines: toCount(data.maxLines) };
}

function saveRecords() {
  try { localStorage.setItem(RECORDS_KEY, JSON.stringify(records)); } catch {}
}

let records = loadRecords();

function qualifiesForTop(s) {
  if (s <= 0) return false;
  return records.top.length < MAX_RECORDS || s > records.top[records.top.length - 1].score;
}

function formatDate(iso) {
  const d = new Date(iso);
  return isNaN(d) ? '' : d.toLocaleDateString('es-ES');
}

// Pinta la tabla con textContent (nunca innerHTML con datos del usuario)
function renderRecordsTable(tbody, highlightIndex) {
  tbody.replaceChildren();
  if (!records.top.length) {
    const td = tbody.insertRow().insertCell();
    td.colSpan = 5;
    td.className = 'empty';
    td.textContent = 'Sin récords todavía';
    return;
  }
  records.top.forEach((e, i) => {
    const tr = tbody.insertRow();
    if (i === highlightIndex) tr.className = 'highlight';
    const cells = [[i + 1, 'num'], [e.name, ''], [e.score.toLocaleString(), 'num'], [e.lines, 'num'], [formatDate(e.date), 'date']];
    for (const [text, cls] of cells) {
      const td = tr.insertCell();
      td.textContent = text;
      if (cls) td.className = cls;
    }
  });
}

function bestsText() {
  return `Mejor combo: ${records.bestCombo} · Líneas máximas: ${records.maxLines}`;
}

function showStartScreen() {
  overlay.classList.add('hidden');
  records = loadRecords();
  renderRecordsTable(startTableBody, -1);
  startBestsEl.textContent = bestsText();
  startScreen.classList.remove('hidden');
}

function savePendingRecord() {
  if (!pendingRecord) return;
  pendingRecord = false;
  records = loadRecords(); // relee por si otra pestaña guardó récords
  const name = nameInput.value.trim().slice(0, NAME_MAX) || DEFAULT_NAME;
  const entry = { name, score, lines, date: new Date().toISOString() };
  records.top.push(entry);
  records.top.sort((a, b) => b.score - a.score);
  records.top = records.top.slice(0, MAX_RECORDS);
  saveRecords();
  const idx = records.top.indexOf(entry);
  nameForm.classList.add('hidden');
  newRecordEl.classList.toggle('hidden', idx !== 0);
  renderRecordsTable(gameoverTableBody, idx);
  gameoverTable.classList.remove('hidden');
}

function showGameOverRecords() {
  records = loadRecords();
  records.bestCombo = Math.max(records.bestCombo, maxCombo);
  records.maxLines = Math.max(records.maxLines, lines);
  saveRecords();
  gameStatsEl.textContent = `Líneas: ${lines} · Combo máx.: ${maxCombo}`;
  gameoverBestsEl.textContent = bestsText();
  newRecordEl.classList.add('hidden');
  pendingRecord = qualifiesForTop(score);
  nameForm.classList.toggle('hidden', !pendingRecord);
  gameoverTable.classList.toggle('hidden', pendingRecord);
  if (!pendingRecord) renderRecordsTable(gameoverTableBody, -1);
  gameoverRecords.classList.remove('hidden');
  menuBtn.classList.remove('hidden');
}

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
  combo = cleared ? combo + 1 : 0;
  maxCombo = Math.max(maxCombo, combo);
  if (cleared) {
    lines += cleared;
    score += (LINE_SCORES[cleared] || 0) * level;
    level = Math.floor(lines / 10) + 1;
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

// Tablero vacío para la pantalla de inicio (antes de la primera partida)
function drawEmpty() {
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  drawGrid();
  nextCtx.fillStyle = palette.bg;
  nextCtx.fillRect(0, 0, nextCanvas.width, nextCanvas.height);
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
  showGameOverRecords();
  overlay.classList.remove('hidden');
  // Foco diferido: las teclas de juego aún pulsadas no deben escribirse en el nombre
  if (pendingRecord) setTimeout(() => {
    if (pendingRecord && gameOver) { nameInput.focus(); nameInput.select(); }
  }, NAME_FOCUS_DELAY);
}

function togglePause() {
  if (gameOver) return;
  paused = !paused;
  if (!paused) {
    overlay.classList.add('hidden');
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    overlayTitle.textContent = 'PAUSA';
    overlayScore.textContent = '';
    overlay.classList.remove('hidden');
  }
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
  savePendingRecord(); // no perder el récord si se reinicia sin pulsar Guardar
  if (document.activeElement) document.activeElement.blur(); // evita que Espacio reactive el botón
  startScreen.classList.add('hidden');
  gameoverRecords.classList.add('hidden');
  menuBtn.classList.add('hidden');
  combo = 0;
  maxCombo = 0;
  board = createBoard();
  score = 0;
  lines = 0;
  level = 1;
  paused = false;
  gameOver = false;
  dropInterval = 1000;
  dropAccum = 0;
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
  if (e.target.closest && e.target.closest('input, select, textarea')) return; // escribir el nombre no mueve piezas
  if (!startScreen.classList.contains('hidden')) return; // partida aún no iniciada
  if (e.code === 'KeyP') { togglePause(); return; }
  if (paused || gameOver) return;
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

restartBtn.addEventListener('click', init);
playBtn.addEventListener('click', init);

menuBtn.addEventListener('click', () => {
  savePendingRecord();
  menuBtn.blur();
  showStartScreen();
});

nameForm.addEventListener('submit', e => {
  e.preventDefault();
  savePendingRecord();
  nameInput.blur();
});

resetRecordsBtn.addEventListener('click', () => {
  resetRecordsBtn.blur();
  if (!confirm('¿Seguro que quieres borrar todos los récords? Esta acción no se puede deshacer.')) return;
  records = { top: [], bestCombo: 0, maxLines: 0 };
  try { localStorage.removeItem(RECORDS_KEY); } catch {}
  showStartScreen();
});

themeBtn.addEventListener('click', () => {
  const theme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  applyTheme(theme);
  try { localStorage.setItem(THEME_KEY, theme); } catch {}
  themeBtn.blur(); // evita que Espacio (caída) reactive el botón
});

applyTheme(loadTheme());

showStartScreen(); // la partida empieza al pulsar «Jugar»
