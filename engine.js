/* OMR reader for the MUAUP School Panakkad sheet (Paper I and Paper II).
   All sheet positions are in points on the A4 page, the same numbers the sheet was drawn with.
   OMR.read({data,width,height}) takes RGBA pixels and returns how full every bubble is. */
(function (root) {
  'use strict';
  const PITCH = 11.54, Y0 = 67.6, LX = 75.6, RX = 550.3, ROWS = 64;
  const T = k => Y0 + PITCH * k;

  // ---------- sheet layout ----------
  const digits = m => {
    const rows = [];
    for (let d = 0; d < 10; d++) rows.push([0, 1, 2, 3, 4, 5].map(i => ({ x: m - 34.2 + (i + .5) * 11.4, y: T(19 + d), r: 4.6, g: 'd' + d })));
    return rows;                                   // rows[digit][column]
  };
  const single = (x, ks) => ks.map(k => [{ x, y: T(k), r: 4.7, g: 'o' }]);
  const LAYOUT = p => {
    const q = [];
    [[98, 0, 15], [189, 15, 15], [279, 30, 10], [354, 40, 10]].forEach(([x0, , n]) => {
      for (let i = 0; i < n; i++) q.push([0, 1, 2, 3].map(j => ({ x: x0 + 25 + j * 12.2, y: T(33 + 2 * i), r: 5.1, g: 'ABCD'[j] })));
    });
    const f = { q, roll: digits(125.5), bk: digits(203.5), set: single(273, [19, 22, 25, 28]) };
    if (p === 1) Object.assign(f, { at: single(340, [18, 19, 20, 21, 22, 23]), bt: single(340, [26, 27, 28]), med: single(404, [18, 19, 20, 21]), gen: single(404, [26, 28]) });
    else Object.assign(f, { med: single(340, [18, 21, 24, 27]), gen: single(404, [20, 24]) });
    return f;
  };

  const med = a => { const s = Array.from(a).sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
  const pct = (a, p) => { const s = Array.from(a).sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : 0; };
  class OmrError extends Error { constructor(code) { super(code); this.code = code; } }

  // ---------- pixels ----------
  function toInk(img) {                            // darkest channel: blue and black pens both read as dark
    const { data, width: w, height: h } = img, g = new Uint8Array(w * h);
    for (let i = 0, j = 0; j < g.length; i += 4, j++) { let m = data[i]; if (data[i + 1] < m) m = data[i + 1]; if (data[i + 2] < m) m = data[i + 2]; g[j] = m; }
    return { g, w, h };
  }
  function binarize({ g, w, h }) {
    const S = new Float64Array((w + 1) * (h + 1)), r = Math.max(12, Math.round(Math.max(w, h) / 38)), b = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w; x++) { s += g[y * w + x]; S[(y + 1) * (w + 1) + x + 1] = S[y * (w + 1) + x + 1] + s; } }
    for (let y = 0; y < h; y++) {
      const a = Math.max(0, y - r), c = Math.min(h, y + r + 1);
      for (let x = 0; x < w; x++) {
        const l = Math.max(0, x - r), e = Math.min(w, x + r + 1);
        const m = (S[c * (w + 1) + e] - S[a * (w + 1) + e] - S[c * (w + 1) + l] + S[a * (w + 1) + l]) / ((c - a) * (e - l));
        b[y * w + x] = g[y * w + x] < m * .74 ? 1 : 0;
      }
    }
    return b;
  }
  function bars(b, w, h) {                         // solid little rectangles that could be timing marks
    const seen = new Uint8Array(w * h), st = new Int32Array(w * h), out = [], M = Math.max(w, h);
    const lo = M / 190, hi = M / 40;
    for (let s = 0; s < b.length; s++) {
      if (!b[s] || seen[s]) continue;
      let n = 0, top = 0, sx = 0, sy = 0, xx = 0, yy = 0, xy = 0; st[top++] = s; seen[s] = 1;
      while (top) {
        const p = st[--top], x = p % w, y = (p / w) | 0; n++; sx += x; sy += y; xx += x * x; yy += y * y; xy += x * y;
        if (x && b[p - 1] && !seen[p - 1]) { seen[p - 1] = 1; st[top++] = p - 1; }
        if (x < w - 1 && b[p + 1] && !seen[p + 1]) { seen[p + 1] = 1; st[top++] = p + 1; }
        if (y && b[p - w] && !seen[p - w]) { seen[p - w] = 1; st[top++] = p - w; }
        if (y < h - 1 && b[p + w] && !seen[p + w]) { seen[p + w] = 1; st[top++] = p + w; }
      }
      if (n < 12 || n > hi * hi) continue;
      const cx = sx / n, cy = sy / n, a = xx / n - cx * cx + 1 / 12, d = yy / n - cy * cy + 1 / 12, c = xy / n - cx * cy;
      const t = Math.sqrt((a - d) * (a - d) / 4 + c * c), l1 = (a + d) / 2 + t, l2 = Math.max(.05, (a + d) / 2 - t);
      const L = Math.sqrt(12 * l1), W = Math.sqrt(12 * l2);
      if (L < lo || L > hi || L / W < 1.6 || L / W > 4.6 || n / (L * W) < .8) continue;
      const th = .5 * Math.atan2(2 * c, a - d);
      out.push({ x: cx, y: cy, L, ux: Math.cos(th), uy: Math.sin(th) });
    }
    return out;
  }
  function chains(c) {                             // marks stacked one above the other at an even pitch
    const n = c.length, par = c.map((_, i) => i), find = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const A = c[i], B = c[j], dx = B.x - A.x, dy = B.y - A.y, D = 3.6 * A.L;
      if (dx > D || dx < -D || dy > D || dy < -D) continue;
      const q = B.L / A.L; if (q < .72 || q > 1.39) continue;
      if (Math.abs(A.ux * B.ux + A.uy * B.uy) < .97) continue;
      const u = Math.abs(dx * A.ux + dy * A.uy), v = Math.abs(-dx * A.uy + dy * A.ux);
      if (v > .7 * A.L && v < 3.5 * A.L && u < .3 * A.L + .06 * v) par[find(i)] = find(j);
    }
    const g = {}; c.forEach((m, i) => (g[find(i)] = g[find(i)] || []).push(m));
    return Object.values(g).filter(a => a.length >= 24).sort((a, b) => b.length - a.length).slice(0, 4);
  }
  function index(ch, dx, dy) {                     // number the marks along the chain, leaving gaps where one is missing
    const s = ch.map(m => ({ m, t: m.x * dx + m.y * dy })).sort((a, b) => a.t - b.t);
    const gaps = []; for (let i = 1; i < s.length; i++) gaps.push(s[i].t - s[i - 1].t);
    const out = [{ k: 0, x: s[0].m.x, y: s[0].m.y }]; let k = 0;
    for (let i = 1; i < s.length; i++) {
      const p = med(gaps.slice(Math.max(0, i - 6), i + 5)), st = Math.round(gaps[i - 1] / p);
      if (st < 1) continue; k += st; out.push({ k, x: s[i].m.x, y: s[i].m.y });
    }
    out.span = k + 1; return out;
  }

  // ---------- page geometry ----------
  function homography(pts) {                       // least squares, [X,Y,x,y] page -> pixels
    const N = pts.length; let mx = 0, my = 0, a = 0, b = 0;
    for (const p of pts) { mx += p[0]; my += p[1]; a += p[2]; b += p[3]; } mx /= N; my /= N; a /= N; b /= N;
    const S = 300, s = pts.reduce((v, p) => v + Math.hypot(p[2] - a, p[3] - b), 0) / N || 1;
    const A = Array.from({ length: 8 }, () => new Float64Array(9));
    const add = r => { for (let i = 0; i < 8; i++) for (let j = 0; j < 9; j++) A[i][j] += r[i] * r[j]; };
    for (const p of pts) {
      const X = (p[0] - mx) / S, Y = (p[1] - my) / S, x = (p[2] - a) / s, y = (p[3] - b) / s;
      add([X, Y, 1, 0, 0, 0, -x * X, -x * Y, x]); add([0, 0, 0, X, Y, 1, -y * X, -y * Y, y]);
    }
    for (let i = 0; i < 8; i++) {
      let p = i; for (let r = i + 1; r < 8; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
      [A[i], A[p]] = [A[p], A[i]]; if (Math.abs(A[i][i]) < 1e-12) return null;
      for (let r = 0; r < 8; r++) if (r !== i) { const f = A[r][i] / A[i][i]; for (let c = i; c < 9; c++) A[r][c] -= f * A[i][c]; }
    }
    const v = A.map((r, i) => r[8] / r[i]);
    return (X, Y) => { X = (X - mx) / S; Y = (Y - my) / S; const w = v[6] * X + v[7] * Y + 1; return [(v[0] * X + v[1] * Y + v[2]) / w * s + a, (v[3] * X + v[4] * Y + v[5]) / w * s + b]; };
  }
  // printed anchors that tell top from bottom
  const DARK = [[86.1, T(0)], [86.1, T(1)], [539.8, T(0)], [539.8, T(1)], [86.1, T(63)], [539.8, T(62)], [539.8, T(63)], [171.6, 69.5], [518, 68], [107.6, 796], [517, 801.5]];
  const LIGHT = [[86.1, T(62)], [539.8, T(61)], [128, 69.5], [128, 800], [480, 804]];

  function locate(img) {
    const ink = toInk(img), { w, h, g } = ink, b = binarize(ink);
    const at = (x, y) => { x = Math.round(x); y = Math.round(y); return x < 0 || y < 0 || x >= w || y >= h ? -1 : b[y * w + x]; };
    const cs = chains(bars(b, w, h));
    if (cs.length < 2) throw new OmrError(cs.length ? 'partial' : 'nosheet');
    let best = null;
    for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
      const c1 = cs[i], c2 = cs[j], L = (c1[0].L + c2[0].L) / 2;
      let ux = 0, uy = 0; for (const m of c1) { const s = m.ux * c1[0].ux + m.uy * c1[0].uy < 0 ? -1 : 1; ux += s * m.ux; uy += s * m.uy; }
      const n = Math.hypot(ux, uy); ux /= n; uy /= n;
      const mid = c => [med(c.map(m => m.x)), med(c.map(m => m.y))], m1 = mid(c1), m2 = mid(c2), sep = Math.hypot(m2[0] - m1[0], m2[1] - m1[1]);
      if (sep < 30 * L || sep > 60 * L) continue;
      for (const sg of [1, -1]) {
        const rx = ux * sg, ry = uy * sg, dx = -ry, dy = rx;   // right and down on the page
        const one = (m2[0] - m1[0]) * rx + (m2[1] - m1[1]) * ry > 0, l = index(one ? c1 : c2, dx, dy), r = index(one ? c2 : c1, dx, dy);
        if (l.span > 66 || r.span > 66) continue;
        for (let a = Math.min(0, ROWS - l.span); a <= Math.max(0, ROWS - l.span); a++) for (let c = Math.min(0, ROWS - r.span); c <= Math.max(0, ROWS - r.span); c++) {
          if (Math.abs(a - c) > 12 && l.span + r.span > 100) continue;
          const pick = (z, o, X) => { const f = z.filter(m => m.k + o >= 0 && m.k + o < ROWS); return [f[0], f[f.length >> 1], f[f.length - 1]].map(m => [X, T(m.k + o), m.x, m.y]); };
          const H = homography(pick(l, a, LX).concat(pick(r, c, RX))); if (!H) continue;
          let ok = 0, out = 0;
          const chk = (X, Y, v, wt) => { const p = H(X, Y), q = at(p[0], p[1]); if (q < 0) out++; else if (q === v) ok += wt; };
          for (let k = 0; k < ROWS; k++) for (const X of [LX, RX]) { chk(X, T(k), 1, 1); if (k) chk(X, T(k - .5), 0, .25); }
          DARK.forEach(d => chk(d[0], d[1], 1, 4)); LIGHT.forEach(d => chk(d[0], d[1], 0, 4));
          const score = ok / (128 + 31.5 + 64);
          if (!best || score > best.score) best = { score, l, r, a, c, out };
        }
      }
    }
    if (!best || best.score < .6) throw new OmrError('nosheet');
    if (best.out > 4) throw new OmrError('partial');
    if (best.score < .9) throw new OmrError('unclear');

    const L = new Array(ROWS).fill(null), R = new Array(ROWS).fill(null), pts = [];
    best.l.forEach(m => { const k = m.k + best.a; if (k >= 0 && k < ROWS) { L[k] = m; pts.push([LX, T(k), m.x, m.y]); } });
    best.r.forEach(m => { const k = m.k + best.c; if (k >= 0 && k < ROWS) { R[k] = m; pts.push([RX, T(k), m.x, m.y]); } });
    const H = homography(pts);
    // what the page's bend leaves over, measured at every timing mark
    const residual = (S, X) => {
      const d = S.map((m, k) => { if (!m) return null; const p = H(X, T(k)); return [m.x - p[0], m.y - p[1]]; });
      const out = [];
      for (let k = 0; k < ROWS; k++) {
        const a = [], b2 = []; for (let r = 1; a.length < 3 && r < 20; r++) { a.length = b2.length = 0; for (let j = Math.max(0, k - r); j <= Math.min(63, k + r); j++) if (d[j]) { a.push(d[j][0]); b2.push(d[j][1]); } }
        out.push([med(a), med(b2)]);
      }
      return out;
    };
    const dl = residual(L, LX), dr = residual(R, RX);
    const map = (X, Y) => {
      const p = H(X, Y), t = (X - LX) / (RX - LX), k = Math.max(0, Math.min(62.999, (Y - Y0) / PITCH)), i = k | 0, f = k - i;
      for (let c = 0; c < 2; c++) p[c] += (1 - t) * (dl[i][c] * (1 - f) + dl[i + 1][c] * f) + t * (dr[i][c] * (1 - f) + dr[i + 1][c] * f);
      return p;
    };
    const p0 = map(200, 400), p1 = map(300, 400), scale = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / 100;
    if (scale < 1.05) throw new OmrError('small');
    // paper brightness, block by block
    const C = Math.max(16, Math.round(scale * 16)), gw = Math.ceil(w / C), gh = Math.ceil(h / C), cell = new Float32Array(gw * gh);
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      const H2 = new Uint32Array(256); let n = 0;
      for (let v = Math.max(0, (y - 1) * C); v < Math.min(h, (y + 2) * C); v += 3) for (let u = Math.max(0, (x - 1) * C); u < Math.min(w, (x + 2) * C); u += 3) { H2[g[v * w + u]]++; n++; }
      let s = 0, t = 255; while (t > 0 && (s += H2[t]) < n * .15) t--; cell[y * gw + x] = Math.max(30, t);
    }
    const white = (x, y) => { x = Math.max(0, Math.min(gw - 1.001, x / C - .5)); y = Math.max(0, Math.min(gh - 1.001, y / C - .5)); const i = x | 0, j = y | 0, a = x - i, c = y - j, k = (u, v) => cell[Math.min(gh - 1, v) * gw + Math.min(gw - 1, u)]; return (k(i, j) * (1 - a) + k(i + 1, j) * a) * (1 - c) + (k(i, j + 1) * (1 - a) + k(i + 1, j + 1) * a) * c; };
    const dark = (x, y) => {                       // 0 paper .. 1 black, bilinear
      if (x < 0 || y < 0 || x >= w - 1 || y >= h - 1) return 0;
      const i = x | 0, j = y | 0, a = x - i, c = y - j, o = j * w + i;
      const v = (g[o] * (1 - a) + g[o + 1] * a) * (1 - c) + (g[o + w] * (1 - a) + g[o + w + 1] * a) * c;
      return Math.max(0, Math.min(1, 1 - v / white(x, y)));
    };
    const D = (X, Y) => { const p = map(X, Y); return dark(p[0], p[1]); };
    const K = med(Array.from({ length: 64 }, (_, k) => (D(LX, T(k)) + D(RX, T(k))) / 2));
    if (K < .35) throw new OmrError('faint');
    // sharpness: how quickly a mark's edge falls off, in points
    let e = 0; for (let k = 4; k < 60; k += 4) e += D(LX, T(k) + 2) > 0 ? Math.abs(D(LX, T(k) + 1) - D(LX, T(k) + 3)) / K : 0; e /= 14;
    return { map, D, K, scale, sharp: e, score: best.score, w, h };
  }

  // ---------- which paper ----------
  // want: the paper chosen on the Scan page (1 or 2), or nothing to find it alone.
  // The sheet itself only overrules the choice when both its printed barcode and its heading say so.
  function paper(s, want) {
    let on = 0, n = 0;                             // the BT heading band exists only on Paper I
    for (let x = 290; x <= 346; x += 1) for (const y of [346, 346.6, 357, 357.6]) { on += s.D(x, y) / s.K; n++; }
    const band = on / n;
    const a = band > .28 ? 1 : 2;
    // the barcode number printed on each paper
    const col = []; for (let y = 496; y <= 630; y += .3) { let v = 0; for (let x = 470; x <= 511; x += 6) v += s.D(x, y); col.push(v / 8); }
    const corr = p => {
      const wd = BARW[p], tot = wd.reduce((q, z) => q + z, 0); let bst = -1;
      for (let o = -3; o <= 3; o += .3) {
        const e = []; let y = 501 + o, i = 0, edge = y + wd[0] * 124 / tot;
        for (let q = 0; q < col.length; q++) { const Y = 496 + q * .3; if (Y < 501 + o || Y > 625 + o) { e.push(0); continue; } while (Y > edge && i < wd.length - 1) edge += wd[++i] * 124 / tot; e.push(i % 2 ? 0 : 1); }
        const me = e.reduce((z, v) => z + v, 0) / e.length, mc = col.reduce((z, v) => z + v, 0) / col.length; let A = 0, B = 0, C = 0;
        e.forEach((v, q) => { A += (v - me) * (col[q] - mc); B += (v - me) ** 2; C += (col[q] - mc) ** 2; });
        bst = Math.max(bst, A / Math.sqrt(B * C + 1e-9));
      }
      return bst;
    };
    const c1 = corr(1), c2 = corr(2), bar = Math.abs(c1 - c2) > .12 && Math.max(c1, c2) > .6 ? (c1 > c2 ? 1 : 2) : 0;
    if (want) return bar && bar === a ? a : want;
    if (bar && bar !== a) throw new OmrError('paper');
    if (!bar && band > .2 && band < .36) throw new OmrError('paper');
    return a;
  }
  // bar and gap widths of the two printed barcodes (Code 128, in modules), top to bottom
  const BARW = { 1: Array.from('2112323321112131132214111321132331112', Number), 2: Array.from('2112321112421231221211242122222331112', Number) };

  // ---------- bubbles ----------
  const RING = Array.from({ length: 14 }, (_, i) => [Math.cos(i * Math.PI / 7), Math.sin(i * Math.PI / 7)]);
  const DISC = []; for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) if (x * x + y * y <= 10) DISC.push([x / 3.17, y / 3.17]);
  function align(s, row) {                         // settle a row of printed circles onto the grid
    let bs = -1e9, bx = 0, by = 0;
    const sc = (dx, dy) => { let v = 0; for (const c of row) for (const [a, b] of RING) v += s.D(c.x + dx + a * c.r, c.y + dy + b * c.r) - .9 * s.D(c.x + dx + a * (c.r + 1.15), c.y + dy + b * (c.r + 1.15)); return v / row.length / 14 / s.K - .004 * (dx * dx + dy * dy); };
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const v = sc(dx, dy); if (v > bs) { bs = v; bx = dx; by = dy; } }
    const X = bx, Y = by; for (let dy = -.6; dy <= .61; dy += .3) for (let dx = -.6; dx <= .61; dx += .3) { const v = sc(X + dx, Y + dy); if (v > bs) { bs = v; bx = X + dx; by = Y + dy; } }
    return [bx, by, bs];
  }
  function fills(s, f) {
    const blocks = [f.q.slice(0, 15), f.q.slice(15, 30), f.q.slice(30, 40), f.q.slice(40, 50), f.roll, f.bk, f.set, f.at, f.bt, f.med, f.gen].filter(Boolean), all = [];
    for (const bl of blocks) {
      const o = bl.map(r => align(s, r)), good = o.filter(v => v[2] > .12);
      bl.forEach((row, i) => {
        const near = o.slice(Math.max(0, i - 2), i + 3).filter(v => v[2] > .12), u = near.length > 1 ? near : good.length ? good : [[0, 0]];
        const dx = med(u.map(v => v[0])), dy = med(u.map(v => v[1]));
        row.forEach(c => { c.ax = c.x + dx; c.ay = c.y + dy; let v = 0; for (const [a, b] of DISC) v += Math.min(1, s.D(c.ax + a * c.r * .74, c.ay + b * c.r * .74) / s.K / .62); c.v = v / DISC.length; all.push(c); });
      });
    }
    const by = {}; all.forEach(c => (by[c.g] = by[c.g] || []).push(c.v));
    const base = {}; for (const k in by) base[k] = Math.min(.34, pct(by[k], .25));
    all.forEach(c => c.f = Math.max(0, Math.min(.99, (c.v - base[c.g]) / (1 - base[c.g]))));
  }
  const hex = rows => rows.map(r => r.map(c => String(Math.round(c.f * 99)).padStart(2, '0')).join('')).join('');

  function read(img, opt) {
    const s = locate(img), p = paper(s, opt?.paper), f = LAYOUT(p); fills(s, f);
    const out = { paper: p, fills: {}, quality: { scale: s.scale, sharp: s.sharp, score: s.score, ink: s.K }, view: s, other: !!opt?.paper && p !== opt.paper };
    for (const k in f) out.fills[k] = hex(f[k]);
    return out;
  }
  // straightened picture of part of the page, for people to look at
  function crop(img, s, x0, y0, x1, y1, z) {
    const W = Math.round((x1 - x0) * z), H = Math.round((y1 - y0) * z), out = new Uint8ClampedArray(W * H * 4), d = img.data, w = img.width, h = img.height, G = 12;
    for (let by = 0; by < H; by += G) for (let bx = 0; bx < W; bx += G) {
      const a = s.map(x0 + bx / z, y0 + by / z), b = s.map(x0 + (bx + G) / z, y0 + by / z), c = s.map(x0 + bx / z, y0 + (by + G) / z), e = s.map(x0 + (bx + G) / z, y0 + (by + G) / z);
      for (let j = 0; j < G && by + j < H; j++) for (let i = 0; i < G && bx + i < W; i++) {
        const u = i / G, v = j / G, X = Math.round((a[0] * (1 - u) + b[0] * u) * (1 - v) + (c[0] * (1 - u) + e[0] * u) * v), Y = Math.round((a[1] * (1 - u) + b[1] * u) * (1 - v) + (c[1] * (1 - u) + e[1] * u) * v);
        const o = ((by + j) * W + bx + i) * 4, q = (Math.max(0, Math.min(h - 1, Y)) * w + Math.max(0, Math.min(w - 1, X))) * 4;
        out[o] = d[q]; out[o + 1] = d[q + 1]; out[o + 2] = d[q + 2]; out[o + 3] = 255;
      }
    }
    return { data: out, width: W, height: H };
  }
  // ---------- the name, one capital letter in each of 32 boxes ----------
  const NX = 88, NW = 451 / 32;
  let net = null;                                  // small letter reader, trained on many handwriting styles (letters.js)
  function loadNet() {
    if (net || !root.LETTERS) return net; const b = atob(root.LETTERS.w), W = new Int8Array(b.length); for (let i = 0; i < b.length; i++) W[i] = b.charCodeAt(i);
    let o = 0; net = root.LETTERS.l.map(l => { const n = l.d.reduce((a, c) => a * c, 1), w = new Float32Array(n); for (let i = 0; i < n; i++) w[i] = W[o + i] * l.s; o += n; return { d: l.d, w, b: l.b }; }); return net;
  }
  function infer(x) {                              // 24 x 24 picture of one letter -> 26 chances
    let H = 24, C = 1; const L = net;
    for (let k = 0; k < 4; k++) {
      const [, , ci, co] = L[k].d, w = L[k].w, y = new Float32Array(H * H * co);
      for (let r = 0; r < H; r++) for (let c = 0; c < H; c++) { const o = (r * H + c) * co; for (let z = 0; z < co; z++) y[o + z] = L[k].b[z];
        for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const R = r + i - 1, Q = c + j - 1; if (R < 0 || Q < 0 || R >= H || Q >= H) continue; for (let u = 0; u < ci; u++) { const v = x[(R * H + Q) * ci + u]; if (!v) continue; const a = ((i * 3 + j) * ci + u) * co; for (let z = 0; z < co; z++) y[o + z] += v * w[a + z]; } }
        for (let z = 0; z < co; z++) if (y[o + z] < 0) y[o + z] = 0; }
      C = co; x = y;
      if (k % 2) { const h = H / 2, p = new Float32Array(h * h * C); for (let r = 0; r < h; r++) for (let c = 0; c < h; c++) for (let z = 0; z < C; z++) { const a = (r * 2 * H + c * 2) * C + z; p[(r * h + c) * C + z] = Math.max(x[a], x[a + C], x[a + H * C], x[a + H * C + C]); } x = p; H = h; }
    }
    for (let k = 4; k < 6; k++) { const [a, b] = L[k].d, w = L[k].w, y = Float32Array.from(L[k].b); for (let i = 0; i < a; i++) if (x[i]) for (let j = 0; j < b; j++) y[j] += x[i] * w[i * b + j]; if (k === 4) for (let j = 0; j < b; j++) if (y[j] < 0) y[j] = 0; x = y; }
    const m = Math.max(...x), e = x.map(v => Math.exp(v - m)), t = e.reduce((a, b) => a + b, 0); return Array.from(e, v => v / t);
  }
  function norm(a) {                               // 30 x 50 samples of one box -> the letter alone, centred; null when the box is empty
    // what is left of the printed box lines at the four edges is not part of the letter
    const wipe = (idx, len, lim) => { let n = 0; for (let i = 0; i < len; i++) if (a[idx(i)] > .3) n++; if (n > len * lim) for (let i = 0; i < len; i++) a[idx(i)] = 0; };
    for (const e of [0, 1, 2, 3]) { wipe(i => e * 30 + i, 30, .75); wipe(i => (49 - e) * 30 + i, 30, .75); wipe(i => i * 30 + e, 50, .72); wipe(i => i * 30 + 29 - e, 50, .72); }
    const N = 1500, seen = new Uint8Array(N); let sum = 0, x0 = 30, x1 = -1, y0 = 50, y1 = -1;
    for (let i = 0; i < N; i++) if (a[i] > .35 && !seen[i]) { const q = [i]; seen[i] = 1; for (let h = 0; h < q.length; h++) { const x = q[h] % 30, y = q[h] / 30 | 0; for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) { const X = x + u, Y = y + v, j = Y * 30 + X; if (X >= 0 && Y >= 0 && X < 30 && Y < 50 && !seen[j] && a[j] > .35) { seen[j] = 1; q.push(j); } } }
      const xs = q.map(v => v % 30), w = Math.max(...xs) - Math.min(...xs); const ys = q.map(v => v / 30 | 0), h = Math.max(...ys) - Math.min(...ys); if (q.length < 7 || (h < 3 && (Math.min(...ys) < 3 || Math.max(...ys) > 46)) || (w < 3 && (Math.min(...xs) < 2 || Math.max(...xs) > 27))) continue; for (const v of q) { sum++; const x = v % 30, y = v / 30 | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
    if (sum < 14) return null; x1++; y1++; const M = Math.max(x1 - x0, y1 - y0); if (M < 13) return null;
    const s = M / 20, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, o = new Float32Array(576), P = (x, y) => x < x0 - 1 || y < y0 - 1 || x > x1 || y > y1 || x < 0 || y < 0 || x > 29 || y > 49 ? 0 : a[y * 30 + x];
    for (let r = 0; r < 24; r++) for (let c = 0; c < 24; c++) { let t = 0; for (const dy of [-.33, 0, .33]) for (const dx of [-.33, 0, .33]) { const Y = cy + (r - 11.5 + dy) * s - .5, X = cx + (c - 11.5 + dx) * s - .5, i = Math.floor(Y), j = Math.floor(X), fy = Y - i, fx = X - j; t += (P(j, i) * (1 - fx) + P(j + 1, i) * fx) * (1 - fy) + (P(j, i + 1) * (1 - fx) + P(j + 1, i + 1) * fx) * fy; } o[r * 24 + c] = Math.min(1, t / 9); }
    return o;
  }
  function name(s) {                               // {text, conf 0..1, low: positions of uncertain letters}
    if (!loadNet()) return { text: '', conf: 0 };
    // settle the box grid: first up and down, then sideways, a quarter of the row at a time
    let dy = 0, bv = -1; for (let d = -2.4; d <= 2.41; d += .3) { let v = 0; for (let x = 90; x < 538; x += 3) v += Math.min(.8, s.D(x, 210 + d)) + Math.min(.8, s.D(x, 232.5 + d)); if (v > bv) { bv = v; dy = d; } }
    const off = [0, 1, 2, 3].map(q => { let b = -1, o = 0; for (let d = -2.4; d <= 2.41; d += .3) { let v = 0; for (let i = q * 8; i <= q * 8 + 8; i++) for (let y = 212; y < 231; y += 1.5) v += Math.min(.5, s.D(NX + i * NW + d, y + dy)); v -= Math.abs(d) * .2; if (v > b) { b = v; o = d; } } return o; });
    const boxes = [], all = [];
    for (let i = 0; i < 32; i++) { const a = new Float32Array(1500), x0 = NX + i * NW + off[i >> 3] + (NW - 12) / 2; for (let r = 0; r < 50; r++) for (let c = 0; c < 30; c++) all.push(a[r * 30 + c] = Math.min(1, s.D(x0 + (c + .5) * .4, 211.25 + dy + (r + .5) * .4) / s.K)); boxes.push(a); }
    const top = Math.max(.42, Math.min(1, pct(all.filter(v => v > .25), .8)));
    const cells = boxes.map(a => { for (let i = 0; i < 1500; i++) a[i] = Math.min(1, a[i] / top); const x = norm(a); return x && infer(x); });
    // settle each word as a whole: a doubtful letter leans towards what usually stands beside its neighbours in names
    const G = root.LETTERS.g, g = (a, b) => G[a * 27 + b] / 15 * .6, words = []; let w = [], conf = 0, n = 0;
    for (const p of [...cells, null]) if (p) w.push(p); else if (w.length) { words.push(w); w = []; }
    const text = words.map(w => {
      if (w.length < 3) return w.map(p => { const m = Math.max(...p); conf += m; n++; return p.indexOf(m); });
      let v = w[0].map((q, b) => Math.log(q + 1e-4) + g(26, b)); const back = [];
      for (let i = 1; i < w.length; i++) { const nv = [], bk = []; for (let b = 0; b < 26; b++) { let bs = -1e9, ba = 0; for (let a = 0; a < 26; a++) { const z = v[a] + g(a, b); if (z > bs) { bs = z; ba = a; } } nv.push(bs + Math.log(w[i][b] + 1e-4)); bk.push(ba); } back.push(bk); v = nv; }
      v = v.map((z, a) => z + g(a, 26)); let b = v.indexOf(Math.max(...v)); const o = [b]; for (let i = back.length - 1; i >= 0; i--) o.unshift(b = back[i][b]); o.forEach((b, i) => { conf += w[i][b]; n++; }); return o;
    }).map(o => o.map(b => String.fromCharCode(65 + b)).join('')).join(' ');
    return { text, conf: n ? conf / n : 0 };
  }
  root.OMR = { read, name, crop, LAYOUT, OmrError };
})(typeof self !== 'undefined' ? self : globalThis);
