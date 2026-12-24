/* Report cards. REPORT.make(students, info, progress) returns the bytes of an A4 PDF, one page for each student.
   student: {name, roll, papers: [{title, total, max, rank, parts: [{t, lang, score, max, n, ok, bad, inv, blank}], q: [{n, k, on, st}]}], missing: [text]} */
const REPORT = (() => {
  const W = 595.28, H = 841.89, L = 42, R = W - 42;
  async function make(students, info, progress) {
    const { PDFDocument, rgb, degrees } = PDFLib, doc = await PDFDocument.create(); doc.registerFontkit(fontkit);
    const hex = h => rgb(...[1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255)), C = { navy: hex('#14264a'), ink: hex('#0f1830'), dim: hex('#5a6580'), blue: hex('#2450d8'), pink: hex('#e0246f'), soft: hex('#f1f3f8'), line: hex('#d3d9e6'), rose: hex('#f7b9d1'), white: rgb(1, 1, 1), pale: hex('#c3cde4') };
    const load = async n => doc.embedFont(await (await fetch(`assets/${n}.ttf`)).arrayBuffer(), { subset: true });
    const F = { r: await load('figtree-400'), b: await load('figtree-650'), d: await load('league-spartan-700') }, plain = /^[\x20-\x7e\u2013\u2014\u2018\u2019\u00b7\u00d7\u2026]*$/, pics = new Map();
    let pg;
    const width = (s, f, z) => F[f].widthOfTextAtSize(s, z);
    // text(x, baseline from the top, ...). Letters outside the built-in fonts, such as Malayalam, are drawn as a sharp picture
    async function text(x, y, s, f, z, col = 'ink', a = 'l', max = 0) {
      s = String(s).replace(/\s+/g, ' ');
      if (plain.test(s)) { let w = width(s, f, z); if (max && w > max) { z *= max / w; w = max; } pg.drawText(s, { x: x - (a === 'r' ? w : a === 'c' ? w / 2 : 0), y: H - y, size: z, font: F[f], color: C[col] }); return w; }
      const id = [s, f, z, col].join('|'); let p = pics.get(id);
      if (!p) { const k = 6, c = document.createElement('canvas'), q = c.getContext('2d'), ft = `${f === 'r' ? 400 : 700} ${z * k}px ${f === 'd' ? '"League Spartan",' : ''}Figtree,"Noto Sans Malayalam","Nirmala UI",Manjari,sans-serif`; q.font = ft; c.width = Math.ceil(q.measureText(s).width) + 8; c.height = Math.ceil(z * k * 1.7); q.font = ft; const { red, green, blue } = C[col]; q.fillStyle = `rgb(${[red, green, blue].map(v => Math.round(v * 255)).join()})`; q.fillText(s, 4, z * k * 1.15); const b = await new Promise(r => c.toBlob(r, 'image/png')); p = { im: await doc.embedPng(await b.arrayBuffer()), w: c.width / k, h: c.height / k }; pics.set(id, p); }
      const m = max && p.w > max ? max / p.w : 1, w = p.w * m; pg.drawImage(p.im, { x: x - (a === 'r' ? w : a === 'c' ? w / 2 : 0), y: H - y - p.h * m + z * 1.15 * m, width: w, height: p.h * m }); return w;
    }
    const box = (x, y, w, h, col) => pg.drawRectangle({ x, y: H - y - h, width: w, height: h, color: C[col] });
    const line = (x0, y0, x1, y1, col, t = .7) => pg.drawLine({ start: { x: x0, y: H - y0 }, end: { x: x1, y: H - y1 }, thickness: t, color: C[col] });
    const num = v => String(Math.round(v * 100) / 100);

    for (let i = 0; i < students.length; i++) {
      const s = students[i]; pg = doc.addPage([W, H]);
      // heading
      box(0, 0, W, 118, 'navy'); for (let x = 9; x < W; x += 17) box(x, 107, 7, 11, 'white');
      const loc = !plain.test(info.school); await text(L, loc ? 44 : 50, info.school, 'd', loc ? 23 : 27, 'white', 'l', R - L); await text(L, loc ? 82 : 73, info.exam, 'r', 12, 'pale', 'l', R - L - 120); await text(R, loc ? 82 : 73, 'Report card', 'b', 12, 'white', 'r');
      // student and total
      const T = s.papers.reduce((a, p) => a + p.total, 0), M = s.papers.reduce((a, p) => a + p.max, 0), mw = width('/' + num(M), 'b', 17);
      await text(R, 186, '/' + num(M), 'b', 17, 'dim', 'r'); const tw = await text(R - mw - 3, 186, num(T), 'd', 62, 'navy', 'r'), room = R - mw - tw - L - 26;
      await text(L, 160, s.name || 'Name not entered', 'd', 27, 'ink', 'l', room); await text(L, 181, `Roll number ${s.roll}`, 'b', 12, 'dim');
      await text(R, 203, `${M ? Math.round(T / M * 1000) / 10 : 0}%`, 'b', 12, 'blue', 'r'); if (s.missing.length) await text(L, 200, s.missing.join('. ') + '.', 'r', 10.5, 'dim');
      let y = 218;
      for (const p of s.papers) {
        line(L, y, R, y, 'ink', 1.4); y += 23; await text(L, y, p.title, 'd', 17); const a = `${num(p.total)} of ${num(p.max)}${p.rank ? `  ·  Rank ${p.rank}` : ''}`; await text(R, y, a, 'b', 12.5, 'ink', 'r'); y += 9;
        for (const x of p.parts) {
          y += 19; const w = await text(L, y, x.t, 'b', 12); if (x.lang) await text(L + w + 6, y, x.lang, 'r', 11, 'dim');
          const m2 = width('/' + num(x.max), 'r', 10.5); await text(R, y, '/' + num(x.max), 'r', 10.5, 'dim', 'r'); await text(R - m2 - 2, y, num(x.score), 'd', 18, 'ink', 'r');
          let bx = 212; const bw = R - 62 - bx; for (const [n, c] of [[x.ok, 'blue'], [x.bad, 'pink'], [x.inv, 'rose'], [x.blank, 'line']]) if (n) { box(bx, y - 9, bw * n / x.n - 1.2, 10, c); bx += bw * n / x.n; }
          y += 13; await text(212, y, `${x.ok} correct,  ${x.bad} wrong,  ${x.inv} invalid,  ${x.blank} not answered`, 'r', 9, 'dim');
        }
        y += 15; const cw = (R - L) / 25;
        for (let r = 0; r < 2; r++) {
          box(L, y, R - L, 38, 'soft');
          for (let c = 0; c < 25; c++) {
            const q = p.q[r * 25 + c], cx = L + (c + .5) * cw, cy = y + 19.5; await text(cx, y + 9, q.n, 'r', 6.8, 'dim', 'c');
            const col = { ok: 'blue', bad: 'pink', inv: 'rose' }[q.st]; pg.drawCircle({ x: cx, y: H - cy, size: 6.4, color: col ? C[col] : C.white, borderColor: C[col || 'dim'], borderWidth: .7 });
            if (q.st === 'inv') { line(cx - 3, cy - 3, cx + 3, cy + 3, 'pink', 1.4); line(cx + 3, cy - 3, cx - 3, cy + 3, 'pink', 1.4); } else if (q.st !== 'blank') await text(cx, cy + 3, q.on.length === 1 ? 'ABCD'[q.on[0]] : '+', 'b', 8.6, 'white', 'c');
            if (q.st !== 'ok' && q.k !== '*') await text(cx, y + 35, q.k, 'b', 7.6, 'blue', 'c');
          }
          y += 42;
        }
        y += 12;
      }
      await text(L, y, 'Blue: correct.  Pink: wrong.  Cross: more than one bubble, no mark.  Empty: not answered.  The small letter below is the right answer.', 'r', 8.6, 'dim', 'l', R - L);
      for (const [x, t] of [[L, 'Class teacher'], [L + 181, 'Head of school'], [L + 362, 'Parent']]) { line(x, 795, x + 149, 795, 'dim'); await text(x, 808, t, 'r', 10, 'dim'); }
      if (progress && i % 5 === 4) { progress(i + 1); await new Promise(r => setTimeout(r)); }
    }
    doc.setTitle(students.length === 1 ? `Report card ${students[0].roll}` : 'Report cards'); return doc.save();
  }
  return { make };
})();
