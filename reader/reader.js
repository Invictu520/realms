/* Finds and reads the names on the cards in a picture. Runs in a worker, offline, with two small text models from PaddleOCR. */
'use strict';
const HIGH = 48;                 /* the reading model wants lines of this height */
const DOWN = 1 / 1.2;            /* how much redder than plain paper a ribbon has to be */
let find, read, letters;

const mid = (list) => Float64Array.from(list).sort()[list.length >> 1];
/* Only the letters a to z; the ornamental "of" on English cards is read as "&". */
const plain = (s) => s.toLowerCase().replace(/&/g, 'of').replace(/\u00df/g, 'ss').normalize('NFD').replace(/[^a-z]/g, '');

/* ---------- looking up a colour between the pixels ---------- */
function pixel(img, x, y, out) {
  const { width: w, height: h, data: d } = img;
  x = x < 0 ? 0 : x > w - 1 ? w - 1 : x;
  y = y < 0 ? 0 : y > h - 1 ? h - 1 : y;
  const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0;
  const a = (y0 * w + x0) * 4, b = x0 + 1 < w ? a + 4 : a, c = y0 + 1 < h ? w * 4 : 0;
  const p = (1 - fx) * (1 - fy), q = fx * (1 - fy), r = (1 - fx) * fy, s = fx * fy;
  for (let i = 0; i < 3; i++) out[i] = d[a + i] * p + d[b + i] * q + d[a + c + i] * r + d[b + c + i] * s;
}

/* ---------- step 1: where is there text? ---------- */
async function lines(img, area) {
  const f = Math.min(1, Math.sqrt(area / img.width / img.height));
  const W = Math.max(32, Math.round(img.width * f / 32) * 32), H = Math.max(32, Math.round(img.height * f / 32) * 32);
  const n = W * H, x = new Float32Array(3 * n), px = [0, 0, 0], kx = img.width / W, ky = img.height / H;
  for (let i = 0, o = 0; i < H; i++) {
    for (let j = 0; j < W; j++, o++) {
      pixel(img, (j + 0.5) * kx - 0.5, (i + 0.5) * ky - 0.5, px);
      x[o] = (px[2] / 255 - 0.485) / 0.229;           /* the model was trained on blue, green, red */
      x[o + n] = (px[1] / 255 - 0.456) / 0.224;
      x[o + 2 * n] = (px[0] / 255 - 0.406) / 0.225;
    }
  }
  const out = await find.run({ [find.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, H, W]) });
  const map = out[find.outputNames[0]].data;
  const seen = new Uint8Array(n), stack = new Int32Array(n), found = [];
  for (let start = 0; start < n; start++) {
    if (seen[start] || map[start] <= 0.3) continue;
    let top = 0, count = 0, sum = 0;
    const left = new Map(), right = new Map();
    stack[top++] = start; seen[start] = 1;
    while (top) {
      const at = stack[--top], ay = (at / W) | 0, ax = at - ay * W;
      count++; sum += map[at];
      if (!left.has(ay) || ax < left.get(ay)) left.set(ay, ax);
      if (!right.has(ay) || ax > right.get(ay)) right.set(ay, ax);
      for (let dy = -1; dy <= 1; dy++) {
        const yy = ay + dy;
        if (yy < 0 || yy >= H) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = ax + dx, to = yy * W + xx;
          if (xx >= 0 && xx < W && !seen[to] && map[to] > 0.3) { seen[to] = 1; stack[top++] = to; }
        }
      }
    }
    if (count < 12 || sum / count < 0.5) continue;
    const pts = [];
    for (const [y, a] of left) { pts.push([a, y]); if (right.get(y) !== a) pts.push([right.get(y), y]); }
    const box = smallest(hull(pts));
    if (!box || box.h < 3) continue;
    const grow = box.w * box.h * 1.6 / (box.w + box.h);
    box.w += grow; box.h += grow;
    if (box.w < 1.3 * box.h) continue;
    box.kx = kx; box.ky = ky;
    found.push(box);
  }
  return found;
}
function hull(pts) {
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => {
    const h = [];
    for (const p of list) { while (h.length > 1 && turn(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); }
    h.pop();
    return h;
  };
  return half(pts).concat(half(pts.reverse()));
}
/* The smallest rectangle around some points, at any angle; u points along its long side. */
function smallest(pts) {
  let best = null;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!len) continue;
    const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
    let s0 = Infinity, s1 = -Infinity, t0 = Infinity, t1 = -Infinity;
    for (const [x, y] of pts) {
      const s = x * ux + y * uy, t = y * ux - x * uy;
      if (s < s0) s0 = s; if (s > s1) s1 = s; if (t < t0) t0 = t; if (t > t1) t1 = t;
    }
    const area = (s1 - s0) * (t1 - t0);
    if (best && area >= best.area) continue;
    const s = (s0 + s1) / 2, t = (t0 + t1) / 2;
    best = { area, x: s * ux - t * uy, y: s * uy + t * ux, w: s1 - s0, h: t1 - t0, ux, uy };
  }
  if (best && best.w < best.h) { [best.w, best.h] = [best.h, best.w]; [best.ux, best.uy] = [-best.uy, best.ux]; }
  return best;
}

/* ---------- step 2: is it a name, that is, does it stand on a red ribbon? ---------- */
/* Turns the box so that it reads along the given direction. */
function face(box, dir) {
  const way = box.ux * dir[0] + box.uy * dir[1];
  return way < -1e-3 || (Math.abs(way) <= 1e-3 && box.uy > 0) ? { ...box, ux: -box.ux, uy: -box.uy } : box;
}
const point = (b, s, t) => [
  (b.x + b.ux * (s - 0.5) * b.w - b.uy * (t - 0.5) * b.h + 0.5) * b.kx - 0.5,
  (b.y + b.uy * (s - 0.5) * b.w + b.ux * (t - 0.5) * b.h + 0.5) * b.ky - 0.5];
/* The corners of a frame around the box, with some room so that the name stays readable. */
function frame(b) {
  const t = 0.25, s = t * b.h / b.w;
  return [point(b, -s, -t), point(b, 1 + s, -t), point(b, 1 + s, 1 + t), point(b, -s, 1 + t)];
}
function look(img, box) {
  const rows = 14, cols = 48, px = [0, 0, 0], edge = [[], [], []], grey = [];
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      pixel(img, ...point(box, (j + 0.5) / cols, (i + 0.5) / rows), px);
      if (i < 2 || i > rows - 3) for (let c = 0; c < 3; c++) edge[c].push(px[c]);
      else grey.push(0.299 * px[0] + 0.587 * px[1] + 0.114 * px[2]);
    }
  }
  const [r, g, b] = edge.map(mid);
  grey.sort((p, q) => p - q);
  const at = (q) => grey[Math.round(q * (grey.length - 1))];
  box.red = r / (g + b + 1);
  box.dark = at(0.96) + at(0.04) - 2 * at(0.5) < -15;      /* dark letters on something light: rules text */
}
function ribbons(img, boxes) {
  for (const b of boxes) look(img, b);
  const paper = boxes.filter((b) => b.dark && b.red < 1).map((b) => b.red);
  const white = paper.length > 2 ? mid(paper) : 0.5;        /* what white looks like in this light */
  return boxes.filter((b) => white / b.red <= DOWN);
}

/* ---------- step 3: read it ---------- */
async function words(img, box) {
  const wide = box.w * Math.hypot(box.ux * box.kx, box.uy * box.ky), high = box.h * Math.hypot(box.uy * box.kx, box.ux * box.ky);
  const W = Math.min(960, Math.max(HIGH, Math.ceil(HIGH * wide / high))), n = W * HIGH, x = new Float32Array(3 * n), px = [0, 0, 0];
  const fine = Math.max(1, Math.min(4, Math.round(high / HIGH)));
  for (let i = 0, o = 0; i < HIGH; i++) {
    for (let j = 0; j < W; j++, o++) {
      let r = 0, g = 0, b = 0;
      for (let k = 0; k < fine; k++) for (let l = 0; l < fine; l++) {
        pixel(img, ...point(box, (j + (l + 0.5) / fine) / W, (i + (k + 0.5) / fine) / HIGH), px);
        r += px[0]; g += px[1]; b += px[2];
      }
      const f = 2 / 255 / fine / fine;
      x[o] = b * f - 1; x[o + n] = g * f - 1; x[o + 2 * n] = r * f - 1;
    }
  }
  const out = (await read.run({ [read.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, HIGH, W]) }))[read.outputNames[0]];
  const [, steps, size] = out.dims, p = out.data;
  let text = '', last = 0;
  for (let s = 0; s < steps; s++) {
    let best = 0;
    for (let c = 1, o = s * size; c < size; c++) if (p[o + c] > p[o + best]) best = c;
    if (best !== last && best) text += best <= letters.length ? letters[best - 1] : ' ';
    last = best;
  }
  return text;
}

/* ---------- step 4: which card is that? ---------- */
function like(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return 1 - row[b.length] / Math.max(a.length, b.length);
}
/* names: [card, name] pairs; other: words that stand on cards without being a name. */
function match(text, names, other) {
  const w = plain(text);
  if (w.length < 3) return null;
  let best = { k: '', s: 0 }, next = 0;
  for (const [k, name] of names) {
    const s = like(w, name);
    if (s > best.s) { if (k !== best.k) next = best.s; best = { k, s }; }
    else if (k !== best.k && s > next) next = s;
  }
  if (best.s < (w.length > 6 ? 0.72 : 0.85) || (best.s < 0.92 && best.s - next < 0.08) || other.some((o) => like(w, o) >= best.s)) return null;
  return best;
}

/* ---------- all together ---------- */
/* A copy of the picture after some quarter turns clockwise. */
function turned(img, turns) {
  if (!turns) return img;
  const { width: w, height: h } = img, from = new Uint32Array(img.data.buffer), to = new Uint32Array(w * h);
  const W = turns % 2 ? h : w, H = turns % 2 ? w : h;
  for (let y = 0, o = 0; y < H; y++) {
    for (let x = 0; x < W; x++, o++) to[o] = from[turns === 1 ? (h - 1 - x) * w + y : turns === 2 ? (h - 1 - y) * w + w - 1 - x : x * w + w - 1 - y];
  }
  return { width: W, height: H, data: new Uint8ClampedArray(to.buffer) };
}
/* area: how many points to search for text; turn: the quarter turns that made the last picture readable;
   both: also try lines upside down that make no sense. Gives back where each name stands in the picture as it came in. */
async function scan({ img: raw, names, other, area, turn, both }) {
  const t0 = performance.now();
  let img = turned(raw, turn), all = await lines(img, area);
  const upright = all.reduce((n, b) => n + (Math.abs(b.uy) > Math.abs(b.ux) ? -b.w : b.w), 0);
  if (upright < 0) { turn = (turn + 1) % 4; img = turned(raw, turn); all = await lines(img, area); }
  const t1 = performance.now();
  const boxes = ribbons(img, all).sort((a, b) => b.w * b.h - a.w * a.h).slice(0, 40);
  const hits = new Map(), count = [0, 0], { width: w, height: h } = raw, now = turn;
  const back = ([x, y]) => (now === 1 ? [y, h - 1 - x] : now === 2 ? [w - 1 - x, h - 1 - y] : now === 3 ? [w - 1 - y, x] : [x, y]);
  const go = async (list, flip) => {
    const rest = [];
    for (const b of list) {
      const text = await words(img, face(b, [flip ? -1 : 1, 0])), m = match(text, names, other);
      if (!m) { rest.push(b); continue; }
      count[flip]++;
      if (!hits.has(m.k) || hits.get(m.k).s < m.s) hits.set(m.k, { ...m, text, at: frame(b).map(back) });
    }
    return rest;
  };
  const rest = await go(boxes, 0);
  if (both || !hits.size) await go(rest, 1);
  if (count[1] > count[0]) turn = (turn + 2) % 4;
  return { hits: [...hits.values()], turn, tried: boxes.length, find: Math.round(t1 - t0), read: Math.round(performance.now() - t1) };
}

self.onmessage = async ({ data: m }) => {
  try {
    if (m.init) {
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.wasmPaths = { 'ort-wasm-simd.wasm': m.wasm };
      const how = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };
      letters = m.letters;
      find = await ort.InferenceSession.create(m.find, how);
      read = await ort.InferenceSession.create(m.read, how);
      self.postMessage({ id: m.id });
    } else {
      const names = m.names.map(([k, n]) => [k, plain(n)]), other = m.other.map(plain);
      self.postMessage({ id: m.id, ...(await scan({ ...m, names, other, img: { width: m.width, height: m.height, data: new Uint8ClampedArray(m.data) } })) });
    }
  } catch (e) {
    self.postMessage({ id: m.id, error: String((e && e.message) || e) });
  }
};
