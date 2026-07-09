import './styles.css';

const STAGE_W = 1280;
const STAGE_H = 720;
const TILE = 32;
const GRID_COLS = 36;
const GRID_ROWS = 18;
const GRID_X = 64;
const GRID_Y = 80;
const HUD_TOP = 80;
const HUD_BOTTOM = 656;
const FOG = '#03060c';
const FLOOR = '#0a1422';
const WALL = '#16293d';
const RIM = '#24506b';
const PLAYER = '#46f0e0';
const PLANKTON = '#b8f5c8';
const SONAR = '#5ef2ff';
const LURE = '#ffd166';
const LISTENER = '#c46bff';
const FLARE = '#ff7a59';
const INK = '#0b0a1f';
const TEXT = '#e6edf3';
const SUB = '#8a94a6';
const ACCENT = '#9aa7bc';
const START_LIVES = 3;
const FIXED_DT = 1 / 120;
const DIRS = [
  { name: 'up', dx: 0, dy: -1, opposite: 'down' },
  { name: 'down', dx: 0, dy: 1, opposite: 'up' },
  { name: 'left', dx: -1, dy: 0, opposite: 'right' },
  { name: 'right', dx: 1, dy: 0, opposite: 'left' }
];
const DIR_BY_NAME = Object.fromEntries(DIRS.map((d) => [d.name, d]));
const KEY_TO_DIR = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right'
};
const MODE_LABEL = 'TRENCH';
const MENU = ['DIVE', 'HOW TO PLAY'];
const PAUSE_MENU = ['RESUME', 'RESTART', 'QUIT TO MENU'];
const GAMEOVER_MENU = ['PLAY AGAIN', 'MENU'];
const DIVE_DELAY = 1.25;
const CLEARED_DELAY = 1.35;
const TITLE_TICK = 0.012;

const assetUrls = import.meta.glob('../assets/**/*.png', {
  eager: true,
  import: 'default'
});

const imageCache = new Map();
async function loadImage(src) {
  if (!imageCache.has(src)) {
    imageCache.set(
      src,
      new Promise((resolve, reject) => {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = src;
      })
    );
  }
  return imageCache.get(src);
}

async function loadAllAssets() {
  const groups = {
    glimmerfin: [],
    lanternjaw: [],
    gloamfin: [],
    flarefish: [],
    sonarPulse: [],
    flareBloom: [],
    trenchWalls: []
  };
  for (const [key, url] of Object.entries(assetUrls)) {
    const folder = key.split('/').at(-2);
    if (folder === 'sonar-pulse') groups.sonarPulse.push([key, url]);
    else if (folder === 'flare-bloom') groups.flareBloom.push([key, url]);
    else if (folder === 'trench-walls') groups.trenchWalls.push([key, url]);
    else if (folder === 'glimmerfin') groups.glimmerfin.push([key, url]);
    else if (folder === 'lanternjaw') groups.lanternjaw.push([key, url]);
    else if (folder === 'gloamfin') groups.gloamfin.push([key, url]);
    else if (folder === 'flarefish') groups.flarefish.push([key, url]);
  }
  const loaded = {};
  for (const [name, entries] of Object.entries(groups)) {
    loaded[name] = {};
    await Promise.all(
      entries.map(async ([key, url]) => {
        const img = await loadImage(url);
        const frame = Number(key.split('/').at(-1).replace('.png', ''));
        loaded[name][frame] = img;
      })
    );
  }
  return loaded;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(a, b, t) {
  const x = clamp((t - a) / (b - a), 0, 1);
  return x * x * (3 - 2 * x);
}

function tileCenter(c, r) {
  return { x: GRID_X + c * TILE + TILE / 2, y: GRID_Y + r * TILE + TILE / 2 };
}

function posToTile(x, y) {
  return {
    c: clamp(Math.floor((x - GRID_X) / TILE), 0, GRID_COLS - 1),
    r: clamp(Math.floor((y - GRID_Y) / TILE), 0, GRID_ROWS - 1)
  };
}

function tileKey(c, r) {
  return `${c},${r}`;
}

function oppositeDir(name) {
  return DIR_BY_NAME[name]?.opposite ?? null;
}

function isCenterPosition(x, y) {
  const c = Math.round((x - GRID_X - TILE / 2) / TILE);
  const r = Math.round((y - GRID_Y - TILE / 2) / TILE);
  const center = tileCenter(c, r);
  return Math.abs(center.x - x) < 0.75 && Math.abs(center.y - y) < 0.75;
}

function lineBlockedByWalls(maze, x0, y0, x1, y1) {
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const steps = Math.max(dx, dy) / 4;
  const count = Math.max(1, Math.ceil(steps));
  for (let i = 1; i < count; i += 1) {
    const t = i / count;
    const x = lerp(x0, x1, t);
    const y = lerp(y0, y1, t);
    const { c, r } = posToTile(x, y);
    if (maze.tiles[r][c] === 'wall') return true;
  }
  return false;
}

function bresenhamTiles(c0, r0, c1, r1) {
  const points = [];
  let x0 = c0;
  let y0 = r0;
  const dx = Math.abs(c1 - c0);
  const sx = c0 < c1 ? 1 : -1;
  const dy = -Math.abs(r1 - r0);
  const sy = r0 < r1 ? 1 : -1;
  let err = dx + dy;
  while (true) {
    points.push([x0, y0]);
    if (x0 === c1 && y0 === r1) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x0 += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y0 += sy;
    }
  }
  return points;
}

function createMaze() {
  const tiles = Array.from({ length: GRID_ROWS }, () => Array(GRID_COLS).fill('wall'));
  const reveal = Array.from({ length: GRID_ROWS }, () => Array(GRID_COLS).fill(false));
  const eaten = Array.from({ length: GRID_ROWS }, () => Array(GRID_COLS).fill(false));
  const openRows = [2, 5, 8, 11, 14];
  const openCols = [1, 4, 8, 12, 17, 19, 23, 27, 31, 34];

  for (const r of openRows) {
    for (let c = 1; c <= 34; c += 1) {
      tiles[r][c] = 'open';
    }
  }

  for (const c of openCols) {
    for (let r = 1; r <= 16; r += 1) {
      tiles[r][c] = 'open';
    }
  }

  for (let r = 7; r <= 9; r += 1) {
    for (let c = 15; c <= 20; c += 1) {
      tiles[r][c] = 'den';
    }
  }
  tiles[6][17] = 'gate';

  const wrapRow = 12;
  tiles[wrapRow][0] = 'open';
  tiles[wrapRow][35] = 'open';

  return {
    tiles,
    reveal,
    eaten,
    wrapRow,
    start: { c: 17, r: 15 },
    gate: { c: 17, r: 6 },
    den: { c0: 15, c1: 20, r0: 7, r1: 9 }
  };
}

function isInsideDen(maze, c, r) {
  const { c0, c1, r0, r1 } = maze.den;
  return c >= c0 && c <= c1 && r >= r0 && r <= r1;
}

function playerPassable(maze, c, r) {
  const tile = maze.tiles[r]?.[c];
  if (!tile || tile === 'wall') return false;
  if (tile === 'den' || tile === 'gate') return false;
  return true;
}

function predatorPassable(maze, c, r) {
  const tile = maze.tiles[r]?.[c];
  if (!tile || tile === 'wall') return false;
  return true;
}

function nextTileForDir(maze, tile, dirName, forPlayer) {
  const dir = DIR_BY_NAME[dirName];
  let c = tile.c + dir.dx;
  let r = tile.r + dir.dy;
  if (dir.dx !== 0 && tile.r === maze.wrapRow) {
    if (c < 0) c = GRID_COLS - 1;
    if (c >= GRID_COLS) c = 0;
  }
  if (c < 0 || c >= GRID_COLS || r < 0 || r >= GRID_ROWS) return null;
  const ok = forPlayer ? playerPassable(maze, c, r) : predatorPassable(maze, c, r);
  return ok ? { c, r } : null;
}

function dirOptions(maze, tile, forPlayer = false) {
  return DIRS
    .map((d) => ({
      ...d,
      tile: nextTileForDir(maze, tile, d.name, forPlayer)
    }))
    .filter((d) => d.tile);
}

function keyForDir(dir) {
  return dir ? `${dir.dx},${dir.dy}` : '';
}

function hasLineOfSightToTile(maze, fromPos, toTile) {
  const src = posToTile(fromPos.x, fromPos.y);
  const pts = bresenhamTiles(src.c, src.r, toTile.c, toTile.r);
  for (let i = 1; i < pts.length - 1; i += 1) {
    const [c, r] = pts[i];
    if (maze.tiles[r][c] === 'wall') return false;
  }
  return true;
}

function createTinter() {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  return function tintImage(image, color) {
    canvas.width = image.width;
    canvas.height = image.height;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0);
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = 'source-over';
    const out = document.createElement('canvas');
    out.width = canvas.width;
    out.height = canvas.height;
    out.getContext('2d').drawImage(canvas, 0, 0);
    return out;
  };
}

function makeCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function buildTintedEffects(images) {
  const tint = createTinter();
  const sonar = { cyan: {}, purple: {} };
  for (let i = 0; i < 8; i += 1) {
    sonar.cyan[i] = tint(images.sonarPulse[i], SONAR);
    sonar.purple[i] = tint(images.sonarPulse[i], LISTENER);
  }
  const flare = {};
  for (let i = 0; i < 8; i += 1) flare[i] = images.flareBloom[i];
  return { sonar, flare };
}

function drawImageFrame(ctx, img, x, y, w = img.width, h = img.height) {
  ctx.drawImage(img, x - w / 2, y - h / 2, w, h);
}

class Game {
  constructor(canvas, images, effects) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;
    this.images = images;
    this.effects = effects;
    this.resize();
    this.state = 'title';
    this.menuIndex = 0;
    this.pauseIndex = 0;
    this.gameOverIndex = 0;
    this.time = 0;
    this.accumulator = 0;
    this.lastFrame = performance.now();
    this.keysDown = new Set();
    this.dirStack = [];
    this.desiredDir = 'left';
    this.messageTimer = 0;
    this.titlePulse = 0;
    this.run = this.createRun();
    this.titleDemo = this.createTitleDemo();
    this.bindInput();
    window.addEventListener('resize', () => this.resize());
    requestAnimationFrame((t) => this.loop(t));
  }

  resize() {
    const scale = Math.min(window.innerWidth / STAGE_W, window.innerHeight / STAGE_H);
    const displayW = Math.floor(STAGE_W * scale);
    const displayH = Math.floor(STAGE_H * scale);
    this.canvas.style.width = `${displayW}px`;
    this.canvas.style.height = `${displayH}px`;
  }

  bindInput() {
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      if (KEY_TO_DIR[e.code]) {
        this.pressDir(KEY_TO_DIR[e.code]);
        return;
      }
      if (e.code === 'Space' || e.code === 'Enter') {
        this.handleAction('space');
        return;
      }
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        this.handleAction('shift');
        return;
      }
      if (e.code === 'Escape' || e.code === 'KeyP') {
        this.handleAction('pause');
      }
    });

    window.addEventListener('keyup', (e) => {
      if (KEY_TO_DIR[e.code]) {
        this.releaseDir(KEY_TO_DIR[e.code]);
      }
    });
  }

  pressDir(dir) {
    const idx = this.dirStack.indexOf(dir);
    if (idx !== -1) this.dirStack.splice(idx, 1);
    this.dirStack.unshift(dir);
    this.desiredDir = this.dirStack[0];
    if (this.state === 'title' || this.state === 'howto' || this.state === 'pause' || this.state === 'gameover') {
      if (this.state === 'title') {
        if (dir === 'up') this.menuIndex = (this.menuIndex - 1 + MENU.length) % MENU.length;
        if (dir === 'down') this.menuIndex = (this.menuIndex + 1) % MENU.length;
      } else if (this.state === 'pause') {
        if (dir === 'up') this.pauseIndex = (this.pauseIndex - 1 + PAUSE_MENU.length) % PAUSE_MENU.length;
        if (dir === 'down') this.pauseIndex = (this.pauseIndex + 1) % PAUSE_MENU.length;
      } else if (this.state === 'gameover') {
        if (dir === 'up') this.gameOverIndex = (this.gameOverIndex - 1 + GAMEOVER_MENU.length) % GAMEOVER_MENU.length;
        if (dir === 'down') this.gameOverIndex = (this.gameOverIndex + 1) % GAMEOVER_MENU.length;
      }
    }
  }

  releaseDir(dir) {
    const idx = this.dirStack.indexOf(dir);
    if (idx !== -1) this.dirStack.splice(idx, 1);
    this.desiredDir = this.dirStack[0] ?? this.desiredDir;
  }

  handleAction(kind) {
    if (this.state === 'title') {
      if (kind === 'space') this.activateMenu(this.menuIndex);
      if (kind === 'pause') this.state = 'title';
      return;
    }
    if (this.state === 'howto') {
      if (kind === 'space' || kind === 'pause') this.state = 'title';
      return;
    }
    if (this.state === 'pause') {
      if (kind === 'pause') {
        this.state = 'game';
        return;
      }
      if (kind === 'space') this.activatePauseChoice(this.pauseIndex);
      return;
    }
    if (this.state === 'gameover') {
      if (kind === 'space') this.activateGameOverChoice(this.gameOverIndex);
      if (kind === 'pause') this.state = 'title';
      return;
    }
    if (this.state === 'game') {
      if (kind === 'space') this.trySonar();
      if (kind === 'shift') this.tryInk();
      if (kind === 'pause') {
        this.state = 'pause';
        this.pauseIndex = 0;
      }
      return;
    }
    if (this.state === 'dive' || this.state === 'cleared') {
      if (kind === 'pause') this.state = 'pause';
    }
  }

  activateMenu(idx) {
    if (idx === 0) this.startRun();
    if (idx === 1) this.state = 'howto';
  }

  activatePauseChoice(idx) {
    if (idx === 0) this.state = 'game';
    if (idx === 1) {
      this.startRun();
    }
    if (idx === 2) this.state = 'title';
  }

  activateGameOverChoice(idx) {
    if (idx === 0) this.startRun();
    if (idx === 1) this.state = 'title';
  }

  createTitleDemo() {
    return {
      player: { c: 10, r: 11 },
      lure: { c: 27, r: 6 },
      listener: { c: 20, r: 5 }
    };
  }

  createRun() {
    const maze = createMaze();
    const start = tileCenter(maze.start.c, maze.start.r);
    const player = {
      baseTile: { ...maze.start },
      dir: 'left',
      travel: 0,
      pos: { ...start },
      speed: 128,
      desired: 'left',
      brightness: 0,
      facing: 'left',
      anim: 0,
      animClock: 0
    };
    const predators = [
      this.makePredator('lure', 'LURE', { c: 17, r: 8 }, 'down'),
      this.makePredator('listener', 'LISTENER', { c: 18, r: 8 }, 'down'),
      this.makePredator('flare', 'FLAREFISH', { c: 17, r: 8 }, 'down')
    ];
    const drifter = null;
    const plankton = this.makePlankton(maze);
    return {
      maze,
      player,
      predators,
      drifter,
      plankton,
      score: 0,
      lives: START_LIVES,
      depth: 1,
      mode: 'TRENCH',
      sonarCooldown: 0,
      inkCooldown: 0,
      sonarPulse: null,
      listenerPulse: null,
      flarePulse: null,
      sonarMarks: [],
      inkCloud: null,
      diveTimer: 0,
      clearTimer: 0,
      gameOverScore: 0,
      spawnTimer: 0,
      depthBonusShown: false,
      startHold: DIVE_DELAY,
      endHold: 0,
      pausedByState: false,
      audioOn: false,
      attractIndex: 0
    };
  }

  makePredator(kind, label, tile, dir) {
    const center = tileCenter(tile.c, tile.r);
    return {
      kind,
      label,
      baseTile: { ...tile },
      dir,
      travel: 0,
      pos: { ...center },
      speed: kind === 'listener' ? 120 : 116,
      state: 'patrol',
      fix: null,
      linger: 0,
      huntTimer: 0,
      pulseTimer: kind === 'listener' ? 0 : 1.5,
      pulsePhase: 0,
      flareTimer: kind === 'flare' ? 0 : 1.2,
      flarePhase: 0,
      flareCharging: 0,
      blinded: false,
      visibleTimer: 0,
      anim: 0,
      animClock: 0,
      spawnDelay: kind === 'lure' ? 0 : kind === 'listener' ? 5 : 10,
      releaseAge: 0
    };
  }

  makePlankton(maze) {
    const list = [];
    for (let r = 0; r < GRID_ROWS; r += 1) {
      for (let c = 0; c < GRID_COLS; c += 1) {
        const tile = maze.tiles[r][c];
        if (tile === 'wall' || tile === 'den' || tile === 'gate') continue;
        if (c === 0 || c === GRID_COLS - 1) continue;
        if (r === maze.wrapRow && (c === 0 || c === GRID_COLS - 1)) continue;
        list.push({ c, r, eaten: false });
      }
    }
    return list;
  }

  startRun() {
    this.run = this.createRun();
    this.run.diveTimer = DIVE_DELAY;
    this.state = 'dive';
    this.menuIndex = 0;
    this.pauseIndex = 0;
    this.gameOverIndex = 0;
    this.desiredDir = 'left';
    this.dirStack = [];
    this.titlePulse = 0;
  }

  restartLife() {
    const { maze } = this.run;
    const start = tileCenter(maze.start.c, maze.start.r);
    this.run.player.baseTile = { ...maze.start };
    this.run.player.dir = 'left';
    this.run.player.travel = 0;
    this.run.player.pos = { ...start };
    this.run.player.desired = 'left';
    this.run.player.brightness = 0;
    this.run.player.anim = 0;
    this.run.player.animClock = 0;
    for (const p of this.run.predators) {
      p.baseTile = p.kind === 'flare' ? { c: 17, r: 8 } : p.kind === 'listener' ? { c: 18, r: 8 } : { c: 17, r: 8 };
      p.pos = { ...tileCenter(p.baseTile.c, p.baseTile.r) };
      p.dir = 'down';
      p.travel = 0;
      p.state = 'patrol';
      p.fix = null;
      p.linger = 0;
      p.releaseAge = 0;
      p.pulseTimer = p.kind === 'listener' ? 0 : 1.5;
      p.flareTimer = p.kind === 'flare' ? 0 : 1.2;
      p.blinded = false;
      p.visibleTimer = 0;
    }
    this.run.drifter = null;
    this.run.sonarCooldown = 0;
    this.run.inkCooldown = 0;
    this.run.sonarPulse = null;
    this.run.listenerPulse = null;
    this.run.flarePulse = null;
    this.run.sonarMarks = [];
    this.run.inkCloud = null;
    this.run.diveTimer = DIVE_DELAY;
    this.state = 'dive';
  }

  newDepth() {
    this.run.depth += 1;
    this.run.maze = createMaze();
    this.run.plankton = this.makePlankton(this.run.maze);
    this.run.player.baseTile = { ...this.run.maze.start };
    this.run.player.pos = { ...tileCenter(this.run.maze.start.c, this.run.maze.start.r) };
    this.run.player.dir = 'left';
    this.run.player.travel = 0;
    this.run.player.desired = 'left';
    this.run.player.brightness = 0;
    for (const key of ['reveal', 'eaten']) {
      for (const row of this.run.maze[key]) row.fill(false);
    }
    this.run.predators = [
      this.makePredator('lure', 'LURE', { c: 17, r: 8 }, 'down'),
      this.makePredator('listener', 'LISTENER', { c: 18, r: 8 }, 'down'),
      this.makePredator('flare', 'FLAREFISH', { c: 17, r: 8 }, 'down')
    ];
    this.run.drifter = null;
    this.run.sonarCooldown = 0;
    this.run.inkCooldown = 0;
    this.run.sonarPulse = null;
    this.run.listenerPulse = null;
    this.run.flarePulse = null;
    this.run.sonarMarks = [];
    this.run.inkCloud = null;
    this.run.spawnTimer = 0;
    this.run.clearTimer = 0;
    this.state = 'dive';
    this.run.diveTimer = DIVE_DELAY;
  }

  markTile(tile, lit = false) {
    const maze = this.run.maze;
    maze.reveal[tile.r][tile.c] = true;
    if (lit) maze.reveal[tile.r][tile.c] = true;
  }

  revealTile(c, r, lit = false) {
    const maze = this.run.maze;
    if (c < 0 || c >= GRID_COLS || r < 0 || r >= GRID_ROWS) return;
    maze.reveal[r][c] = true;
  }

  floodReveal(fromTile, range) {
    const maze = this.run.maze;
    const queue = [[fromTile.c, fromTile.r, 0]];
    const seen = new Set([tileKey(fromTile.c, fromTile.r)]);
    const visited = [];
    while (queue.length) {
      const [c, r, dist] = queue.shift();
      if (dist > range) continue;
      visited.push([c, r]);
      maze.reveal[r][c] = true;
      if (dist === range) continue;
      for (const d of DIRS) {
        let nc = c + d.dx;
        let nr = r + d.dy;
        if (d.dx !== 0 && r === maze.wrapRow) {
          if (nc < 0) nc = GRID_COLS - 1;
          if (nc >= GRID_COLS) nc = 0;
        }
        if (nc < 0 || nc >= GRID_COLS || nr < 0 || nr >= GRID_ROWS) continue;
        if (!predatorPassable(maze, nc, nr)) continue;
        const key = tileKey(nc, nr);
        if (seen.has(key)) continue;
        seen.add(key);
        queue.push([nc, nr, dist + 1]);
      }
    }
    for (const [c, r] of visited) {
      maze.reveal[r][c] = true;
      for (const d of DIRS) {
        const nc = c + d.dx;
        const nr = r + d.dy;
        if (nc < 0 || nc >= GRID_COLS || nr < 0 || nr >= GRID_ROWS) continue;
        maze.reveal[nr][nc] = true;
      }
    }
    return visited.map(([c, r]) => ({ c, r }));
  }

  trySonar() {
    if (this.run.sonarCooldown > 0 || this.state !== 'game') return;
    const playerTile = posToTile(this.run.player.pos.x, this.run.player.pos.y);
    const range = Math.max(5, 9 - (this.run.depth - 1));
    const visited = this.floodReveal(playerTile, range);
    this.run.sonarPulse = { t: 0, duration: 0.8, range, source: { ...this.run.player.pos }, tint: 'cyan' };
    this.run.sonarCooldown = 3.5;
    this.run.sonarMarks = [];
    for (const p of this.run.predators) {
      const pt = posToTile(p.pos.x, p.pos.y);
      if (visited.some((v) => v.c === pt.c && v.r === pt.r)) {
        p.visibleTimer = 1.5;
        this.run.sonarMarks.push({ kind: p.kind, c: pt.c, r: pt.r, t: 1.5 });
      }
    }
    if (this.run.drifter) {
      const dt = posToTile(this.run.drifter.pos.x, this.run.drifter.pos.y);
      if (visited.some((v) => v.c === dt.c && v.r === dt.r)) {
        this.run.drifter.visibleTimer = 1.5;
      }
    }
  }

  tryInk() {
    if (this.run.inkCooldown > 0 || this.state !== 'game') return;
    this.run.inkCloud = {
      x: this.run.player.pos.x,
      y: this.run.player.pos.y,
      r: 80,
      t: 0,
      duration: 3
    };
    this.run.inkCooldown = 8;
  }

  updateDesired() {
    if (this.dirStack.length) this.desiredDir = this.dirStack[0];
    this.run.player.desired = this.desiredDir;
  }

  isTileOpenForPlayer(tile) {
    return playerPassable(this.run.maze, tile.c, tile.r);
  }

  moveActor(actor, speed, dt, passableFn, chooseDir) {
    let remaining = speed * dt;
    while (remaining > 0.00001) {
      if (!actor.dir) {
        actor.dir = chooseDir(actor, true);
        if (!actor.dir) break;
        actor.travel = 0;
      }
      const next = nextTileForDir(this.run.maze, actor.baseTile, actor.dir, passableFn === playerPassable);
      if (!next) {
        actor.dir = null;
        actor.travel = 0;
        break;
      }
      const stepLeft = TILE - actor.travel;
      const used = Math.min(remaining, stepLeft);
      actor.travel += used;
      remaining -= used;
      const origin = tileCenter(actor.baseTile.c, actor.baseTile.r);
      const dir = DIR_BY_NAME[actor.dir];
      actor.pos.x = origin.x + dir.dx * actor.travel;
      actor.pos.y = origin.y + dir.dy * actor.travel;
      if (actor.travel < TILE - 0.00001) break;
      actor.baseTile = next;
      actor.travel = 0;
      actor.pos = { ...tileCenter(next.c, next.r) };
      actor.dir = chooseDir(actor, true);
      if (!actor.dir) break;
    }
  }

  playerChooseDir(actor) {
    const desired = this.run.player.desired;
    const current = actor.dir;
    if (actor.travel === 0) {
      if (desired) {
        const next = nextTileForDir(this.run.maze, actor.baseTile, desired, true);
        if (next) return desired;
      }
      if (current) {
        const next = nextTileForDir(this.run.maze, actor.baseTile, current, true);
        if (next) return current;
      }
      return null;
    }
    return actor.dir;
  }

  predatorChooseDir(pred, force) {
    const maze = this.run.maze;
    const tile = pred.baseTile;
    const current = pred.dir;
    const options = DIRS.map((d) => ({
      dir: d.name,
      tile: nextTileForDir(maze, tile, d.name, false)
    })).filter((o) => o.tile);
    if (!options.length) return null;
    if (pred.state === 'patrol' || !pred.fix) {
      const nonReverse = options.filter((o) => o.dir !== oppositeDir(current));
      const pool = nonReverse.length ? nonReverse : options;
      return pool[Math.floor(Math.random() * pool.length)].dir;
    }
    const fix = pred.fix;
    const byScore = options
      .map((o) => {
        const dx = Math.abs(o.tile.c - fix.c);
        const dy = Math.abs(o.tile.r - fix.r);
        return { ...o, score: dx + dy * 1.2 };
      })
      .sort((a, b) => a.score - b.score);
    const candidate = byScore[0];
    if (pred.kind === 'listener' && pred.speed > 130 && candidate.dir !== current) {
      return current;
    }
    return candidate.dir;
  }

  updatePredatorPerception(pred, dt) {
    const player = this.run.player;
    const maze = this.run.maze;
    const playerTile = posToTile(player.pos.x, player.pos.y);
    const predTile = posToTile(pred.pos.x, pred.pos.y);
    const blinked = this.isInInk(pred.pos.x, pred.pos.y);
    pred.blinded = blinked;
    if (pred.kind === 'lure') {
      const range = 128 + 192 * player.brightness;
      const canSee = !blinked && Math.hypot(pred.pos.x - player.pos.x, pred.pos.y - player.pos.y) <= range && !lineBlockedByWalls(maze, pred.pos.x, pred.pos.y, player.pos.x, player.pos.y);
      if (canSee) {
        pred.state = 'hunt';
        pred.fix = { ...playerTile };
        pred.linger = 2;
      } else if (pred.linger > 0) {
        pred.linger -= dt;
        pred.state = 'hunt';
      } else {
        pred.state = 'patrol';
        pred.fix = null;
      }
      return;
    }
    if (pred.kind === 'listener') {
      const close = Math.hypot(pred.pos.x - player.pos.x, pred.pos.y - player.pos.y) <= 64;
      if (this.run.sonarPulse || this.run.sonarMarks.length) {
        pred.state = 'hunt';
        pred.fix = { ...playerTile };
        pred.linger = 5;
      } else if (close) {
        pred.state = 'hunt';
        pred.fix = { ...playerTile };
        pred.linger = 5;
      } else if (pred.linger > 0) {
        pred.linger -= dt;
        pred.state = 'hunt';
      } else {
        pred.state = 'patrol';
        pred.fix = null;
      }
      return;
    }
    if (pred.kind === 'flare') {
      const inBloom = pred.flarePhase === 1 && !blinked && Math.hypot(pred.pos.x - player.pos.x, pred.pos.y - player.pos.y) <= 192 && !lineBlockedByWalls(maze, pred.pos.x, pred.pos.y, player.pos.x, player.pos.y);
      if (inBloom) {
        pred.state = 'hunt';
        pred.fix = { ...playerTile };
        pred.linger = 4;
      } else if (pred.linger > 0) {
        pred.linger -= dt;
        pred.state = 'hunt';
      } else {
        pred.state = 'patrol';
        pred.fix = null;
      }
    }
  }

  isInInk(x, y) {
    const cloud = this.run.inkCloud;
    if (!cloud) return false;
    const dx = x - cloud.x;
    const dy = y - cloud.y;
    return dx * dx + dy * dy <= cloud.r * cloud.r;
  }

  actorHitPlayer(actor) {
    return Math.hypot(actor.pos.x - this.run.player.pos.x, actor.pos.y - this.run.player.pos.y) <= 18;
  }

  stepEntities(dt) {
    const maze = this.run.maze;
    this.updateDesired();
    const player = this.run.player;
    player.brightness *= Math.pow(0.5, dt / 0.9);
    player.animClock += dt;
    if (player.animClock > 0.15) {
      player.animClock = 0;
      player.anim = 1 - player.anim;
    }
    this.run.sonarCooldown = Math.max(0, this.run.sonarCooldown - dt);
    this.run.inkCooldown = Math.max(0, this.run.inkCooldown - dt);

    if (this.run.sonarPulse) {
      this.run.sonarPulse.t += dt;
      if (this.run.sonarPulse.t >= this.run.sonarPulse.duration) this.run.sonarPulse = null;
    }
    if (this.run.listenerPulse) {
      this.run.listenerPulse.t += dt;
      if (this.run.listenerPulse.t >= this.run.listenerPulse.duration) this.run.listenerPulse = null;
    }
    if (this.run.flarePulse) {
      this.run.flarePulse.t += dt;
      if (this.run.flarePulse.t >= this.run.flarePulse.duration) this.run.flarePulse = null;
    }
    if (this.run.inkCloud) {
      this.run.inkCloud.t += dt;
      if (this.run.inkCloud.t >= this.run.inkCloud.duration) this.run.inkCloud = null;
    }
    if (this.run.sonarMarks.length) {
      for (const mark of this.run.sonarMarks) mark.t -= dt;
      this.run.sonarMarks = this.run.sonarMarks.filter((m) => m.t > 0);
    }

    const playerChoose = (actor) => this.playerChooseDir(actor);
    this.moveActor(player, player.speed, dt, playerPassable, playerChoose);
    player.facing = player.dir ?? player.facing;
    this.resolvePlankton();

    for (const pred of this.run.predators) {
      pred.releaseAge += dt;
      if (pred.releaseAge < pred.spawnDelay) {
        pred.pos = { ...tileCenter(17, 8) };
        pred.dir = 'down';
        pred.travel = 0;
        pred.state = 'patrol';
        pred.fix = null;
        pred.visibleTimer = 0;
        continue;
      }
      if (pred.kind === 'listener') {
        pred.pulseTimer += dt;
        if (pred.pulseTimer >= 3) {
          pred.pulseTimer = 0;
          this.run.listenerPulse = { x: pred.pos.x, y: pred.pos.y, t: 0, duration: 1.1, color: LISTENER };
          pred.visibleTimer = 0.8;
        }
        if (pred.state === 'hunt') {
          const depthScale = Math.min(1.4, 1 + 0.08 * (this.run.depth - 1));
          pred.speed = clamp(pred.speed + 50 * dt, 120 * depthScale, 184 * depthScale);
        } else {
          const cruise = 120 * Math.min(1.4, 1 + 0.08 * (this.run.depth - 1));
          pred.speed = cruise;
        }
      } else if (pred.kind === 'lure') {
        pred.speed = 116 * Math.min(1.4, 1 + 0.08 * (this.run.depth - 1));
        pred.animClock += dt;
        if (pred.animClock > 0.12) {
          pred.animClock = 0;
          pred.anim = 1 - pred.anim;
        }
      } else {
        pred.speed = 116 * Math.min(1.4, 1 + 0.08 * (this.run.depth - 1));
        const prevFlare = pred.flareTimer;
        pred.flareTimer += dt;
        if (pred.flareTimer >= 7) pred.flareTimer -= 7;
        pred.flarePhase = pred.flareTimer < 0.5 ? 0 : pred.flareTimer < 1.5 ? 1 : 2;
        if (prevFlare < 0.02) {
          this.run.flarePulse = { x: pred.pos.x, y: pred.pos.y, t: 0, duration: 1.8, color: FLARE };
        }
      }

      this.updatePredatorPerception(pred, dt);
      const choose = (actor) => this.predatorChooseDir(actor);
      this.moveActor(pred, pred.speed, dt, predatorPassable, choose);
      if (pred.dir) pred.facing = pred.dir;
      pred.visibleTimer = Math.max(0, pred.visibleTimer - dt);
      pred.animClock += dt;
      if (pred.kind !== 'lure' && pred.animClock > 0.14) {
        pred.animClock = 0;
        pred.anim = 1 - pred.anim;
      }
      if (pred.kind === 'lure' && pred.state === 'patrol') {
        pred.anim = (Math.floor(this.time * 6) % 6) < 3 ? 0 : 1;
      }
      if (this.actorHitPlayer(pred)) {
        this.loseLife();
        return;
      }
    }

    this.updateDrifter(dt);
    this.updateVisibility();
    if (this.run.sonarMarks.length) {
      for (const mark of this.run.sonarMarks) {
        const tile = { c: mark.c, r: mark.r };
        this.run.maze.reveal[mark.r][mark.c] = true;
      }
    }
    if (this.run.sonarPulse) {
      this.run.sonarPulse.range = this.run.sonarPulse.range;
    }
    if (this.run.sonarPulse || this.run.listenerPulse || this.run.flarePulse) {
      for (const p of this.run.predators) {
        if (p.kind === 'listener' && this.run.listenerPulse) p.visibleTimer = Math.max(p.visibleTimer, 0.55);
      }
    }
    this.run.spawnTimer += dt;
    if (!this.run.drifter && this.run.spawnTimer >= 25 && this.remainingPlankton() > 0) {
      this.spawnDrifter();
      this.run.spawnTimer = 0;
    }
    if (this.remainingPlankton() === 0 && this.state === 'game') {
      this.state = 'cleared';
      this.run.score += 500;
      this.run.clearTimer = CLEARED_DELAY;
    }
    if (this.run.diveTimer > 0 && this.state === 'dive') {
      this.run.diveTimer -= dt;
      if (this.run.diveTimer <= 0) this.state = 'game';
    }
    if (this.state === 'cleared') {
      this.run.clearTimer -= dt;
      if (this.run.clearTimer <= 0) this.newDepth();
    }
  }

  updateDrifter(dt) {
    const d = this.run.drifter;
    if (!d) return;
    d.visibleTimer = Math.max(0, d.visibleTimer - dt);
    d.life -= dt;
    d.speed = 64 * Math.min(1.3, 1 + 0.04 * (this.run.depth - 1));
    d.animClock += dt;
    if (d.animClock > 0.16) {
      d.animClock = 0;
      d.anim = 1 - d.anim;
    }
    const choose = (actor) => {
      const options = DIRS.map((dir) => ({ dir: dir.name, tile: nextTileForDir(this.run.maze, actor.baseTile, dir.name, false) })).filter((o) => o.tile);
      if (!options.length) return null;
      const nonReverse = options.filter((o) => o.dir !== oppositeDir(actor.dir));
      const pool = nonReverse.length ? nonReverse : options;
      return pool[Math.floor(Math.random() * pool.length)].dir;
    };
    this.moveActor(d, d.speed, dt, predatorPassable, choose);
    if (d.life <= 0) this.run.drifter = null;
    if (this.actorHitPlayer(d)) {
      this.run.score += 200;
      this.run.drifter = null;
    }
  }

  spawnDrifter() {
    const gate = tileCenter(this.run.maze.gate.c, this.run.maze.gate.r);
    this.run.drifter = {
      baseTile: { ...this.run.maze.gate },
      dir: 'down',
      travel: 0,
      pos: { ...gate },
      speed: 64,
      anim: 0,
      animClock: 0,
      visibleTimer: 0,
      life: 12
    };
  }

  remainingPlankton() {
    return this.run.plankton.filter((p) => !p.eaten).length;
  }

  resolvePlankton() {
    const tile = posToTile(this.run.player.pos.x, this.run.player.pos.y);
    for (const p of this.run.plankton) {
      if (!p.eaten && p.c === tile.c && p.r === tile.r && this.run.maze.tiles[p.r][p.c] !== 'wall') {
        p.eaten = true;
        this.run.maze.eaten[p.r][p.c] = true;
        this.run.score += 10;
        this.run.player.brightness = clamp(this.run.player.brightness + 0.34, 0, 1);
      }
    }
  }

  updateVisibility() {
    const maze = this.run.maze;
    const player = this.run.player;
    const playerTile = posToTile(player.pos.x, player.pos.y);
    const radius = 96 + 64 * player.brightness;
    for (let r = 0; r < GRID_ROWS; r += 1) {
      for (let c = 0; c < GRID_COLS; c += 1) {
        const center = tileCenter(c, r);
        const dx = center.x - player.pos.x;
        const dy = center.y - player.pos.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= radius && !lineBlockedByWalls(maze, player.pos.x, player.pos.y, center.x, center.y)) {
          maze.reveal[r][c] = true;
        }
      }
    }
    if (this.run.flarePulse) {
      const fx = this.run.flarePulse.x;
      const fy = this.run.flarePulse.y;
      for (let r = 0; r < GRID_ROWS; r += 1) {
        for (let c = 0; c < GRID_COLS; c += 1) {
          const center = tileCenter(c, r);
          if (Math.hypot(center.x - fx, center.y - fy) <= 192) maze.reveal[r][c] = true;
        }
      }
    }
    if (this.run.listenerPulse) {
      const fx = this.run.listenerPulse.x;
      const fy = this.run.listenerPulse.y;
      for (let r = 0; r < GRID_ROWS; r += 1) {
        for (let c = 0; c < GRID_COLS; c += 1) {
          const center = tileCenter(c, r);
          if (Math.hypot(center.x - fx, center.y - fy) <= 64) maze.reveal[r][c] = true;
        }
      }
    }
    for (const p of this.run.predators) {
      if (p.visibleTimer > 0) {
        const pt = posToTile(p.pos.x, p.pos.y);
        maze.reveal[pt.r][pt.c] = true;
      }
    }
    if (this.run.drifter && this.run.drifter.visibleTimer > 0) {
      const pt = posToTile(this.run.drifter.pos.x, this.run.drifter.pos.y);
      maze.reveal[pt.r][pt.c] = true;
    }
  }

  loseLife() {
    if (this.state !== 'game' && this.state !== 'dive') return;
    this.run.lives -= 1;
    if (this.run.lives <= 0) {
      this.state = 'gameover';
      this.run.gameOverScore = this.run.score;
      return;
    }
    this.restartLife();
  }

  maybeMarkPredators() {
    if (this.run.sonarPulse) {
      for (const pred of this.run.predators) pred.visibleTimer = Math.max(pred.visibleTimer, 1.2);
      if (this.run.drifter) this.run.drifter.visibleTimer = Math.max(this.run.drifter.visibleTimer, 1.2);
    }
  }

  step(dt) {
    this.time += dt;
    if (this.state === 'title' || this.state === 'howto' || this.state === 'gameover') {
      this.titlePulse += dt;
      return;
    }
    if (this.state === 'pause') return;
    if (this.state === 'dive') {
      this.stepEntities(dt);
      return;
    }
    if (this.state === 'cleared') {
      this.stepEntities(dt);
      return;
    }
    if (this.state === 'game') {
      this.stepEntities(dt);
    }
  }

  loop(now) {
    const dt = Math.min(0.05, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    this.accumulator += dt;
    while (this.accumulator >= FIXED_DT) {
      this.step(FIXED_DT);
      this.accumulator -= FIXED_DT;
    }
    this.render();
    requestAnimationFrame((t) => this.loop(t));
  }

  render() {
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, STAGE_W, STAGE_H);
    ctx.fillStyle = FOG;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    this.drawBackdrop(ctx);
    if (this.state === 'title') {
      this.drawTitle(ctx);
      return;
    }
    if (this.state === 'howto') {
      this.drawTitle(ctx);
      this.drawHowTo(ctx);
      return;
    }
    this.drawTrench(ctx);
    this.drawEntities(ctx);
    this.drawHUD(ctx);
    if (this.state === 'dive') this.drawDive(ctx);
    if (this.state === 'pause') this.drawPause(ctx);
    if (this.state === 'cleared') this.drawCleared(ctx);
    if (this.state === 'gameover') this.drawGameOver(ctx);
  }

  drawBackdrop(ctx) {
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = '#050b12';
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    ctx.restore();
  }

  drawTitle(ctx) {
    const maze = this.titleBackdropMaze ??= createMaze();
    const fakePlayer = this.createTitleDemo().player;
    const fakeLure = this.createTitleDemo().lure;
    const fakeListener = this.createTitleDemo().listener;
    this.drawMazeSlice(ctx, maze, fakePlayer, fakeLure, fakeListener, true);
    ctx.save();
    ctx.fillStyle = PLAYER;
    ctx.shadowColor = PLAYER;
    ctx.shadowBlur = 32;
    ctx.font = 'bold 128px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('FATHOM', STAGE_W / 2, 305);
    ctx.shadowBlur = 0;
    ctx.fillStyle = SUB;
    ctx.font = '24px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.letterSpacing = '0.45em';
    ctx.fillText('H U N T   I N   T H E   D A R K', STAGE_W / 2, 372);
    ctx.restore();
    this.drawMenu(ctx, STAGE_W / 2, 470, MENU, this.menuIndex, 54);
    ctx.save();
    ctx.fillStyle = SUB;
    ctx.font = '20px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('▲  MOVE          ENTER  SELECT', STAGE_W / 2, 682);
    ctx.restore();
  }

  drawHowTo(ctx) {
    ctx.save();
    drawRoundedRect(ctx, 280, 110, 720, 500, 18);
    ctx.fillStyle = 'rgba(8, 14, 24, 0.92)';
    ctx.strokeStyle = 'rgba(80, 120, 170, 0.22)';
    ctx.lineWidth = 1;
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = TEXT;
    ctx.textAlign = 'center';
    ctx.font = 'bold 52px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.fillText('HOW TO PLAY', STAGE_W / 2, 180);
    ctx.fillStyle = SUB;
    ctx.font = '22px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    const lines = [
      'Arrow keys or WASD move. Space pings sonar. Shift drops ink. Esc pauses.',
      'Eat plankton to score and glow. Glow widens your sight and the Lure\'s reach.',
      'Sonar floods through corridors, revealing around corners and marking hunters.',
      'The Lure hunts your light, the Listener hunts sound, and the Flarefish hunts its flare.',
      'Ink blinds the Lure and Flarefish, but not the Listener. Juke the Listener at corners.'
    ];
    let y = 235;
    for (const line of lines) {
      ctx.fillText(line, STAGE_W / 2, y);
      y += 58;
    }
    ctx.fillStyle = PLAYER;
    ctx.font = '20px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.fillText('PRESS SPACE TO RETURN', STAGE_W / 2, 560);
    ctx.restore();
  }

  drawMenu(ctx, cx, cy, items, selected, gap) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '44px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    for (let i = 0; i < items.length; i += 1) {
      const y = cy + i * gap;
      const active = i === selected;
      ctx.fillStyle = active ? TEXT : ACCENT;
      ctx.shadowColor = active ? PLAYER : 'transparent';
      ctx.shadowBlur = active ? 12 : 0;
      ctx.fillText(items[i], cx, y);
      if (active) {
        ctx.fillStyle = PLAYER;
        ctx.shadowBlur = 0;
        ctx.font = '36px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        ctx.fillText('◂', cx - 142, y - 2);
        ctx.fillText('▸', cx + 142, y - 2);
        ctx.font = '44px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      }
    }
    ctx.restore();
  }

  drawMazeSlice(ctx, maze, playerTile, lureTile, listenerTile, titleMode = false) {
    const fake = {
      player: { pos: tileCenter(playerTile.c, playerTile.r), brightness: 0.35 },
      predators: [
        { kind: 'lure', pos: tileCenter(lureTile.c, lureTile.r), visibleTimer: 1, dir: 'left', anim: 0, state: 'patrol' },
        { kind: 'listener', pos: tileCenter(listenerTile.c, listenerTile.r), visibleTimer: 1, dir: 'right', anim: 0, state: 'patrol' }
      ],
      drifter: null,
      maze,
      plankton: [],
      sonarPulse: { t: 0.5, duration: 1, range: 8, source: tileCenter(playerTile.c, playerTile.r), tint: 'cyan' },
      listenerPulse: { x: tileCenter(listenerTile.c, listenerTile.r).x, y: tileCenter(listenerTile.c, listenerTile.r).y, t: 0.2, duration: 1, color: LISTENER },
      flarePulse: null,
      inkCloud: null,
      sonarMarks: [],
      depth: 1
    };
    const saved = this.run;
    this.run = fake;
    this.updateVisibility();
    this.drawTrench(ctx, true);
    this.drawEntities(ctx, true);
    this.run = saved;
  }

  drawTrench(ctx, titleMode = false) {
    const maze = this.run.maze;
    const player = this.run.player;
    const radius = titleMode ? 70 : 220;
    const glowX = player.pos.x;
    const glowY = player.pos.y;
    for (let r = 0; r < GRID_ROWS; r += 1) {
      for (let c = 0; c < GRID_COLS; c += 1) {
        const tile = maze.tiles[r][c];
        const revealed = maze.reveal[r][c];
        const center = tileCenter(c, r);
        const dist = Math.hypot(center.x - glowX, center.y - glowY);
        const lit = dist <= radius && !lineBlockedByWalls(maze, glowX, glowY, center.x, center.y);
        let alpha = 1;
        if (!revealed && !titleMode) {
          ctx.drawImage(this.images.trenchWalls[17], GRID_X + c * TILE, GRID_Y + r * TILE);
          continue;
        }
        if (revealed && !lit) alpha = 0.32;
        else if (titleMode && !lit) alpha = 0.12;
        ctx.save();
        ctx.globalAlpha = alpha;
        if (tile === 'wall') {
          const mask = this.wallMask(maze, c, r);
          ctx.drawImage(this.images.trenchWalls[mask], GRID_X + c * TILE, GRID_Y + r * TILE);
        } else if (tile === 'gate') {
          ctx.drawImage(this.images.trenchWalls[18], GRID_X + c * TILE, GRID_Y + r * TILE);
        } else {
          ctx.drawImage(this.images.trenchWalls[16], GRID_X + c * TILE, GRID_Y + r * TILE);
        }
        ctx.restore();
        if (tile !== 'wall' && !maze.eaten[r][c] && revealed) {
          ctx.save();
          ctx.globalAlpha = lit ? 1 : 0.45;
          ctx.fillStyle = PLANKTON;
          ctx.shadowColor = PLANKTON;
          ctx.shadowBlur = lit ? 10 : 5;
          ctx.beginPath();
          ctx.arc(center.x, center.y, 4.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }
    if (!titleMode) {
      this.drawInkCloud(ctx);
      this.drawLight(ctx);
      this.drawSonarPulses(ctx);
      this.drawFlarePulses(ctx);
    }
  }

  wallMask(maze, c, r) {
    let mask = 0;
    if (r > 0 && maze.tiles[r - 1][c] === 'wall') mask |= 1;
    if (c < GRID_COLS - 1 && maze.tiles[r][c + 1] === 'wall') mask |= 2;
    if (r < GRID_ROWS - 1 && maze.tiles[r + 1][c] === 'wall') mask |= 4;
    if (c > 0 && maze.tiles[r][c - 1] === 'wall') mask |= 8;
    return mask;
  }

  drawLight(ctx) {
    const p = this.run.player;
    const brightness = p.brightness;
    const radius = 96 + 64 * brightness;
    const glow = ctx.createRadialGradient(p.pos.x, p.pos.y, 6, p.pos.x, p.pos.y, radius + 20);
    glow.addColorStop(0, `rgba(70,240,224,${0.14 + brightness * 0.22})`);
    glow.addColorStop(0.45, `rgba(70,240,224,${0.07 + brightness * 0.12})`);
    glow.addColorStop(1, 'rgba(70,240,224,0)');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(p.pos.x, p.pos.y, radius + 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawInkCloud(ctx) {
    const cloud = this.run.inkCloud;
    if (!cloud) return;
    const alpha = 0.34 * (1 - cloud.t / cloud.duration);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(cloud.x, cloud.y, cloud.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawSonarPulses(ctx) {
    if (this.run.sonarPulse) {
      const pulse = this.run.sonarPulse;
      const t = pulse.t / pulse.duration;
      const frame = clamp(Math.floor(t * 7.999), 0, 7);
      const scale = lerp(0.9, 2.6, t);
      const img = this.effects.sonar.cyan[frame];
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.9 * (1 - t * 0.2);
      ctx.drawImage(img, pulse.source.x - img.width * scale / 2, pulse.source.y - img.height * scale / 2, img.width * scale, img.height * scale);
      ctx.restore();
    }
    if (this.run.listenerPulse) {
      const pulse = this.run.listenerPulse;
      const t = pulse.t / pulse.duration;
      const frame = clamp(Math.floor(t * 7.999), 0, 7);
      const scale = lerp(0.55, 2.0, t);
      const img = this.effects.sonar.purple[frame];
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.72 * (1 - t * 0.35);
      ctx.drawImage(img, pulse.x - img.width * scale / 2, pulse.y - img.height * scale / 2, img.width * scale, img.height * scale);
      ctx.restore();
    }
    if (this.run.listenerPulse) {
      const pulse = this.run.listenerPulse;
      const lightR = 64 * (1 - pulse.t / pulse.duration);
      const grad = ctx.createRadialGradient(pulse.x, pulse.y, 0, pulse.x, pulse.y, lightR + 12);
      grad.addColorStop(0, 'rgba(198,107,255,0.12)');
      grad.addColorStop(1, 'rgba(198,107,255,0)');
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(pulse.x, pulse.y, lightR + 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  drawFlarePulses(ctx) {
    const flare = this.run.predators.find((p) => p.kind === 'flare');
    if (!flare) return;
    if (flare.flarePhase === 0 || flare.flarePhase === 1 || flare.flarePhase === 2) {
      const frame = flare.flarePhase === 0 ? clamp(Math.floor((flare.flareTimer / 0.5) * 2.9), 0, 2) : flare.flarePhase === 1 ? 3 + clamp(Math.floor(((flare.flareTimer - 0.5) / 1.0) * 2.9), 0, 2) : 6 + clamp(Math.floor(((flare.flareTimer - 1.5) / 0.5) * 1.9), 0, 1);
      const scale = flare.flarePhase === 0 ? 1.05 : flare.flarePhase === 1 ? 1.65 : 1.15;
      const img = this.effects.flare[frame];
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = flare.flarePhase === 1 ? 0.92 : 0.55;
      ctx.drawImage(img, flare.pos.x - img.width * scale / 2, flare.pos.y - img.height * scale / 2, img.width * scale, img.height * scale);
      ctx.restore();
    }
  }

  entityVisible(entity) {
    if (entity.kind === 'lure' && entity.visibleTimer <= 0 && !this.isLit(entity.pos.x, entity.pos.y)) return false;
    if (entity.kind === 'listener' && entity.visibleTimer <= 0 && !this.isLit(entity.pos.x, entity.pos.y)) return false;
    if (entity.kind === 'flare' && entity.visibleTimer <= 0 && !this.isLit(entity.pos.x, entity.pos.y)) return false;
    return true;
  }

  isLit(x, y) {
    const p = this.run.player;
    const radius = 96 + 64 * p.brightness;
    if (Math.hypot(x - p.pos.x, y - p.pos.y) <= radius && !lineBlockedByWalls(this.run.maze, p.pos.x, p.pos.y, x, y)) return true;
    if (this.run.sonarPulse && Math.hypot(x - p.pos.x, y - p.pos.y) <= this.run.sonarPulse.range * TILE) return true;
    if (this.run.listenerPulse && Math.hypot(x - this.run.listenerPulse.x, y - this.run.listenerPulse.y) <= 96) return true;
    if (this.run.flarePulse && Math.hypot(x - this.run.flarePulse.x, y - this.run.flarePulse.y) <= 192) return true;
    return false;
  }

  drawEntities(ctx, titleMode = false) {
    const player = this.run.player;
    this.drawPlayer(ctx, player, titleMode);
    for (const p of this.run.predators) this.drawPredator(ctx, p, titleMode);
    if (this.run.drifter) this.drawDrifter(ctx, this.run.drifter);
  }

  drawPlayer(ctx, player, titleMode = false) {
    const framePair = {
      down: [0, 1],
      up: [2, 3],
      left: [4, 5],
      right: [6, 7]
    };
    const frames = framePair[player.facing] ?? framePair.left;
    const img = this.images.glimmerfin[frames[player.anim ? 1 : 0]];
    const lit = titleMode ? 0.4 : 1;
    ctx.save();
    if (!titleMode) {
      const glow = ctx.createRadialGradient(player.pos.x, player.pos.y, 6, player.pos.x, player.pos.y, 50 + player.brightness * 10);
      glow.addColorStop(0, `rgba(70,240,224,${0.3 + player.brightness * 0.2})`);
      glow.addColorStop(1, 'rgba(70,240,224,0)');
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(player.pos.x, player.pos.y, 54, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.globalAlpha = lit;
    drawImageFrame(ctx, img, player.pos.x, player.pos.y);
    ctx.restore();
  }

  predatorSpriteFrame(pred) {
    const dirs = {
      down: [0, 1],
      up: [2, 3],
      left: [4, 5],
      right: [6, 7]
    };
    if (pred.kind === 'lure') {
      if (pred.state !== 'hunt' && pred.anim === 0) return 14;
      if (pred.state !== 'hunt' && pred.anim === 1) return 15;
      if (pred.state === 'patrol') {
        return 8 + (Math.floor(this.time * 7) % 6);
      }
      const pair = dirs[pred.dir ?? 'down'];
      return pair[pred.anim ? 1 : 0];
    }
    const pair = dirs[pred.dir ?? 'down'];
    return pair[pred.anim ? 1 : 0];
  }

  drawPredator(ctx, pred, titleMode = false) {
    const visible = pred.visibleTimer > 0 || this.isLit(pred.pos.x, pred.pos.y) || (pred.kind === 'lure' && pred.state === 'hunt');
    if (!visible && !titleMode) return;
    const frame = this.predatorSpriteFrame(pred);
    const sheet = pred.kind === 'lure' ? this.images.lanternjaw[frame] : pred.kind === 'listener' ? this.images.gloamfin[frame] : this.images.flarefish[frame];
    ctx.save();
    const colors = { lure: LURE, listener: LISTENER, flare: FLARE };
    const glowR = pred.kind === 'lure' ? 20 : pred.kind === 'listener' ? 18 : 18;
    const glow = ctx.createRadialGradient(pred.pos.x, pred.pos.y, 4, pred.pos.x, pred.pos.y, glowR + 18);
    glow.addColorStop(0, `${hexToRgba(colors[pred.kind], 0.28)}`);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(pred.pos.x, pred.pos.y, glowR + 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = pred.visibleTimer > 0 || titleMode ? 1 : 0.82;
    drawImageFrame(ctx, sheet, pred.pos.x, pred.pos.y);
    if (pred.kind === 'lure' && pred.state !== 'hunt') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(255, 209, 102, 0.9)';
      ctx.shadowColor = 'rgba(255, 209, 102, 0.9)';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(pred.pos.x + (pred.dir === 'left' ? -6 : pred.dir === 'right' ? 6 : 0), pred.pos.y - 4, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  drawDrifter(ctx, d) {
    const glow = ctx.createRadialGradient(d.pos.x, d.pos.y, 3, d.pos.x, d.pos.y, 20);
    glow.addColorStop(0, 'rgba(184,245,200,0.35)');
    glow.addColorStop(1, 'rgba(184,245,200,0)');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(d.pos.x, d.pos.y, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#cdeed4';
    ctx.beginPath();
    ctx.ellipse(d.pos.x, d.pos.y, 8, 10, Math.sin(this.time * 4) * 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawHUD(ctx) {
    ctx.save();
    ctx.fillStyle = 'rgba(3, 6, 12, 0.7)';
    ctx.fillRect(0, 0, STAGE_W, HUD_TOP);
    ctx.fillRect(0, HUD_BOTTOM, STAGE_W, STAGE_H - HUD_BOTTOM);
    ctx.fillStyle = TEXT;
    ctx.textBaseline = 'top';
    ctx.font = 'bold 52px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.fillText(String(this.run.score).padStart(5, '0'), 40, 18);
    ctx.fillStyle = SUB;
    ctx.font = '18px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(MODE_LABEL, STAGE_W - 42, 24);
    this.drawLives(ctx);
    this.drawGauges(ctx);
    ctx.fillStyle = ACCENT;
    ctx.font = '22px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`DEPTH ${this.run.depth}`, STAGE_W - 42, 676);
    ctx.restore();
  }

  drawLives(ctx) {
    const y = 688;
    for (let i = 0; i < this.run.lives; i += 1) {
      const img = this.images.glimmerfin[6];
      ctx.save();
      ctx.globalAlpha = 1;
      ctx.drawImage(img, 42 + i * 28, y - 18, 22, 22);
      ctx.restore();
    }
  }

  drawGauges(ctx) {
    const midY = 690;
    const sonarX = 540;
    const inkX = 690;
    ctx.save();
    ctx.fillStyle = SUB;
    ctx.font = '18px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textAlign = 'right';
    ctx.fillText('SONAR', sonarX - 20, midY - 11);
    ctx.fillText('INK', inkX - 20, midY - 11);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(sonarX, midY - 6, 112, 8);
    ctx.fillRect(inkX, midY - 6, 112, 8);
    ctx.fillStyle = SONAR;
    ctx.fillRect(sonarX, midY - 6, 112 * (1 - this.run.sonarCooldown / 3.5), 8);
    ctx.fillStyle = '#a8b2ff';
    ctx.fillRect(inkX, midY - 6, 112 * (1 - this.run.inkCooldown / 8), 8);
    ctx.restore();
  }

  drawDive(ctx) {
    const t = clamp(this.run.diveTimer / DIVE_DELAY, 0, 1);
    ctx.save();
    ctx.fillStyle = `rgba(3, 6, 12, ${0.45 + (1 - t) * 0.2})`;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    ctx.fillStyle = TEXT;
    ctx.textAlign = 'center';
    ctx.font = 'bold 48px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.fillText('DIVE', STAGE_W / 2, 318);
    ctx.font = '20px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.fillStyle = SUB;
    ctx.fillText(String(Math.ceil(t * 3)), STAGE_W / 2, 362);
    ctx.restore();
  }

  drawPause(ctx) {
    this.drawOverlayMenu(ctx, 'PAUSED', PAUSE_MENU, this.pauseIndex);
  }

  drawCleared(ctx) {
    const depth = this.run.depth;
    ctx.save();
    ctx.fillStyle = 'rgba(3, 6, 12, 0.55)';
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    ctx.fillStyle = TEXT;
    ctx.textAlign = 'center';
    ctx.font = 'bold 44px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.fillText(`DEPTH ${depth} CLEARED`, STAGE_W / 2, 330);
    ctx.font = '20px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.fillStyle = SUB;
    ctx.fillText('DESCENDING...', STAGE_W / 2, 372);
    ctx.restore();
  }

  drawOverlayMenu(ctx, title, items, selected) {
    ctx.save();
    ctx.fillStyle = 'rgba(8, 14, 24, 0.92)';
    drawRoundedRect(ctx, 350, 160, 580, 400, 18);
    ctx.fill();
    ctx.strokeStyle = 'rgba(96, 141, 193, 0.22)';
    ctx.stroke();
    ctx.fillStyle = PLAYER;
    ctx.shadowColor = PLAYER;
    ctx.shadowBlur = 18;
    ctx.textAlign = 'center';
    ctx.font = 'bold 58px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.fillText(title, STAGE_W / 2, 230);
    ctx.shadowBlur = 0;
    this.drawMenu(ctx, STAGE_W / 2, 320, items, selected, 66);
    ctx.restore();
  }

  drawGameOver(ctx) {
    ctx.save();
    ctx.fillStyle = 'rgba(3, 6, 12, 0.7)';
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    drawRoundedRect(ctx, 362, 150, 560, 420, 18);
    ctx.fillStyle = 'rgba(11, 16, 28, 0.94)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(96, 141, 193, 0.2)';
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = SUB;
    ctx.font = '20px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.fillText('LOST IN THE DARK', STAGE_W / 2, 214);
    ctx.fillStyle = PLAYER;
    ctx.shadowColor = PLAYER;
    ctx.shadowBlur = 16;
    ctx.font = 'bold 56px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.fillText('GAME OVER', STAGE_W / 2, 278);
    ctx.shadowBlur = 0;
    ctx.fillStyle = TEXT;
    ctx.font = '26px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.fillText(`SCORE ${String(this.run.gameOverScore).padStart(5, '0')}`, STAGE_W / 2, 346);
    ctx.fillStyle = SUB;
    ctx.fillText(`REACHED DEPTH ${this.run.depth}`, STAGE_W / 2, 386);
    this.drawMenu(ctx, STAGE_W / 2, 450, GAMEOVER_MENU, this.gameOverIndex, 62);
    ctx.restore();
  }
}

function hexToRgba(hex, alpha) {
  const r = Number.parseInt(hex.slice(1, 3), 16);
  const g = Number.parseInt(hex.slice(3, 5), 16);
  const b = Number.parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

async function main() {
  const images = await loadAllAssets();
  const effects = buildTintedEffects(images);
  const canvas = document.createElement('canvas');
  canvas.width = STAGE_W;
  canvas.height = STAGE_H;
  document.getElementById('app').appendChild(canvas);
  window.__fathom = new Game(canvas, images, effects);
}

main();
