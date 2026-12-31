/* Report cards. REPORT.make(students, info, progress) returns the bytes of an A4 PDF, one page for each student.
   student: {name, roll, papers: [{title, total, max, rank, parts: [{t, lang, score, max, n, ok, bad, inv, blank}], q: [{n, k, on, st}]}], missing: [text]} */
const REPORT = (() => {
  const W = 595.28, H = 841.89, L = 42, R = W - 42;
  async function kit(H) {                          // drawing tools for one document whose pages are H high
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

    return { doc, C, plain, text, box, line, num, width, page: (w, h) => pg = doc.addPage([w, h]), circle: (x, y, r, col) => pg.drawCircle({ x, y: H - y, size: r, color: C[col] }) };
  }
  async function make(students, info, progress) {
    const { doc, C, plain, text, box, line, num, width, page } = await kit(H); let pg;
    for (let i = 0; i < students.length; i++) {
      const s = students[i]; pg = page(W, H);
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
          let bx = 212; const bw = R - 62 - bx; if (!x.man) for (const [n, c] of [[x.ok, 'blue'], [x.bad, 'pink'], [x.inv, 'rose'], [x.blank, 'line']]) if (n) { box(bx, y - 9, bw * n / x.n - 1.2, 10, c); bx += bw * n / x.n; }
          y += 13; await text(212, y, x.man ? 'Mark corrected by the teacher' : `${x.ok} correct,  ${x.bad} wrong,  ${x.inv} invalid,  ${x.blank} not answered`, 'r', 9, 'dim');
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
  /* Rank list, A4 on its side. list: [{rank, roll, name, p: {1: {s: [[subject, language, score, max]], t}, 2: …}, wait: {paper: true}, open, total}], best first */
  async function ranks(list, info) {
    const PW = 841.89, PH = 595.28, l = 30, r = PW - 30, { doc, plain, text, box, line, num, circle, page } = await kit(PH);
    const nameX = l + 100, first = 270, cw = 57, sw = 52, half = cw * 3 + sw, tx = first + half * 2, left = i => first + (i > 2 ? half : 0) + cw * (i % 3), mid = i => left(i) + cw / 2, rowH = 25; let y = 0, start = 0;
    const sum = info.max.reduce((a, b) => a + b, 0);
    async function head(top) {
      page(PW, PH);
      if (top) { box(0, 0, PW, 92, 'navy'); for (let x = 9; x < PW; x += 17) box(x, 82, 7, 10, 'white'); const loc = !plain.test(info.school + info.title); await text(l, loc ? 36 : 40, info.school, 'd', loc ? 21 : 25, 'white', 'l', 480); await text(l, loc ? 66 : 63, info.exam, 'r', 11.5, 'pale', 'l', 480); await text(r, loc ? 36 : 40, info.title, 'd', loc ? 18 : 21, 'white', 'r', 280); await text(r, loc ? 66 : 63, 'Mark list by rank  ·  ' + info.date, 'r', 11.5, 'pale', 'r', 280); y = 106; }
      else { await text(l, 30, `${info.title}  ·  ${info.date}`, 'b', 10.5, 'dim', 'l', 480); await text(r, 30, info.school, 'b', 10.5, 'dim', 'r', 280); y = 40; }
      start = y; box(l, y, first - l, 62, 'navy'); box(first, y, half, 20, 'blue'); box(first + half, y, half, 20, 'pink'); box(first, y + 20, half * 2, 42, 'navy'); box(tx, y, r - tx, 62, 'navy');
      await text(first + half / 2, y + 14.5, 'Paper I', 'd', 14, 'white', 'c'); await text(first + half * 1.5, y + 14.5, 'Paper II', 'd', 14, 'white', 'c');
      for (const p of [0, 1]) { await text(first + half * (p + 1) - sw / 2, y + 38, p ? 'Paper II' : 'Paper I', 'b', 9.4, 'white', 'c', sw - 6); await text(first + half * (p + 1) - sw / 2, y + 55, 'out of ' + num(info.max.slice(p * 3, p * 3 + 3).reduce((a, b) => a + b, 0)), 'r', 7.6, 'pale', 'c'); }
      await text(l + 21, y + 37, 'Rank', 'b', 11, 'white', 'c'); await text(l + 48, y + 37, 'Roll no.', 'b', 11, 'white'); await text(nameX, y + 37, 'Name', 'b', 11, 'white'); await text((tx + r) / 2, y + 34, 'Total', 'b', 12.5, 'white', 'c'); await text((tx + r) / 2, y + 50, 'out of ' + num(sum), 'r', 8.5, 'pale', 'c');
      const S = info.subjects.flat(); for (let i = 0; i < 6; i++) { const m = S[i].match(/^(.*?) (\(.*\)|\S+)$/); if (m) { await text(mid(i), y + 32, m[1], 'b', 9.4, 'white', 'c', cw - 6); await text(mid(i), y + 43, m[2], 'b', 9.4, 'white', 'c', cw - 6); } else await text(mid(i), y + 38, S[i], 'b', 9.4, 'white', 'c', cw - 6); await text(mid(i), y + 55, 'out of ' + num(info.max[i]), 'r', 7.6, 'pale', 'c'); }
      y += 62;
    }
    const foot = () => { for (const p of [0, 1]) for (let i = 1; i < 4; i++) line(first + half * p + cw * i, start + 62, first + half * p + cw * i, y, 'line', .6); line(first + half, start + 62, first + half, y, 'dim', 1); line(first, start + 62, first, y, 'dim', 1); line(tx, start + 62, tx, y, 'dim', 1); line(l, start, l, y, 'line'); line(r, start, r, y, 'line'); line(l, y, r, y, 'navy', 1.2); };
    await head(true);
    for (let k = 0; k < list.length; k++) {
      const o = list[k]; if (y + rowH > PH - 34) { foot(); await head(false); }
      if (k % 2) box(l, y, r - l, rowH, 'soft'); const b = y + 16.5;
      if (o.rank && o.rank <= 3) { circle(l + 21, y + rowH / 2, 9.6, 'pink'); await text(l + 21, b, o.rank, 'b', 11.5, 'white', 'c'); } else await text(l + 21, b, o.rank || '–', 'b', 11.5, 'ink', 'c');
      await text(l + 48, b, o.roll, 'r', 10.5, 'dim'); await text(nameX, b, o.name || 'Name not entered', 'b', 11.5, o.name ? 'ink' : 'dim', 'l', first - nameX - 8);
      for (const p of [1, 2]) { const d = o.p[p]; for (let j = 0; j < 3; j++) { const x = mid((p - 1) * 3 + j); if (!d) { await text(x, b, o.wait[p] ? 'Check' : '–', 'r', 9.5, o.wait[p] ? 'pink' : 'dim', 'c'); continue; } const [, lang, score] = d.s[j]; await text(x, lang ? b - 3.6 : b, num(score), 'b', 12, 'ink', 'c'); if (lang) await text(x, b + 4.6, lang, 'r', 6.8, 'dim', 'c'); } await text(first + half * p - sw / 2, b + .5, d ? num(d.t) : o.wait[p] ? 'Check' : '–', 'd', d ? 13.5 : 9.5, d ? p === 1 ? 'blue' : 'pink' : 'dim', 'c'); }
      await text((tx + r) / 2, b + 1.5, o.open ? '–' : num(o.total), 'd', 16, 'navy', 'c'); y += rowH;
    }
    foot();
    const n = []; if (list.some(o => !o.open && (!o.p[1] || !o.p[2]))) n.push('A dash means that paper was not scanned; it counts as 0.'); if (list.some(o => o.open)) n.push('Check: that sheet is not corrected yet, so the student has no rank.'); if (info.lost) n.push(`${info.lost} sheet${info.lost > 1 ? 's' : ''} without a clear roll number ${info.lost > 1 ? 'are' : 'is'} left out.`);
    if (n.length) await text(l, y + 15, n.join(' '), 'r', 8.8, 'dim', 'l', r - l);
    const f = doc.getPages(); const font = await doc.embedFont(PDFLib.StandardFonts.Helvetica); f.forEach((q, i) => q.drawText(`Page ${i + 1} of ${f.length}`, { x: r - 60, y: 14, size: 8.5, font, color: PDFLib.rgb(.35, .4, .5) }));
    doc.setTitle(`${info.title} rank list`); return doc.save();
  }
  return { make, ranks };
})();
