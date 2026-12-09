'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

// Trazado de rectángulo redondeado (con respaldo si no existe ctx.roundRect)
function roundRectPath(context, x, y, w, h, r) {
  context.beginPath();
  if (context.roundRect) { context.roundRect(x, y, w, h, r); return; }
  context.moveTo(x + r, y);
  context.arcTo(x + w, y, x + w, y + h, r);
  context.arcTo(x + w, y + h, x, y + h, r);
  context.arcTo(x, y + h, x, y, r);
  context.arcTo(x, y, x + w, y, r);
  context.closePath();
}

// Skins: cada una define paletas por tema (índice de colors = tipo de pieza:
// I, O, T, S, Z, J, L, Tuerca) y su propia función de dibujo de bloque.
// draw(context, px, py, s, color) recibe la celda ya en píxeles; globalAlpha lo fija drawBlock.
const SKINS = {
  retro: {
    name: 'Retro',
    palettes: {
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
    },
    draw(context, px, py, s, color) {
      context.fillStyle = color;
      context.fillRect(px, py, s, s);
      // bisel: luz arriba/izquierda, sombra abajo/derecha
      context.fillStyle = palette.shine;
      context.fillRect(px, py, s, 3);
      context.fillRect(px, py, 3, s);
      context.fillStyle = palette.shade;
      context.fillRect(px, py + s - 3, s, 3);
      context.fillRect(px + s - 3, py, 3, s);
    },
  },

  neon: {
    name: 'Neón',
    palettes: {
      // fondo negro en ambos temas
      dark: {
        bg: '#000000',
        grid: '#10101c',
        colors: [null, '#00f0ff', '#fff200', '#e040fb', '#39ff14', '#ff1744', '#2979ff', '#ff9100', '#e0e0ff'],
      },
      light: {
        bg: '#000000',
        grid: '#14142a',
        colors: [null, '#00f0ff', '#fff200', '#e040fb', '#39ff14', '#ff1744', '#2979ff', '#ff9100', '#e0e0ff'],
      },
    },
    draw(context, px, py, s, color) {
      const a = context.globalAlpha;
      context.save();
      context.shadowColor = color;
      context.shadowBlur = a < 1 ? 0 : Math.round(s * 0.45); // el fantasma no brilla
      // interior translúcido + borde brillante
      context.globalAlpha = a * 0.25;
      context.fillStyle = color;
      context.fillRect(px + 2, py + 2, s - 4, s - 4);
      context.globalAlpha = a;
      context.strokeStyle = color;
      context.lineWidth = 2;
      context.strokeRect(px + 2, py + 2, s - 4, s - 4);
      // núcleo brillante
      context.shadowBlur = 0;
      context.globalAlpha = a * 0.8;
      context.fillRect(px + s / 2 - 2, py + s / 2 - 2, 4, 4);
      context.restore();
    },
  },

  pastel: {
    name: 'Pastel',
    palettes: {
      dark: {
        bg: '#25222f',
        grid: '#332f40',
        colors: [null, '#a0e7e5', '#fff1a8', '#d7b8f3', '#b4f8c8', '#ffaeae', '#aec6ff', '#ffd3a5', '#d9d4e7'],
        highlight: 'rgba(255,255,255,0.45)',
        edge: 'rgba(0,0,0,0.12)',
      },
      light: {
        bg: '#fdf8f3',
        grid: '#efe6dc',
        colors: [null, '#8fd8d6', '#f7e08a', '#c9a6ec', '#9ee6b2', '#f7a1a1', '#9db8f5', '#f8c189', '#c5bfd6'],
        highlight: 'rgba(255,255,255,0.6)',
        edge: 'rgba(0,0,0,0.1)',
      },
    },
    draw(context, px, py, s, color) {
      const r = Math.max(2, Math.round(s * 0.28));
      roundRectPath(context, px + 1, py + 1, s - 2, s - 2, r);
      context.fillStyle = color;
      context.fill();
      context.strokeStyle = palette.edge;
      context.lineWidth = 1;
      context.stroke();
      // brillo suave en la parte superior
      roundRectPath(context, px + 4, py + 3, s - 8, Math.round(s * 0.3), Math.max(1, Math.round(r / 2)));
      context.fillStyle = palette.highlight;
      context.fill();
    },
  },

  pixel: {
    name: 'Pixel art',
    palettes: {
      dark: {
        bg: '#141018',
        grid: '#241e2c',
        colors: [null, '#3ec1d3', '#f6d55c', '#a05bd5', '#5bc35b', '#e84a5f', '#4a7fe8', '#f39c3c', '#9aa5b1'],
        light: 'rgba(255,255,255,0.45)',
        dark: 'rgba(0,0,0,0.4)',
        dither: 'rgba(0,0,0,0.18)',
      },
      light: {
        bg: '#f4f1e8',
        grid: '#e0dccf',
        colors: [null, '#1fa2b5', '#e6b822', '#8a3fc2', '#3fa63f', '#d23048', '#2f62cc', '#e07f1a', '#76828f'],
        light: 'rgba(255,255,255,0.55)',
        dark: 'rgba(0,0,0,0.35)',
        dither: 'rgba(0,0,0,0.14)',
      },
    },
    draw(context, px, py, s, color) {
      const u = Math.max(2, Math.floor(s / 7)); // tamaño del "píxel"
      const n = Math.floor(s / u);
      const o = Math.floor((s - n * u) / 2);
      const x0 = px + o, y0 = py + o, w = n * u;
      context.fillStyle = color;
      context.fillRect(px, py, s, s);
      // tramado (dithering) en tablero de ajedrez disperso
      context.fillStyle = palette.dither;
      for (let i = 1; i < n - 1; i++)
        for (let j = 1; j < n - 1; j++)
          if ((i + j) % 2 === 0 && (i + 2 * j) % 4 === 0)
            context.fillRect(x0 + i * u, y0 + j * u, u, u);
      // luz arriba/izquierda y sombra abajo/derecha a escalones
      context.fillStyle = palette.light;
      context.fillRect(x0, y0, w - u, u);
      context.fillRect(x0, y0 + u, u, w - 2 * u);
      context.fillRect(x0 + u, y0 + u, u, u);
      context.fillStyle = palette.dark;
      context.fillRect(x0 + u, y0 + w - u, w - u, u);
      context.fillRect(x0 + w - u, y0, u, w - u);
    },
  },
};

let currentSkin = 'retro';
let currentTheme = 'dark';
let palette = SKINS.retro.palettes.dark;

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
const skinSelect = document.getElementById('skin-select');

const THEME_KEY = 'tetris-theme';
const SKIN_KEY = 'tetris-skin';

function updatePalette() {
  palette = SKINS[currentSkin].palettes[currentTheme];
  if (current) { draw(); drawNext(); }
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const light = theme === 'light';
  themeBtn.setAttribute('aria-label', light ? 'Cambiar a modo oscuro' : 'Cambiar a modo claro');
  themeBtn.setAttribute('aria-pressed', String(light));
  currentTheme = light ? 'light' : 'dark';
  updatePalette();
}

function loadTheme() {
  try { return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark'; }
  catch { return 'dark'; }
}

function applySkin(skin) {
  currentSkin = Object.hasOwn(SKINS, skin) ? skin : 'retro';
  skinSelect.value = currentSkin;
  updatePalette();
}

function loadSkin() {
  try {
    const saved = localStorage.getItem(SKIN_KEY);
    return Object.hasOwn(SKINS, saved) ? saved : 'retro';
  } catch { return 'retro'; }
}

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId;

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

// Punto único de pintado de bloques: delega en la función de la skin activa
function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  const px = x * size + 1, py = y * size + 1, s = size - 2;
  context.globalAlpha = alpha ?? 1;
  SKINS[currentSkin].draw(context, px, py, s, palette.colors[colorIndex]);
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
  if (e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement) return;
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

themeBtn.addEventListener('click', () => {
  const theme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  applyTheme(theme);
  try { localStorage.setItem(THEME_KEY, theme); } catch {}
  themeBtn.blur(); // evita que Espacio (caída) reactive el botón
});

for (const [key, s] of Object.entries(SKINS)) skinSelect.add(new Option(s.name, key));

skinSelect.addEventListener('change', () => {
  applySkin(skinSelect.value);
  try { localStorage.setItem(SKIN_KEY, currentSkin); } catch {}
  skinSelect.blur(); // devuelve el teclado al juego
});

applySkin(loadSkin());
applyTheme(loadTheme());

init();
