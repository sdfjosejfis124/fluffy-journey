export const COLS = 8;
export const ROWS = 9;
export const TYPES = [
  { id: 'R', name: '빨간 젤리' }, { id: 'B', name: '파란 사각형' },
  { id: 'Y', name: '노란 옥수수' }, { id: 'H', name: '분홍 하트' },
  { id: 'P', name: '보라 사각형' }, { id: 'G', name: '초록 원' }
];

function runs(board) {
  const found = [];
  function scan(start, step, length) {
    for (let first = 0; first < length;) {
      let end = first + 1;
      const value = board[start + first * step];
      while (end < length && board[start + end * step] === value) end++;
      if (value && end - first >= 3) {
        found.push(Array.from({ length: end - first }, (_, i) => start + (first + i) * step));
      }
      first = end;
    }
  }
  for (let row = 0; row < ROWS; row++) scan(row * COLS, 1, COLS);
  for (let col = 0; col < COLS; col++) scan(col, COLS, ROWS);
  return found;
}

export function matches(board) {
  return new Set(runs(board).flat());
}

export function adjacent(a, b) {
  return a >= 0 && b >= 0 && a < COLS * ROWS && b < COLS * ROWS &&
    Math.abs(a % COLS - b % COLS) + Math.abs(Math.floor(a / COLS) - Math.floor(b / COLS)) === 1;
}

export function swapped(board, a, b) {
  const next = board.slice();
  [next[a], next[b]] = [next[b], next[a]];
  return next;
}

export function recommendations(board) {

  const options = [];
  for (let a = 0; a < board.length; a++) {
    for (const b of [a + 1, a + COLS]) {
      if (!adjacent(a, b) || !board[a] || !board[b] || board[a] === board[b]) continue;
      const cells = [...new Set(runs(swapped(board, a, b)).filter(run => run.includes(a) || run.includes(b)).flat())];
      if (cells.length) options.push({ a, b, cells });
    }
  }
  return options.sort((x, y) => y.cells.length - x.cells.length || x.a - y.a || x.b - y.b);
}

function randomType(random) {
  return TYPES[Math.floor(random() * TYPES.length)].id;
}

export function newBoard(random = Math.random) {
  while (true) {
    const board = [];
    for (let i = 0; i < COLS * ROWS; i++) {
      const col = i % COLS;
      const allowed = TYPES.filter(({ id }) =>
        !(col >= 2 && board[i - 1] === id && board[i - 2] === id) &&
        !(i >= 2 * COLS && board[i - COLS] === id && board[i - 2 * COLS] === id));
      board.push(allowed[Math.floor(random() * allowed.length)].id);
    }
    if (recommendations(board).length) return board;
  }
}

export function playMove(board, a, b, random = Math.random) {
  if (!adjacent(a, b) || board[a] === board[b]) return null;
  const next = swapped(board, a, b);
  let hit = matches(next);
  if (!hit.has(a) && !hit.has(b)) return null;
  let score = 0;
  for (let round = 0; hit.size && round < 100; round++) {
    score += hit.size;
    for (let col = 0; col < COLS; col++) {
      let write = ROWS - 1;
      for (let row = ROWS - 1; row >= 0; row--) {
        const pos = row * COLS + col;
        if (!hit.has(pos)) next[write-- * COLS + col] = next[pos];
      }
      while (write >= 0) next[write-- * COLS + col] = randomType(random);
    }
    hit = matches(next);
  }
  const reshuffled = hit.size > 0 || !recommendations(next).length;
  return { board: reshuffled ? newBoard(random) : next, score, reshuffled };
}

export function perspective(points) {
  if (points.length !== 4 || points.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y))) {
    throw new Error('모서리 네 곳을 지정해 주세요.');
  }
  const [a, b, c, d] = points;
  for (let i = 0; i < 4; i++) {
    const p = points[i], q = points[(i + 1) % 4], r = points[(i + 2) % 4];
    if ((q.x - p.x) * (r.y - q.y) - (q.y - p.y) * (r.x - q.x) <= 1) {
      throw new Error('왼쪽 위부터 시계 방향으로, 서로 떨어진 네 모서리를 지정해 주세요.');
    }
  }
  const dx1 = b.x - c.x, dx2 = d.x - c.x, dx3 = a.x - b.x + c.x - d.x;
  const dy1 = b.y - c.y, dy2 = d.y - c.y, dy3 = a.y - b.y + c.y - d.y;
  const denominator = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / denominator;
  const h = (dx1 * dy3 - dx3 * dy1) / denominator;
  return (u, v) => {
    const scale = 1 + g * u + h * v;
    return {
      x: (a.x + (b.x - a.x + g * b.x) * u + (d.x - a.x + h * d.x) * v) / scale,
      y: (a.y + (b.y - a.y + g * b.y) * u + (d.y - a.y + h * d.y) * v) / scale
    };
  };
}

export function rectify(source, points, cellSize = 40) {
  const map = perspective(points);
  const width = COLS * cellSize, height = ROWS * cellSize;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = map((x + 0.5) / width, (y + 0.5) / height);
      const sx = Math.min(source.width - 1, Math.max(0, Math.round(p.x)));
      const sy = Math.min(source.height - 1, Math.max(0, Math.round(p.y)));
      const from = (sy * source.width + sx) * 4, to = (y * width + x) * 4;
      data.set(source.data.subarray(from, from + 4), to);
    }
  }
  return { data, width, height };
}

function hue(r, g, b, max, span) {
  if (max === r) return (60 * (g - b) / span + 360) % 360;
  if (max === g) return 120 + 60 * (b - r) / span;
  return 240 + 60 * (r - g) / span;
}

export function recognize(image) {
  const cell = image.width / COLS;
  const result = [];
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const votes = { R: 0, B: 0, Y: 0, H: 0, P: 0, G: 0 };
      let warmLeft = 0, warmRight = 0;
      for (let y = 2; y < cell - 2; y++) {
        for (let x = 2; x < cell - 2; x++) {
          const offset = ((row * cell + y) * image.width + col * cell + x) * 4;
          const r = image.data[offset], g = image.data[offset + 1], b = image.data[offset + 2];
          const max = Math.max(r, g, b), span = max - Math.min(r, g, b);
          if (max < 85 || span < 55 || span / max < 0.38) continue;
          const angle = hue(r, g, b, max, span);
          if (angle >= 17 && angle < 78) votes.Y++;
          else if (angle >= 78 && angle < 165) votes.G++;
          else if (angle >= 165 && angle < 246) votes.B++;
          else if (angle >= 265 && angle < 328) votes.P++;
          else if (angle >= 328 || angle < 17) {
            if (angle >= 335 && b >= r * 0.43 && r >= 140) votes.H++;
            else votes.R++;
            if ((x < cell * 0.43 && y < cell * 0.43) || (x > cell * 0.57 && y > cell * 0.57)) warmLeft++;
            if ((x > cell * 0.57 && y < cell * 0.43) || (x < cell * 0.43 && y > cell * 0.57)) warmRight++;
          }
        }
      }
      // A diagonal jelly fills opposite quadrants more unevenly than a heart.
      const shape = (warmLeft - warmRight) / Math.max(1, warmLeft + warmRight);
      const warm = votes.R + votes.H;
      votes.R = Math.max(0, votes.R + warm * shape * 0.65);
      votes.H = Math.max(0, votes.H - warm * shape * 0.65);
      const [best, next] = Object.entries(votes).sort((a, b) => b[1] - a[1]);
      const margin = best[1] ? (best[1] - next[1]) / best[1] : 0;
      const coverage = Math.min(1, best[1] / (cell * cell * 0.35));
      result.push({ id: best[1] ? best[0] : null, confidence: margin * coverage,
        uncertain: best[1] < cell * cell * 0.15 || margin < 0.18 });
    }
  }
  return result;
}