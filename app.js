'use strict';
{
const $ = id => document.getElementById(id), esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const L4 = 'ABCD', LANG = { at: ['Malayalam', 'Tamil', 'Kannada', 'Arabic', 'Urdu', 'Sanskrit'], bt: ['Malayalam', 'Tamil', 'Kannada'], med: ['Malayalam', 'English', 'Tamil', 'Kannada'], gen: ['Male', 'Female'], set: ['A', 'B', 'C', 'D'] };
const PARTS = { 1: [{ c: 'A', t: '1st Language (AT)', a: 0, n: 15, lang: 'at' }, { c: 'B', t: '1st Language (BT)', a: 15, n: 15, lang: 'bt' }, { c: 'C', t: 'Mathematics', a: 30, n: 20 }], 2: [{ c: 'A', t: 'English', a: 0, n: 15 }, { c: 'B', t: 'Basic Science', a: 15, n: 15 }, { c: 'C', t: 'Social Science', a: 30, n: 20 }] };
const PN = { 1: 'Paper I', 2: 'Paper II' };
const ERR = { nosheet: 'No OMR sheet found. Take the photo again with the black marks on both sides fully visible.', partial: 'Part of the sheet is outside the picture. Take it again with all four edges showing.', unclear: 'The marks along the edges are not clear. Take it again without shadows or folds. Only sheets made in the Sheets page can be read.', small: 'The picture is too small. Move closer and take it again.', faint: 'The picture is too faint. Take it again in better light.', paper: 'Could not tell whether this is Paper I or Paper II. Choose Paper I or Paper II at the top of the Scan page and add it again.', file: 'This file could not be opened. Use JPG, PNG or PDF.' };

// ---------- data ----------
const HOSTED = !!window.claude?.use;              // true inside Claude, false on GitHub Pages or any other site
const DEF = { school: 'MUAUP School Panakkad', name: 'C M Kids Scholarship (U P) Examination – 2026', caps1: true, mark: 1, neg: 0, sets: ['A'], hi: 50, at: '', bt: '', caps: {}, auto: true, rank: false, title: 'Model Exam', head: 'USS Exam Result', exam: 'first', pass: '' };   // pass: SHA-256 of the admin password, set on first use. Never write one here, this file is public
let cfg = { ...DEF }, keys = {}, roster = [], sheets = new Map(), session = [], sample = null, dls = null, db = null, rosterMap = new Map();
// For joining devices: when every single setting, key and published exam last changed, and which sheets were deleted
let meta = { roster: 0, dead: {}, s: { cfg: {}, keys: {}, pubs: {} } };
let goog = { url: '', key: '', rev: '', dirty: false, skew: 0, last: 0 };
const now = () => Date.now() + (goog.skew || 0);  // Google's clock, so a device with a wrong clock cannot win by mistake
let base = { cfg: {}, keys: {} };
const flat = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, JSON.stringify(v)]));
const rebase = () => { base = { cfg: flat(cfg), keys: flat(keys) }; };
const stamp = (kind, o) => { const f = flat(o), b = base[kind]; for (const k of new Set([...Object.keys(f), ...Object.keys(b)])) if (f[k] !== b[k]) meta.s[kind][k] = now(); base[kind] = f; };

// One small database in this browser. Each document has its own key, the same names the online store uses.
const box = name => { let p; const open = () => p = p || new Promise((r, j) => { const o = indexedDB.open(name, 1); o.onupgradeneeded = () => o.result.createObjectStore('p'); o.onsuccess = () => r(o.result); o.onerror = () => j(o.error); });
  const run = (m, f) => open().then(d => new Promise((r, j) => { const t = d.transaction('p', m), q = f(t.objectStore('p')); if (m === 'readonly') q.onsuccess = () => r(q.result); else t.oncomplete = () => r(true); t.onerror = t.onabort = () => j(t.error || q.error); }));
  return { get: k => run('readonly', s => s.get(k)), keys: () => run('readonly', s => s.getAllKeys()), all: () => run('readonly', s => s.getAll()), set: (k, v) => run('readwrite', s => s.put(v, k)), del: k => run('readwrite', s => s.delete(k)), clear: () => run('readwrite', s => s.clear()) }; };
const disk = box('omr-data');
const chain = {}, next = {};
function put(path, val) {                       // one write at a time per document, newest wins
  next[path] = { val: val && JSON.parse(JSON.stringify(val)) }; if (chain[path]) return;
  chain[path] = (async () => {
    try { while (next[path]) { const n = next[path]; delete next[path]; if (db) n.val ? await db.doc(path).set(n.val) : await db.doc(path).delete(); else n.val ? await disk.set(path, n.val) : await disk.del(path); } }
    catch (e) { console.error(e); toast('Could not save. Download a backup from Settings now.'); }
    delete chain[path];
  })();
}
const saveMeta = () => { if (!db) put('exam/meta', meta); googleSoon(); };
const saveCfg = () => { put('exam/config', cfg); stamp('cfg', cfg); saveMeta(); }, saveKeys = () => { put('exam/keys', keys); stamp('keys', keys); saveMeta(); }, saveRoster = () => { put('exam/students', { list: roster }); meta.roster = now(); saveMeta(); };
const saveSheet = s => { s.upd = now(); put('sheets/' + s.id, s); googleSoon(); };
const dropSheet = id => { sheets.delete(id); put('sheets/' + id, null); idb.del(id).catch(() => {}); meta.dead[id] = 1; saveMeta(); };
const setRoster = l => { roster = l; rosterMap = new Map(l.map(x => { const i = x.indexOf('\t'); return [x.slice(0, i), x.slice(i + 1)]; })); };
// scanned pictures stay in this browser only
const idb = box('omr-pictures');
const goodSheet = s => s && /^[a-z0-9]+$/.test(s.id) && [1, 2].includes(s.paper) && s.fills && Object.values(s.fills).every(v => /^\d*$/.test(v)) && (!s.nameImg || /^data:image\/jpeg;base64,[\w+/=]+$/.test(s.nameImg));

// ---------- reading a sheet's fill levels into answers and marks ----------
const nums = s => (s || '').match(/../g)?.map(Number) || [];
function choose(a) {                             // {i: chosen or -1, many, doubt}
  const hi = cfg.hi, lo = Math.min(18, hi - 12), on = [], mid = []; a.forEach((v, i) => v >= hi ? on.push(i) : v >= lo && mid.push(i));
  return { on, i: on.length === 1 ? on[0] : -1, many: on.length > 1, doubt: on.length < 2 && mid.length > 0 };
}
const keyId = (p, set, c, lang) => ['k', p, set, c].concat(lang ? [lang] : []).join('_');
function digitsOf(s) { const a = nums(s); let out = '', ok = true; for (let c = 0; c < 6; c++) { const r = choose(a.filter((_, i) => i % 6 === c)); if (r.i < 0 || r.doubt) ok = false; out += r.i < 0 ? (r.many ? '*' : '_') : r.i; } return { v: out, ok }; }
function grade(s, K = keys, C = cfg) {
  const fx = s.fix || {}, f = s.fills, r = { s, iss: [], parts: [], q: [] };
  const man = c => { const v = fx.m?.[c]; return typeof v === 'number' && v >= 0 ? v : null; }, allMan = PARTS[s.paper].every(p => man(p.c) != null);   // marks typed by the teacher, instead of the counted ones
  const rd = digitsOf(f.roll); r.roll = fx.roll ?? rd.v; r.rollOk = fx.roll != null ? /^\d{6}$/.test(fx.roll) : rd.ok; if (!r.rollOk) r.iss.push('Roll number is not clear');
  r.bk = digitsOf(f.bk).v;
  const pick = (k, def) => { if (fx[k]) return { v: fx[k], ok: true }; const c = choose(nums(f[k])); return c.i >= 0 && !c.doubt ? { v: LANG[k][c.i], ok: true } : c.i < 0 && !c.many && !c.doubt && def ? { v: def, ok: true, def: true } : { v: c.i >= 0 ? LANG[k][c.i] : '', ok: false }; };
  const lang = (k, def, T) => {                  // corrected by hand, else chosen on the Scan page, else the bubble
    const b = pick(k, def), c = s.sel?.[k]; if (fx[k] || !c) { if (!b.ok && man(k === 'at' ? 'A' : 'B') == null) r.iss.push(T + ' language is not clear'); return b.v; }
    const m = choose(nums(f[k])), own = m.i >= 0 ? LANG[k][m.i] : ''; if (own && own !== c) r.iss.push(`${T} language: ${c} was chosen, but the sheet says ${own}`); return c;
  };
  const st = pick('set', C.sets.length === 1 ? C.sets[0] : ''); r.set = st.v;
  if (allMan) { /* the set only chooses the answer key */ } else if (!st.ok) r.iss.push('Question set is not clear'); else if (!C.sets.includes(st.v)) r.iss.push(`Set ${st.v} is not switched on in Settings`);
  if (s.paper === 1) { r.at = lang('at', C.at, 'AT'); r.bt = lang('bt', C.bt, 'BT'); }
  r.med = pick('med').v; r.gen = pick('gen').v;
  r.name = fx.name || (r.rollOk && rosterMap.get(r.roll)) || s.ai || s.rd || ''; r.nameFrom = fx.name ? 'fix' : rosterMap.get(r.roll) && r.rollOk ? 'list' : s.ai ? 'ai' : s.rd ? 'rd' : '';
  const Q = nums(f.q); let doubts = 0, noKey = [];
  for (const p of PARTS[s.paper]) {
    const lang = p.lang ? r[p.lang] : '', key = (r.set && (!p.lang || lang) && K[keyId(s.paper, r.set, p.c, lang)]) || '', full = key.length === p.n && !key.includes('.');
    const o = { ...p, lang, ok: 0, bad: 0, blank: 0, inv: 0, full }; let m = 0, rights = 0;
    for (let i = 0; i < p.n; i++) {
      const n = p.a + i, c = choose(Q.slice(n * 4, n * 4 + 4)), k = key[i] || '.', o1 = { n: n + 1, k, on: c.on }; let fxq = fx.q && fx.q[n + 1];
      if (fxq) { o1.fixed = true; o1.on = fxq === '-' ? [] : [...fxq].map(x => L4.indexOf(x)); }
      const got = o1.on.length === 1 ? L4[o1.on[0]] : ''; if (!fxq && c.doubt && man(p.c) == null) { o1.doubt = true; doubts++; }
      if (o1.on.length > 1) { o1.st = 'inv'; o.inv++; } else if (!got) { o1.st = 'blank'; o.blank++; } else if (k === '.') o1.st = 'nokey'; else if (k === '*' || got === k) { o1.st = 'ok'; o.ok++; } else { o1.st = 'bad'; o.bad++; }
      if (k === '*' && o1.st !== 'ok') { if (o1.st === 'inv') o.inv--; else o.blank--; o.ok++; o1.st = 'ok'; o1.free = true; }
      if (o1.st === 'ok') rights++; if (o1.st === 'bad') m -= C.neg; r.q.push(o1);
    }
    const cap = Math.min(p.n, +C.caps[s.paper + p.c] || p.n); o.max = cap * C.mark; o.score = Math.round((Math.min(rights, cap) * C.mark + m) * 100) / 100;
    o.auto = full ? o.score : null; if (man(p.c) != null) { o.man = true; o.full = true; o.score = Math.min(man(p.c), o.max); }
    if (!o.full) noKey.push(p.t + (lang ? ' ' + lang : '')); r.parts.push(o);
  }
  if (doubts) r.iss.push(`${doubts} doubtful mark${doubts > 1 ? 's' : ''} in the answers`);
  if (noKey.length) { r.noKey = true; r.iss.push('Answer key not complete: ' + noKey.join(', ')); }
  r.total = Math.round(r.parts.reduce((a, p) => a + p.score, 0) * 100) / 100; r.max = r.parts.reduce((a, p) => a + p.max, 0); return r;
}
const byId = (a, b) => a.s.id < b.s.id ? -1 : 1;   // the same order on every device
function gradeAll() {
  const g = [...sheets.values()].map(s => grade(s)), seen = {};
  g.forEach(r => { if (r.rollOk) (seen[r.s.paper + r.roll] = seen[r.s.paper + r.roll] || []).push(r); });
  // Paper I and Paper II of one student carry one name: the best reading of the two
  const kid = {}, w = r => ({ fix: 9, ai: 5, rd: (r.s.rc || 0) / 100 }[r.nameFrom] || 0); [...g].sort(byId).forEach(r => { if (r.rollOk && r.name && r.nameFrom !== 'list' && !(kid[r.roll] && w(kid[r.roll]) >= w(r))) kid[r.roll] = { name: r.name, nameFrom: r.nameFrom, s: r.s }; });
  g.forEach(r => { const k = r.rollOk && kid[r.roll]; if (k && r.nameFrom !== 'list' && r.nameFrom !== 'fix') { r.name = k.name; r.nameFrom = k.nameFrom; } });
  Object.values(seen).forEach(a => a.length > 1 && a.forEach(r => { r.dup = true; r.iss.push('Another sheet has the same roll number'); })); return g;
}

// Saving a name once puts it in the student list, so every sheet of that roll number shows it
function setName(r, v) {
  v = v.replace(/[\t\n]+/g, ' ').trim().slice(0, 60); if (!v) return; if (!r.rollOk) { r.s.fix = { ...r.s.fix, name: v }; return saveSheet(r.s); }
  sheets.forEach(s => { if (s.fix?.name && grade(s).roll === r.roll) { s.fix = { ...s.fix }; delete s.fix.name; saveSheet(s); } });
  setRoster([...roster.filter(x => !x.startsWith(r.roll + '\t')), r.roll + '\t' + v].sort()); saveRoster();
}

// ---------- small helpers ----------
let tt; function toast(t) { $('toast').textContent = t; $('toast').hidden = false; clearTimeout(tt); tt = setTimeout(() => $('toast').hidden = true, 4200); }
const seg = (el, items, cur, fn, multi) => { el.innerHTML = items.map(([v, t]) => `<button type="button" data-v="${esc(v)}" aria-pressed="${multi ? cur.includes(v) : cur === v}">${esc(t)}</button>`).join(''); el.onclick = e => { const b = e.target.closest('button'); if (b) fn(b.dataset.v); }; };
const sure = (b, fn) => { const t = b.textContent; b.onclick = () => { if (b.dataset.sure) { delete b.dataset.sure; b.textContent = t; fn(); } else { b.dataset.sure = 1; b.textContent = 'Sure? Press again'; setTimeout(() => { delete b.dataset.sure; b.textContent = t; }, 4000); } }; };
async function save(name, text, type) {
  const data = new Blob([text], { type });
  if (dls) { try { await dls.save({ filename: name, data }); } catch (e) { console.warn(e); toast('The file was not saved.'); } return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(data); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const pixels = (src, w, h, max = 2000) => { const k = Math.min(1, max / Math.max(w, h)), c = canvas(Math.round(w * k), Math.round(h * k)), x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height); return x.getImageData(0, 0, c.width, c.height); };
const toCanvas = im => { const c = canvas(im.width, im.height); c.getContext('2d').putImageData(new ImageData(im.data, im.width, im.height), 0, 0); return c; };
const tick = () => new Promise(r => setTimeout(r, 0));

// ---------- scanning ----------
let pdfjs; const script = u => new Promise((r, j) => { const s = document.createElement('script'); s.src = u; s.onload = r; s.onerror = j; document.head.append(s); });
async function* images(file) {
  if (/pdf$/i.test(file.type) || /\.pdf$/i.test(file.name)) {
    if (!pdfjs) { await script('vendor/pdf.min.js'); await script('vendor/pdf.worker.min.js'); pdfjs = window.pdfjsLib; pdfjs.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js'; }
    const d = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
    for (let i = 1; i <= d.numPages; i++) { const p = await d.getPage(i), v0 = p.getViewport({ scale: 1 }), v = p.getViewport({ scale: 2000 / Math.max(v0.width, v0.height) }), c = canvas(Math.round(v.width), Math.round(v.height)); await p.render({ canvasContext: c.getContext('2d'), viewport: v }).promise; yield { img: pixels(c, c.width, c.height), label: `${file.name}, page ${i}`, pages: d.numPages }; }
    return;
  }
  const u = URL.createObjectURL(file);
  try { const im = new Image(); im.src = u; await im.decode(); yield { img: pixels(im, im.naturalWidth, im.naturalHeight), label: file.name }; } finally { URL.revokeObjectURL(u); }
}
const PX = { x: 60, y: 8, w: 507, h: 807 };
function build(img, r) {
  const pic = toCanvas(OMR.crop(img, r.view, PX.x, PX.y, PX.x + PX.w, PX.y + PX.h, 1.55)), nm = toCanvas(OMR.crop(img, r.view, 87, 208.5, 540, 234, 1.7));
  const s = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), at: Date.now(), paper: r.paper, fills: r.fills, nameImg: nm.toDataURL('image/jpeg', .55), wrote: inked(nm) };
  try { const n = OMR.name(r.view); if (n.text.replace(/ /g, '').length > 1 && n.conf >= .55) { s.rd = n.text; s.rc = Math.round(n.conf * 100); } } catch (e) { console.warn(e); }
  if (r.paper === 1 && (slang.at || slang.bt)) s.sel = Object.fromEntries(Object.entries(slang).filter(x => x[1]));
  return { s, pic };
}
function inked(c) { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0, t = 0; const pw = c.width / 453, step = 451 / 32; for (let i = 0; i < 32; i++) { const x0 = Math.round((1 + (i + .25) * step) * pw), x1 = Math.round((1 + (i + .75) * step) * pw); for (let y = Math.round(c.height * .25); y < c.height * .75; y++) for (let x = x0; x < x1; x++) { t++; if (Math.min(d[(y * c.width + x) * 4], d[(y * c.width + x) * 4 + 1]) < 120) n++; } } return n / t > .004; }
async function keep(img, r) {
  const { s, pic } = build(img, r); sheets.set(s.id, s); session.unshift(s.id);
  pic.toBlob(b => b && idb.set(s.id, b).catch(() => {}), 'image/jpeg', .72); saveSheet(s); return s;
}
async function scan(files) {
  if (!files.length) return; $('work').hidden = false; $('bfile').disabled = $('bcam').disabled = true; let ok = 0, bad = 0, other = 0; const fresh = [], np = { 1: 0, 2: 0 };
  for (let i = 0; i < files.length; i++) {
    const f = files[i]; $('wtext').textContent = `Reading ${i + 1} of ${files.length}…`; $('prog').firstChild.style.width = i / files.length * 100 + '%'; await tick(); let done = 0;
    try {
      for await (const p of images(f)) {
        await tick();
        try { const r = OMR.read(p.img, { paper: +spaper }); fresh.push(await keep(p.img, r)); ok++; np[r.paper]++; if (r.other) other++; } catch (e) { bad++; if (!e.code) console.error(e); session.unshift({ err: ERR[e.code] || ERR.unclear, label: p.label }); }
        done++; if (p.pages) $('wtext').textContent = `${f.name}: ${done} of ${p.pages} pages read`; draw();
      }
    } catch (e) { console.error(e); bad++; session.unshift({ err: ERR.file, label: f.name }); draw(); }
  }
  $('prog').firstChild.style.width = '100%'; $('wtext').textContent = `${ok} sheet${ok === 1 ? '' : 's'} read.` + (ok ? ` Paper I: ${np[1]}. Paper II: ${np[2]}.` : '') + (other ? ` ${other} sheet${other > 1 ? 's were' : ' was'} really ${PN[3 - spaper]} and saved as ${PN[3 - spaper]}.` : '') + (bad ? ` ${bad} must be taken again.` : ''); $('bfile').disabled = $('bcam').disabled = false;
  if (cfg.auto) readNames(fresh);
}

// ---------- which paper is being scanned ----------
let spaper = '0'; try { const v = localStorage.getItem('omr-scan-paper'); if (['1', '2'].includes(v)) spaper = v; } catch {}
function setPaper(v) { spaper = v; try { localStorage.setItem('omr-scan-paper', v); } catch {} drawLang(); }
function drawPaper() {
  $('sp').innerHTML = [['1', 'Paper I', 'Languages and Mathematics'], ['2', 'Paper II', 'English, Basic Science, Social Science'], ['0', 'Both, mixed', 'The app finds the paper by itself']].map(([v, t, d]) => `<button type="button" data-p="${v}" aria-pressed="${v === spaper}"><b>${t}</b><small>${d}</small></button>`).join('');
  $('cl-p').innerHTML = [['1', 'Paper I'], ['2', 'Paper II'], ['0', 'Both, mixed']].map(([v, t]) => `<option value="${v}" ${v === spaper ? 'selected' : ''}>${t}</option>`).join(''); document.querySelectorAll('.lang1').forEach(e => e.hidden = spaper === '2');
  const no = spaper === '1' ? [PARTS[1][2]] : PARTS[2].concat(spaper === '0' ? [PARTS[1][2]] : []), miss = no.filter(x => !cfg.sets.some(t => { const v = keys[keyId(PARTS[1].includes(x) ? 1 : 2, t, x.c)] || ''; return v.length === x.n && !v.includes('.'); }));
  $('spk').innerHTML = miss.length ? `Answer key missing: ${miss.map(x => x.t).join(', ')}. Sheets can be scanned now, and the marks appear when the key is added. <a href="#keys">Add the key</a>` : ''; $('spk').hidden = !miss.length;
}
$('sp').onclick = e => { const b = e.target.closest('button'); if (b) { setPaper(b.dataset.p); $('sp').querySelector('[aria-pressed=true]').focus(); } }; $('cl-p').onchange = e => setPaper(e.target.value);

// ---------- the language of the Paper I sheets being scanned ----------
let slang = { at: '', bt: '' }; try { const v = JSON.parse(localStorage.getItem('omr-scan-language')); for (const k of ['at', 'bt']) if (LANG[k].includes(v?.[k])) slang[k] = v[k]; } catch {}
const keyFull = (k, l) => cfg.sets.some(t => { const p = PARTS[1].find(x => x.lang === k), v = keys[keyId(1, t, p.c, l)] || ''; return v.length === p.n && !v.includes('.'); });
function setLang(k, v) { slang[k] = v; try { localStorage.setItem('omr-scan-language', JSON.stringify(slang)); } catch {} drawLang(); }
function drawLang() {
  drawPaper();
  for (const k of ['at', 'bt']) {
    $('sl-' + k).innerHTML = `<button type="button" data-l="" aria-pressed="${!slang[k]}">From the sheet<small>Reads the bubble</small></button>` + LANG[k].map(l => `<button type="button" data-l="${l}" class="${keyFull(k, l) ? 'done' : ''}" aria-pressed="${slang[k] === l}">${l}<small>${keyFull(k, l) ? 'Key ready' : 'No key'}</small></button>`).join('');
    $('cl-' + k).innerHTML = '<option value="">From the sheet</option>' + LANG[k].map(l => `<option ${slang[k] === l ? 'selected' : ''}>${l}</option>`).join('');
  }
  const no = ['at', 'bt'].filter(k => slang[k] && !keyFull(k, slang[k])); $('slnow').innerHTML = no.length ? `There is no complete key for ${no.map(k => `${k.toUpperCase()} ${slang[k]}`).join(' and ')} yet. <a href="#keys">Add the key</a>` : ''; $('slnow').hidden = !no.length;
}
for (const k of ['at', 'bt']) { $('sl-' + k).onclick = e => { const b = e.target.closest('button'); if (b) { setLang(k, b.dataset.l); $('sl-' + k).querySelector('[aria-pressed=true]').focus(); } }; $('cl-' + k).onchange = e => setLang(k, e.target.value); }

// ---------- live camera ----------
let stream = null;
async function camera() {
  try { if (!navigator.mediaDevices?.getUserMedia) throw 0; stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 2560 }, height: { ideal: 1440 } }, audio: false }); }
  catch { $('shot').click(); toast('Live camera is not available here. Take a photo instead.'); return; }
  const v = $('vid'); v.srcObject = stream; $('cam').hidden = false; $('cmsg').textContent = 'Show the whole sheet'; await v.play().catch(() => {});
  let prev = '', last = '', n = 0; const got = [];
  const sig = r => { const s = { paper: r.paper, fills: r.fills }, g = grade(s); return r.paper + g.roll + g.q.map(q => q.on.join('') || '-').join('|'); };
  while (stream) {
    await new Promise(r => setTimeout(r, 180)); if (!stream || !v.videoWidth) continue;
    try {
      const img = pixels(v, v.videoWidth, v.videoHeight), r = OMR.read(img, { paper: +spaper }), k = sig(r);
      if (k === last) $('cmsg').textContent = `${n} done. Place the next sheet`;
      else if (k === prev) { last = k; n++; const s = await keep(img, r); got.push(s); const g = gradeAll().find(x => x.s.id === s.id); $('cam').classList.add('ok'); setTimeout(() => $('cam').classList.remove('ok'), 700); navigator.vibrate?.(80); $('cmsg').textContent = `${PN[s.paper]}${g.at ? ` ${g.at}, ${g.bt}` : ''} · ${g.name || g.roll} · ${g.total}/${g.max}`; draw(); await new Promise(r => setTimeout(r, 900)); }
      else $('cmsg').textContent = 'Hold still…'; prev = k;
    } catch (e) { prev = ''; if (e.code) $('cmsg').textContent = n && e.code === 'nosheet' ? `${n} done. Place the next sheet` : { nosheet: 'Show the whole sheet', partial: 'Show the whole sheet', small: 'Move a little closer', faint: 'Not enough light' }[e.code] || 'Hold it straight, without shadow'; else { console.error(e); } }
  }
  if (cfg.auto) readNames(got);
}
const stopCam = () => { stream?.getTracks().forEach(t => t.stop()); stream = null; $('vid').srcObject = null; $('cam').hidden = true; };

// ---------- handwritten names ----------
const needName = s => s.wrote && s.nameImg && !s.ai && ['', 'rd'].includes(grade(s).nameFrom); let naming = false;
async function readNames(list) {
  list = list.filter(needName); if (!list.length || !sample || naming) return;
  try { if (!(await sample.limits()).images) return; } catch { return; }
  naming = true; draw();
  try {
    for (let i = 0; i < list.length; i += 6) {
      const part = list.slice(i, i + 6), images = part.map(s => { const b = atob(s.nameImg.split(',')[1]); return new Blob([Uint8Array.from(b, c => c.charCodeAt(0))], { type: 'image/jpeg' }); });
      const a = await sample.json(`Each of the ${part.length} images is the name row of a school answer sheet from Kerala: 32 boxes with one handwritten letter per box and an empty box between name parts. Transcribe each name exactly as written (usually English capitals). Do not guess missing letters; use "" if you cannot read it. Reply with only a JSON array of ${part.length} strings, in image order.`, { images });
      if (Array.isArray(a) && a.length === part.length) part.forEach((s, j) => { const v = typeof a[j] === 'string' ? a[j].trim().slice(0, 40) : ''; if (v && sheets.has(s.id)) { s.ai = v; saveSheet(s); } }); draw();
    }
  } catch (e) { console.warn(e); if (e.code === 'not_granted' || e.code === 'sampling_disabled') sample = null; toast('Names could not be read. Try again from Results.'); }
  naming = false; draw();
}

// ---------- drawing the pages ----------
let view = 'both', rev = false, kp = 1, ks = 'A', klang = { at: 'Malayalam', bt: 'Malayalam' };
const chip = r => r.iss.length ? `<span class="tag bad">Check</span>` : '<span class="tag">Ready</span>';
const whoE = r => r.name ? esc(r.name) : '<span class="dim">No name yet</span>';
const fmt = n => String(Math.round(n * 100) / 100);
// The name as the student wrote it, beside what the scanner read. Saving it once is enough for both papers
const nameBox = r => r.nameFrom === 'list' || r.nameFrom === 'fix' ? '' : `<form class="nmb" data-nm="${r.s.id}">${r.s.nameImg ? `<img alt="Name as written on the sheet" src="${r.s.nameImg}">` : ''}<label>${r.name ? 'Name read from the handwriting. Correct it if needed.' : 'The name could not be read. Type it once.'}<span class="row"><input type="text" value="${esc(r.name)}" maxlength="60" autocomplete="off" autocapitalize="characters"><button class="btn save">Save name</button></span></label></form>`;
document.addEventListener('submit', e => { const f = e.target.closest?.('[data-nm]'); if (!f) return; e.preventDefault(); const r = gradeAll().find(x => x.s.id === f.dataset.nm), v = f.querySelector('input').value; if (!r) return; if (!v.trim()) return toast('Type the name first.'); f.querySelector('input').blur(); setName(r, v); draw(); toast(r.rollOk ? 'Name saved for this roll number.' : 'Name saved for this sheet.'); });
// Name, roll number and the mark of each subject, to correct what was not read well
const edOpen = new Set();
const markBox = p => `<label>${p.t}<small>out of ${fmt(p.max)}${p.man ? ' · corrected' : ''}</small><input type="number" data-m="${p.c}" min="0" max="${p.max}" step="any" inputmode="decimal" value="${p.full ? fmt(p.score) : ''}"></label>`;
const editBox = r => { const ask = !r.rollOk || !['list', 'fix'].includes(r.nameFrom); return `<details class="ed" data-dz="${r.s.id}" ${ask || edOpen.has(r.s.id) ? 'open' : ''}><summary>Edit name, roll number and marks</summary><form class="nmb" novalidate data-ed="${r.s.id}">${r.s.nameImg ? `<img alt="Name as written on the sheet" src="${r.s.nameImg}">` : ''}${!r.rollOk ? '<p class="warn">The roll number is not clear. Type all 6 digits.</p>' : ''}${!r.name ? '<p class="warn">The name could not be read. Type it once.</p>' : ask ? '<p>Name read from the handwriting. Correct it if needed.</p>' : ''}<div class="edg"><label class="wn">Name<input type="text" data-e="name" value="${esc(r.name)}" maxlength="60" autocomplete="off" autocapitalize="characters"></label><label>Roll number<input type="text" data-e="roll" value="${esc(r.roll)}" inputmode="numeric" maxlength="6" autocomplete="off"></label></div><div class="edg m">${r.parts.map(markBox).join('')}</div><div class="row"><button class="btn save">Save</button></div></form></details>`; };
const setMark = (s, r, c, txt) => {               // an empty box goes back to the counted mark
  const p = r.parts.find(x => x.c === c), t = String(txt).trim(), m = { ...s.fix?.m }; if (t === (p.full ? fmt(p.score) : '')) return true;
  const v = Number(t); if (t && !(v >= 0 && v <= p.max)) { toast(`${p.t}: type a mark from 0 to ${fmt(p.max)}.`); return false; }
  if (!t || v === p.auto) delete m[c]; else m[c] = Math.round(v * 100) / 100; s.fix = { ...s.fix, m }; if (!Object.keys(m).length) delete s.fix.m; return true;
};
$('log').addEventListener('input', e => { const f = e.target.closest('[data-ed]'); if (f) f.dataset.dirty = 1; });
$('log').addEventListener('toggle', e => { const d = e.target; if (d.matches?.('.ed')) d.open ? edOpen.add(d.dataset.dz) : edOpen.delete(d.dataset.dz); }, true);
$('log').addEventListener('submit', e => {
  const f = e.target.closest('[data-ed]'); if (!f) return; e.preventDefault(); const s = sheets.get(f.dataset.ed), r = gradeAll().find(x => x.s.id === f.dataset.ed); if (!s || !r) return;
  const name = f.querySelector('[data-e=name]').value.trim(), roll = f.querySelector('[data-e=roll]').value.trim(), moved = roll !== r.roll;
  if (!/^\d{6}$/.test(roll)) { f.querySelector('[data-e=roll]').focus(); return toast('The roll number needs all 6 digits.'); }
  const old = s.fix; for (const i of f.querySelectorAll('[data-m]')) if (!setMark(s, r, i.dataset.m, i.value)) { s.fix = old; i.focus(); return; }
  if (moved || !r.rollOk) s.fix = { ...s.fix, roll }; saveSheet(s);
  const typed = name !== r.name, q = grade(s); if (name && (typed || (!moved && ['ai', 'rd'].includes(r.nameFrom)))) setName(q, name);   // with a new roll number, an untouched name may belong to somebody else
  delete f.dataset.dirty; document.activeElement?.blur(); edOpen.delete(s.id); draw(); const z = gradeAll().find(x => x.s.id === s.id); toast(z?.dup ? 'Saved. Another sheet of this paper has the same roll number, so check both.' : 'Saved.');
});
function drawLog(G) {
  if ($('log').contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;   // somebody is typing
  const kept = [...$('log').querySelectorAll('[data-dirty]')].map(f => [f.dataset.ed, [...f.querySelectorAll('input')].map(i => i.value)]);   // typed but not saved yet
  const pair = {}; G.forEach(r => { if (r.rollOk) (pair[r.roll] = pair[r.roll] || {})[r.s.paper] = r; }); const both = r => { const o = pair[r.roll]; if (!o) return ''; if (!o[1] || !o[2]) return `<span class="pair dim">${PN[o[1] ? 2 : 1]} is not scanned yet</span>`; return `<span class="pair">Paper I <b class="num">${fmt(o[1].total)}</b> + Paper II <b class="num">${fmt(o[2].total)}</b> = <b class="num">${fmt(o[1].total + o[2].total)}/${fmt(o[1].max + o[2].max)}</b></span>`; };
  const by = new Map(G.map(r => [r.s.id, r])), it = session.filter(x => x.err || by.has(x)).slice(0, 60); $('logempty').hidden = it.length > 0;
  $('log').innerHTML = it.map(x => x.err ? `<li class="err"><b>${esc(x.label)}</b><br>${x.err}</li>` : (r => { const inv = r.q.filter(q => q.st === 'inv').length; return `<li><button data-id="${r.s.id}"><span class="t fig num">${r.parts.some(p => p.full) ? fmt(r.total) : '–'}<small>/${fmt(r.max)}</small></span><span><b>${whoE(r)}</b> <span class="dim num">${esc(r.roll)} · ${PN[r.s.paper]}</span><span class="subs">${r.parts.map(p => `<span>${p.t}${p.lang ? ' ' + esc(p.lang) : ''} <b class="num">${p.full ? fmt(p.score) : '–'}</b></span>`).join('')}${inv ? `<span>Invalid <b class="num">${inv}</b></span>` : ''}</span>${both(r)}</span>${chip(r)}</button>${editBox(r)}</li>`; })(by.get(x))).join('');
  kept.forEach(([id, v]) => { const f = $('log').querySelector(`[data-ed="${id}"]`); if (f) { f.closest('details').open = true; f.dataset.dirty = 1; f.querySelectorAll('input').forEach((i, n) => i.value = v[n]); } });
  const kids = new Set(G.filter(r => r.rollOk).map(r => r.roll)).size, rv = G.filter(r => r.iss.length).length, kn = Object.values(keys).filter(k => k && !k.includes('.')).length;
  $('stats').innerHTML = [['results', G.length, 'sheets scanned'], ['students', kids, 'students'], ['results', rv, 'need checking'], ['keys', kn, 'key parts ready']].map(([h, n, t]) => `<a href="#${h}"><strong class="fig num">${n}</strong><span class="dim">${t}</span></a>`).join('');
}
const steps = v => [...new Set(v)].sort((a, b) => b - a);          // equal marks share a rank and the next mark takes the very next rank: 1, 1, 2
function ranks(rows) { const v = steps(rows.filter(r => r.fin).map(r => r.tot)); rows.forEach(r => r.rank = r.fin ? v.indexOf(r.tot) + 1 : ''); return rows; }
function rowsFor(G, v = view) {
  if (v !== 'both') return ranks(G.filter(r => r.s.paper === +v).map(r => ({ id: r.s.id, roll: r.roll, name: r.name, set: r.set, cells: r.parts.map(p => p.full ? p.score : null), langs: r.parts.map(p => p.lang), tot: r.total, max: r.max, fin: !r.iss.length, iss: r.iss, inv: r.q.filter(q => q.st === 'inv').length, at: r.s.at })));
  const m = new Map(); G.forEach(r => { const k = r.rollOk ? r.roll : r.s.id; if (!m.has(k)) m.set(k, {}); const o = m.get(k); if (!o[r.s.paper] || r.s.at > o[r.s.paper].s.at) o[r.s.paper] = r; });
  return ranks([...m.values()].map(o => { const a = o[1], b = o[2], x = a || b, iss = [...(a?.iss || []), ...(b?.iss || [])], miss = [a ? '' : 'No Paper I', b ? '' : 'No Paper II'].filter(Boolean); const c = r => r ? r.parts.map(p => p.full ? p.score : null) : [null, null, null]; return { id: x.s.id, ids: [a?.s.id, b?.s.id], roll: x.roll, name: a?.name || b?.name || '', set: '', cells: [...c(a), ...c(b)], langs: [a?.at, a?.bt], tot: (a?.total || 0) + (b?.total || 0), max: maxes('both').reduce((p, q) => p + q, 0), fin: !iss.length, iss, miss, inv: [a, b].reduce((n, r) => n + (r ? r.q.filter(q => q.st === 'inv').length : 0), 0), at: Math.max(a?.s.at || 0, b?.s.at || 0) }; }));
}
const heads = (v = view) => (v === 'both' ? [1, 2] : [+v]).flatMap(p => PARTS[p].map(x => x.t));
const maxes = (v = view) => (v === 'both' ? [1, 2] : [+v]).flatMap(p => PARTS[p].map(x => Math.min(x.n, +cfg.caps[p + x.c] || x.n) * cfg.mark));
const table = (v, G) => [['Rank', 'Roll No', 'Name', ...(v === 'both' ? [] : ['Set']), ...(v === '2' ? [] : ['AT Language', 'BT Language']), ...heads(v), 'Total', 'Max', 'Invalid', 'Status'], ...rowsFor(G, v).sort((a, b) => b.tot - a.tot).map(r => [r.rank, r.roll, r.name, ...(v === 'both' ? [] : [r.set]), ...(v === '2' ? [] : [r.langs[0], r.langs[1]]), ...r.cells, r.cells.every(c => c == null) ? '' : r.tot, r.max, r.inv, [...r.iss, ...(r.miss || [])].join('; ') || 'OK'].map(x => x ?? ''))];
const plain = x => typeof x === 'string' && /^[=+@-]/.test(x) ? "'" + x : x;      // a name must never run as a formula
function drawResults(G) {
  seg($('view'), [['1', 'Paper I'], ['2', 'Paper II'], ['both', 'Both papers']], view, v => { view = v; draw(); });
  const all = rowsFor(G), H = heads(), M = maxes(), t = $('q').value.trim().toLowerCase(), so = $('sort').value;
  $('avg').innerHTML = all.length ? H.map((h, i) => { const c = all.map(r => r.cells[i]).filter(v => v != null), a = c.length ? c.reduce((x, y) => x + y, 0) / c.length : 0; return `<div><span>${h} average</span><strong class="fig num">${c.length ? a.toFixed(1) : '–'}<small> of ${fmt(M[i])}</small></strong><i style="--w:${Math.max(0, a / (M[i] || 1) * 100)}%"></i></div>`; }).join('') : '';
  const ready = new Set(reportData(G).map(x => x.roll)); let rows = all.filter(r => (!t || (r.name + ' ' + r.roll).toLowerCase().includes(t)) && (!rev || r.iss.length));
  rows.sort(so === 'roll' ? (a, b) => a.roll < b.roll ? -1 : 1 : so === 'new' ? (a, b) => b.at - a.at : (a, b) => b.tot - a.tot);
  const names = ['Rank', 'Name', 'Roll no.', ...(view === 'both' ? [] : ['Set']), ...H, 'Total', 'Invalid', 'Status'];
  shown = rows.map(r => r.roll).filter(x => ready.has(x)); $('tbl').innerHTML = rows.length ? `<table class="stack ${view === 'both' ? 'both' : ''}"><thead><tr>${names.map((n, i) => `<th class="${i > (view === 'both' ? 2 : 3) && i < names.length - 1 ? 'n' : ''}">${n}</th>`).join('')}</tr></thead><tbody>${rows.map(r => { let i = 0; const td = (h, c = '') => `<td class="${c}" data-l="${names[i++]}">${h}</td>`; return `<tr data-id="${r.id}">${td(r.rank ? `<span class="rk num ${r.rank <= 3 ? 'top' : ''}">${r.rank}</span>` : '–')}${td(`<button class="lk">${r.name ? esc(r.name) : 'No name yet'}</button>`, 'w2')}${td(esc(r.roll), 'num')}${view === 'both' ? '' : td(esc(r.set || '–'))}${r.cells.map((c, j) => td(c == null ? '–' : fmt(c) + (r.langs[j] ? `<br><span class="sm dim">${esc(r.langs[j])}</span>` : ''), 'n')).join('')}${td(r.cells.every(c => c == null) ? '–' : `<span class="fig">${fmt(r.tot)}</span><span class="sm dim"> / ${fmt(r.max)}</span>`, 'n tot')}${td(r.inv, 'n')}${td(`<div class="row stt"><div>${r.iss.length ? `<span class="tag bad">Check</span><br><span class="sm">${esc(r.iss[0])}</span>` : '<span class="tag">Ready</span>' + (r.miss?.length ? `<br><span class="sm dim">${r.miss.join(", ")}</span>` : '')}</div><button class="repb" data-rep="${esc(r.roll)}" ${ready.has(r.roll) ? '' : 'disabled title="Correct the sheet first"'}>PDF</button></div>`, 'w')}</tr>`; }).join('')}</tbody></table>` : `<p class="dim">${all.length ? 'Nobody matches this search.' : 'No sheets for this paper yet. Start from Scan.'}</p>`;
  const n = [...sheets.values()].filter(needName); $('bnames').hidden = !sample || !n.length; $('bnames').disabled = naming; $('bnames').textContent = naming ? 'Reading names…' : `Read ${n.length} name${n.length > 1 ? 's' : ''}`; $('bnames').onclick = () => readNames(n);
}
function drawKeys() {
  if (!cfg.sets.includes(ks)) ks = cfg.sets[0]; seg($('kpaper'), [['1', 'Paper I'], ['2', 'Paper II']], String(kp), v => { kp = +v; drawKeys(); }); seg($('kset'), cfg.sets.map(s => [s, 'Set ' + s]), ks, v => { ks = v; drawKeys(); });
  $('kparts').innerHTML = PARTS[kp].map(p => {
    const id = keyId(kp, ks, p.c, p.lang && klang[p.lang]), k = (keys[id] || '').padEnd(p.n, '.'), cnt = l => [...(keys[keyId(kp, ks, p.c, l)] || '')].filter(c => c !== '.').length, n = [...k].filter(c => c !== '.').length;
    return `<div class="part" data-k="${id}" data-n="${p.n}"><header><h3>${p.t}</h3><b class="num">${n}/${p.n}</b></header><div>${p.lang ? `<div><b>Choose a language, then enter its answers</b><div class="lang">${LANG[p.lang].map(l => `<button type="button" data-lg="${p.lang}|${l}" class="${cnt(l) === p.n ? 'done' : ''}" aria-pressed="${l === klang[p.lang]}">${l}<small>${cnt(l) === p.n ? 'Ready' : cnt(l) ? `${cnt(l)} of ${p.n}` : 'No key'}</small></button>`).join('')}</div></div><b>${klang[p.lang]} answers</b>` : ''}<label>Type or paste all answers<input type="text" id="kt-${p.c}" data-paste autocomplete="off" autocapitalize="characters" placeholder="${'ABCD'.repeat(5).slice(0, p.n)}"></label><div style="display:block">${[...k].map((c, i) => `<div class="krow" data-i="${i}"><b class="num">${p.a + i + 1}</b>${[...L4].map(l => `<button type="button" class="bub" data-a="${l}" aria-label="${p.a + i + 1} ${l}" aria-pressed="${c === l}">${l}</button>`).join('')}<button type="button" class="free" data-a="*" aria-pressed="${c === '*'}">Bonus</button></div>`).join('')}</div><button type="button" class="btn d" data-clear>Clear this part</button></div></div>`;
  }).join(''); $('kparts').querySelectorAll('[data-clear]').forEach(b => sure(b, () => { delete keys[b.closest('.part').dataset.k]; saveKeys(); draw(); }));
}
const kmsg = (t, bad) => { $('kmsg').hidden = !t; $('kmsg').textContent = t; $('kmsg').style.color = bad ? 'var(--bad)' : ''; };
$('kparts').onclick = e => {
  const g = e.target.closest('[data-lg]'); if (g) { const [k, l] = g.dataset.lg.split('|'); klang[k] = l; kmsg(''); drawKeys(); $('kparts').querySelector(`[data-lg="${k}|${l}"]`).focus(); return; }
  const b = e.target.closest('[data-a]'); if (!b) return; const P = b.closest('.part'), i = +b.closest('.krow').dataset.i, a = (keys[P.dataset.k] || '').padEnd(+P.dataset.n, '.').split(''); a[i] = a[i] === b.dataset.a ? '.' : b.dataset.a; keys[P.dataset.k] = a.join('');
  b.parentNode.querySelectorAll('[data-a]').forEach(x => x.setAttribute('aria-pressed', x.dataset.a === a[i])); P.querySelector('header b').textContent = `${a.filter(c => c !== '.').length}/${a.length}`; saveKeys(); refresh();
};
$('kparts').onchange = e => {
  const t = e.target;
  if ('paste' in t.dataset) { const P = t.closest('.part'), n = +P.dataset.n, s = t.value.toUpperCase().replace(/[\d\s.,;:)(-]/g, ''); if (!s) return; if (/[^ABCD*]/.test(s) || s.length !== n) { kmsg(`This part needs ${n} letters, only A B C D. You gave ${s.length}. The key was not changed.`, true); return; } keys[P.dataset.k] = s; saveKeys(); const lg = P.dataset.k.split('_')[4]; kmsg(lg ? `${lg} key saved. Choose the next language to add its key.` : 'Key saved.'); draw(); }
};
$('bkscan').onclick = () => $('kfile').click();
$('kfile').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return; kmsg('Reading…');
  try { const done = [], skip = []; for await (const p of images(f)) { const r = OMR.read(p.img), g = grade({ paper: r.paper, fills: r.fills }); if (!g.set) { skip.push(PN[r.paper] + ' (set not bubbled)'); continue; } if (!cfg.sets.includes(g.set)) { cfg.sets = [...cfg.sets, g.set].sort(); saveCfg(); } for (const x of g.parts) { const q = g.q.slice(x.a, x.a + x.n), nm0 = x.t; const lk = PARTS[r.paper].find(y => y.c === x.c).lang, lv = lk ? x.lang || klang[lk] : '', nm = nm0 + (lv ? ' ' + lv : ''); if (q.some(y => y.on.length !== 1 || y.doubt)) { skip.push(`${nm} (${q.filter(y => y.on.length !== 1 || y.doubt).map(y => y.n).join(', ')} not clear)`); continue; } keys[keyId(r.paper, g.set, x.c, lv)] = q.map(y => L4[y.on[0]]).join(''); done.push(nm); } kp = r.paper; ks = g.set; if (g.at) klang.at = g.at; if (g.bt) klang.bt = g.bt; }
    saveKeys(); draw(); kmsg((done.length ? 'Key saved: ' + done.join(', ') + '. ' : '') + (skip.length ? 'Not saved: ' + skip.join('; ') : ''), skip.length); }
  catch (x) { console.error(x); kmsg(ERR[x.code] || ERR.file, true); }
};
function refresh() { if (!isAdmin) { const w = away ? front || exams?.[0] || { school: exams ? DEF.school : ' ', exam: exams ? DEF.name : '' } : { school: cfg.school, exam: cfg.name }; $('school').textContent = w.school || cfg.school; $('exam').textContent = w.exam || ''; $('nrev').hidden = true; return []; } const G = gradeAll(), n = G.filter(r => r.iss.length).length; $('nrev').hidden = !n; $('nrev').textContent = n; $('school').textContent = cfg.school; $('exam').textContent = cfg.name; drawLog(G); if (tab === 'results') { drawResults(G); drawPub(G); } if (tab === 'reports') drawReports(G); return G; }
function draw() { refresh(); offBar(); if (tab === 'scan') drawLang(); if (tab === 'keys') drawKeys(); if (tab === 'setup') drawSetup(); if (tab === 'sheets') drawSheets(); if (tab === 'students' && document.activeElement !== $('roster') && !rosterDirty) $('roster').value = roster.map(x => x.replace('\t', ', ')).join('\n'); }

// ---------- printable sheets with the school's name ----------
const TITLE = { x: 141, y: 6, w: 344, h: 40, base: 32 };   // where the name goes on the page, in points
function titleCanvas(name, z) {
  const c = canvas(Math.round(TITLE.w * z), Math.round(TITLE.h * z)), x = c.getContext('2d'), f = p => `700 ${p}px "League Spartan", Figtree, "Noto Sans Malayalam", sans-serif`; let p = 31 * z; x.font = f(p); const w = x.measureText(name).width; if (w > c.width) { p *= c.width / w; x.font = f(p); }
  x.fillStyle = '#14264a'; x.textAlign = 'center'; x.fillText(name, c.width / 2, TITLE.base * z); return c;
}
const sheetName = () => cfg.caps1 ? cfg.school.toUpperCase() : cfg.school, fontReady = () => document.fonts.load('700 40px "League Spartan"').catch(() => {});
const pages = {};
async function drawSheets() {
  for (const k of ['s-school']) if (document.activeElement !== $(k)) $(k).value = cfg.school; $('s-caps').checked = cfg.caps1; await fontReady();
  for (const p of [1, 2]) { if (!pages[p]) { const im = new Image(); im.src = `assets/sheet-${p}.png`; await im.decode(); pages[p] = im; } const im = pages[p], c = $('pv' + p), z = im.naturalWidth / 595.5; c.width = im.naturalWidth; c.height = im.naturalHeight; const x = c.getContext('2d'); x.drawImage(im, 0, 0); x.drawImage(titleCanvas(sheetName(), z), TITLE.x * z, TITLE.y * z); }
}
async function makePdf(which) {
  if (!window.PDFLib) await script('vendor/pdf-lib.min.js'); await fontReady();
  const src = await PDFLib.PDFDocument.load(await (await fetch('assets/sheet-template.pdf')).arrayBuffer()), out = await PDFLib.PDFDocument.create(), pg = await out.copyPages(src, which.map(p => p - 1));
  const blob = await new Promise(r => titleCanvas(sheetName(), 8).toBlob(r, 'image/png')), img = await out.embedPng(await blob.arrayBuffer());
  pg.forEach(p => { out.addPage(p); p.drawImage(img, { x: TITLE.x, y: p.getHeight() - TITLE.y - TITLE.h, width: TITLE.w, height: TITLE.h }); }); out.setTitle(cfg.school + ' OMR answer sheet'); return out.save();
}
$('sheets').addEventListener('click', async e => { const b = e.target.closest('[data-pdf]'); if (!b) return; b.disabled = true; try { const w = [...b.dataset.pdf].map(Number); await save(`OMR ${w.map(p => PN[p]).join(' and ')}.pdf`, await makePdf(w), 'application/pdf'); } catch (x) { console.error(x); toast('The PDF could not be made. Check your connection and try again.'); } b.disabled = false; });
const setSchool = v => { cfg.school = v.trim() || DEF.school; saveCfg(); draw(); };
$('s-school').oninput = e => { cfg.school = e.target.value || ' '; $('school').textContent = cfg.school; drawSheets(); }; $('s-school').onchange = e => setSchool(e.target.value); $('s-caps').onchange = e => { cfg.caps1 = e.target.checked; saveCfg(); drawSheets(); };

// ---------- one sheet ----------
let cur = null;
async function open(id) { const s = sheets.get(id); if (!s) return; cur = { s, K: undefined, pic: null }; showSheet(); $('dlg').showModal(); $('dlg').scrollTop = 0; const b = await idb.get(id).catch(() => null); if (b && cur?.s.id === id) { cur.pic = URL.createObjectURL(b); showSheet(); } }
function showSheet() {
  const { s, demo } = cur, r = demo ? grade(s, cur.K, { ...cfg, sets: ['A'], mark: 1, neg: 0, caps: {} }) : gradeAll().find(x => x.s.id === s.id); if (!r) return $('dlg').close();
  const lay = OMR.LAYOUT(s.paper), COL = { ok: '#1f47b4', bad: '#d81b60', inv: '#d81b60', nokey: '#555', blank: '' };
  let g = cur.pic ? `<image href="${cur.pic}" x="${PX.x}" y="${PX.y}" width="${PX.w}" height="${PX.h}" preserveAspectRatio="none"/>` : '';
  r.q.forEach((q, i) => lay.q[i].forEach((c, j) => { const on = q.on.includes(j), key = q.k === L4[j];
    if (!cur.pic) g += `<circle cx="${c.x}" cy="${c.y}" r="5" fill="${on ? '#222' : '#fff'}" stroke="#14264a" stroke-width=".7"/>` + (on ? '' : `<text x="${c.x}" y="${c.y + 2.4}" font-size="6.5" text-anchor="middle" fill="#14264a">${L4[j]}</text>`) + (j ? '' : `<text x="${c.x - 16}" y="${c.y + 3}" font-size="8.4" font-weight="700" text-anchor="middle" fill="#111">${q.n}</text>`);
    if (on) g += `<circle cx="${c.x}" cy="${c.y}" r="6.4" fill="none" stroke="${COL[q.st]}" stroke-width="2"/>` + (q.st === 'inv' ? `<path d="M${c.x - 6} ${c.y - 6}l12 12m0-12l-12 12" stroke="#d81b60" stroke-width="1.6"/>` : ''); else if (key && q.st !== 'ok') g += `<circle cx="${c.x}" cy="${c.y}" r="6.4" fill="none" stroke="#1f47b4" stroke-width="1.3" stroke-dasharray="2.2 1.6"/>`; }));
  const sel = (k, l, v) => `<label>${l}<select id="f-${k}" data-f="${k}"><option value="">Choose</option>${LANG[k].map(x => `<option ${x === v ? 'selected' : ''}>${x}</option>`).join('')}</select></label>`;
  const TX = { ok: 'Correct', bad: 'Wrong', inv: 'Invalid', blank: 'Blank', nokey: 'No key' };
  $('dlg').innerHTML = `<div class="dh"><h3>${PN[s.paper]} · ${demo ? 'Sample' : esc(r.name || r.roll)}</h3><div class="row">${!demo && !r.iss.length ? '<button class="btn" id="drep">Report PDF</button>' : ''}<button class="btn" id="dx">Close</button></div></div><div class="db"><div><svg id="sheet" viewBox="${cur.pic ? `${PX.x} ${PX.y} ${PX.w} ${PX.h}` : '90 434 350 354'}" role="img" aria-label="Scanned sheet">${g}</svg><p class="sm dim">Blue ring: correct. Pink ring: wrong. Pink ✕: more than one bubble, no mark. Dashed ring: the right answer.${cur.pic ? '' : ' The picture of the sheet is only on the device that scanned it.'}</p></div>
  <div>${r.iss.length ? `<ul class="iss">${r.iss.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
  <div class="score"><div><h2>Total</h2><strong class="fig num" style="font-size:64px">${r.parts.some(p => p.full) ? fmt(r.total) : '–'}<small>/${fmt(r.max)}</small></strong></div>${r.parts.map(p => `<div><span><b>${p.t}</b>${p.lang ? ' · ' + esc(p.lang) : ''}</span><strong class="fig num">${p.full ? fmt(p.score) : '–'}<small>/${fmt(p.max)}</small></strong><span class="bar" aria-hidden="true"${p.man ? ' style="visibility:hidden"' : ''}>${[['r', p.ok], ['w', p.bad], ['x', p.inv], ['b', p.blank]].filter(x => x[1]).map(x => `<i class="${x[0]}" style="--n:${x[1]}"></i>`).join('')}</span><span class="sm dim" style="grid-column:1/-1">${p.man ? 'Mark corrected by hand' : `${p.full ? `${p.ok} correct, ${p.bad} wrong, ` : ''}${p.inv} invalid, ${p.blank} blank`}</span></div>`).join('')}</div>
  <div class="stackv" style="gap:12px">${s.nameImg ? `<img class="nameimg" alt="Name as written on the sheet" src="${s.nameImg}">` : ''}<div class="ids"><label>Name<input type="text" id="f-name" data-f="name" value="${esc(r.name)}"></label><label>Roll number<input type="text" id="f-roll" data-f="roll" inputmode="numeric" maxlength="6" value="${esc(r.roll)}"></label>${sel('set', 'Set', r.set)}${s.paper === 1 ? sel('at', 'AT language', r.at) + sel('bt', 'BT language', r.bt) : ''}</div><p class="sm dim">Medium: ${esc(r.med || '–')} · Gender: ${esc(r.gen || '–')} · Booklet no.: <span class="num">${esc(r.bk)}</span>${['ai', 'rd'].includes(r.nameFrom) ? ' · Name read from handwriting, please check it' : ''}</p></div>
  ${demo ? '' : `<div><h3>Marks</h3><p class="sm dim">Type a mark to change it. Empty the box to go back to the counted mark.</p><div class="edg m" style="margin-top:10px">${r.parts.map(p => markBox(p).replace(`data-m="${p.c}"`, `id="f-m-${p.c}" data-f="m-${p.c}"`)).join('')}</div></div>`}
  <div><h3>Answers</h3><p class="sm dim">If a mark was read wrongly, press the right letter to correct it.</p></div><div class="qs">${r.q.map(q => `<div class="qr ${q.doubt ? 'look' : ''}" data-q="${q.n}"><b class="num">${q.n}</b>${[...L4].map((l, j) => `<button type="button" class="bub ${q.on.includes(j) && (q.st === 'bad' || q.st === 'inv') ? 'bad' : ''} ${q.k === l && !q.on.includes(j) ? 'ans' : ''}" data-l="${l}" aria-label="${q.n} ${l}" aria-pressed="${q.on.includes(j)}">${l}</button>`).join('')}<span>${q.doubt ? '<button class="free" data-okq style="color:var(--bad)">Accept</button>' : TX[q.st] + (q.fixed ? '<br><span class="dim">corrected</span>' : '')}</span></div>`).join('')}</div>
  ${demo ? '' : '<div class="row"><button class="btn o" id="dreset">Undo corrections</button><button class="btn d" id="ddel">Delete this sheet</button></div>'}</div></div>`;
  $('dx').onclick = () => $('dlg').close(); if ($('drep')) $('drep').onclick = e => report([r.roll], e.target); if (!demo) { $('dreset').onclick = () => { delete s.fix; upd(); }; sure($('ddel'), () => { dropSheet(s.id); $('dlg').close(); draw(); toast('Sheet deleted.'); }); }
  cur.r = r;
}
const upd = () => { const y = $('dlg').scrollTop, a = document.activeElement?.id; if (!cur.demo) saveSheet(cur.s); showSheet(); $('dlg').scrollTop = y; if (a) $(a)?.focus(); if (!cur.demo) refresh(); };
$('dlg').addEventListener('close', () => { if (cur?.pic) URL.revokeObjectURL(cur.pic); cur = null; $('dlg').innerHTML = ''; });
$('dlg').addEventListener('change', e => { const k = e.target.dataset.f; if (!k || !cur) return; const v = e.target.value.trim(); if (k.startsWith('m-')) { if (setMark(cur.s, cur.r, k.slice(2), v)) return upd(); return showSheet(); } if (k === 'name' && !cur.demo) { setName(cur.r, v); showSheet(); return refresh(); } const f = cur.s.fix = { ...cur.s.fix }; if (v) f[k] = v; else delete f[k]; upd(); });
$('dlg').addEventListener('click', e => {
  const row = e.target.closest('.qr'), b = e.target.closest('button'); if (!row || !b || !cur) return; const n = +row.dataset.q, q = cur.r.q[n - 1], f = cur.s.fix = { ...cur.s.fix, q: { ...cur.s.fix?.q } }, on = q.on.map(j => L4[j]).join('');
  f.q[n] = 'okq' in b.dataset ? on || '-' : on === b.dataset.l ? '-' : b.dataset.l; upd();
});

// ---------- settings ----------
function drawSetup() {
  $('c-rank').checked = cfg.rank; 
  for (const k of ['school', 'name', 'head', 'mark', 'neg']) if (document.activeElement !== $('c-' + k)) $('c-' + k).value = cfg[k]; $('c-hi').value = cfg.hi; $('hiv').textContent = cfg.hi + '%'; $('c-auto').checked = cfg.auto;
  seg($('c-sets'), LANG.set.map(s => [s, s]), cfg.sets, v => { const n = cfg.sets.includes(v) ? cfg.sets.filter(x => x !== v) : [...cfg.sets, v].sort(); if (!n.length) return toast('Keep at least one set.'); cfg.sets = n; saveCfg(); draw(); }, true);
  for (const k of ['at', 'bt']) $('c-' + k).innerHTML = `<option value="">Ask me</option>` + LANG[k].map(l => `<option ${cfg[k] === l ? 'selected' : ''}>${l}</option>`).join('');
  if (!$('c-caps').contains(document.activeElement)) $('c-caps').innerHTML = [1, 2].flatMap(p => PARTS[p].map(x => `<label>${x.t}<small>${PN[p]}, out of ${x.n}</small><input type="number" id="cap-${p}${x.c}" min="1" max="${x.n}" value="${cfg.caps[p + x.c] || x.n}"></label>`)).join('');
  $('autobox').hidden = !HOSTED; drawGoogle();
}
$('setup').addEventListener('change', e => { const id = e.target.id, v = e.target.value; if (id in typed && typed[id] === v.trim()) return;           // saved while typing; saving again could undo a newer change from another device
  clearTimeout(typing); if (id === 'c-school') return setSchool(v); else if (id === 'c-head') cfg.head = v.trim() || DEF.head; else if (id === 'c-name') cfg.name = v.trim() || DEF.name; else if (id === 'c-mark' || id === 'c-neg') { const n = parseFloat(v); if (!(n >= 0)) return draw(); cfg[id.slice(2)] = n; } else if (id === 'c-at' || id === 'c-bt') cfg[id.slice(2)] = v; else if (id === 'c-hi') cfg.hi = +v; else if (id === 'c-auto') cfg.auto = e.target.checked; else if (id === 'c-rank') cfg.rank = e.target.checked; else if (id.startsWith('cap-')) cfg.caps = { ...cfg.caps, [id.slice(4)]: Math.max(1, Math.min(+e.target.max, Math.round(+v) || +e.target.max)) }; else return; saveCfg(); draw(); });
let typing = 0; const typed = {}; for (const [id, k] of [['c-school', 'school'], ['c-name', 'name'], ['c-head', 'head']]) $(id).oninput = e => { const v = e.target.value.trim(); clearTimeout(typing); typing = setTimeout(() => { typed[id] = v; if (v && cfg[k] !== v) { cfg[k] = v; saveCfg(); refresh(); } }, 700); };
$('c-hi').oninput = e => $('hiv').textContent = e.target.value + '%';
let rosterDirty = false; $('roster').oninput = () => rosterDirty = true;
$('broster').onclick = () => { const bad = [], seen = new Map(); $('roster').value.split('\n').forEach((l, i) => { if (!l.trim()) return; const m = l.match(/^\s*(\d{1,6})\s*[,;\t ]\s*(.+?)\s*$/); if (m && !seen.has(m[1].padStart(6, '0'))) seen.set(m[1].padStart(6, '0'), m[2]); else bad.push(i + 1); });
  if (bad.length) { $('rmsg').textContent = `Not saved. Check these lines: ${bad.slice(0, 12).join(', ')}`; return; } setRoster([...seen].map(([a, b]) => a + '\t' + b)); saveRoster(); rosterDirty = false; $('rmsg').textContent = `${roster.length} student${roster.length === 1 ? '' : 's'} saved.`; draw(); };
$('bcsv').onclick = () => { const t = table(view, gradeAll()); if (t.length < 2) return toast('There are no results to save yet.'); save(`OMR results ${view === 'both' ? 'both papers' : PN[view]}.csv`, '\ufeff' + t.map(r => r.map(v => `"${String(plain(v)).replace(/"/g, '""')}"`).join(',')).join('\r\n'), 'text/csv'); };
// ---------- report cards ----------
let shown = [], making = false;
function reportData(G) {                            // one entry per student, with only the papers that need no more checking
  const m = new Map(), rk = {}; if (cfg.rank) for (const p of ['1', '2']) rowsFor(G, p).forEach(r => { if (r.rank) rk[p + r.roll] = r.rank; });
  G.filter(r => !r.iss.length).forEach(r => { const o = m.get(r.roll) || { roll: r.roll, name: '', papers: [], missing: [] }; m.set(r.roll, o); o.name = o.name || r.name; o.papers.push({ no: r.s.paper, title: PN[r.s.paper], total: r.total, max: r.max, rank: rk[r.s.paper + r.roll], parts: r.parts.map(p => ({ t: p.t, lang: p.lang, score: p.score, max: p.max, n: p.n, ok: p.ok, bad: p.bad, inv: p.inv, blank: p.blank, man: p.man })), q: r.q }); });
  m.forEach(o => { o.papers.sort((a, b) => a.no - b.no); for (const p of [1, 2]) if (!o.papers.some(x => x.no === p)) o.missing.push(PN[p] + ' result is not ready'); }); return [...m.values()];
}
const pdfTools = async () => { if (!window.PDFLib) await script('vendor/pdf-lib.min.js'); if (!window.fontkit) await script('vendor/fontkit.min.js'); await fontReady(); };
async function report(rolls, b) {
  if (making) return; const want = new Set(rolls), list = reportData(gradeAll()).filter(x => want.has(x.roll)).sort((a, z) => a.roll < z.roll ? -1 : 1); if (!list.length) return toast('No report yet. Correct the sheets marked Check first.');
  const t = b.textContent; making = true; b.disabled = true; b.textContent = 'Making PDF…';
  try {
    await pdfTools();
    const pdf = await REPORT.make(list, { school: cfg.school, exam: `${cfg.name}  ·  ${examName()}` }, n => { b.textContent = `${n} of ${list.length}`; }), one = list[0];
    await save(list.length === 1 ? `Report ${one.roll} ${one.name}`.replace(/[^\p{L}\p{M}\d ._-]/gu, '').trim() + '.pdf' : 'Report cards.pdf', pdf, 'application/pdf');
  } catch (e) { console.error(e); toast('The report could not be made. Check your connection and try again.'); }
  making = false; b.disabled = false; b.textContent = t; draw();
}
$('brep').onclick = () => report(shown, $('brep'));
$('bbak').onclick = () => save('OMR backup.json', JSON.stringify({ v: 1, cfg: { ...cfg, pass: undefined }, keys, roster, sheets: [...sheets.values()] }), 'application/json');
$('bres').onclick = () => $('rfile').click();
$('rfile').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const d = JSON.parse(await f.text()); if (d.v !== 1 || !Array.isArray(d.sheets)) throw 0; cfg = { ...DEF, ...d.cfg, pass: cfg.pass }; keys = d.keys || {}; setRoster(d.roster || []); d.sheets.forEach(s => { if (goodSheet(s)) { delete meta.dead[s.id]; sheets.set(s.id, s); saveSheet(s); } }); saveCfg(); saveKeys(); saveRoster(); draw(); toast('Backup restored.'); } catch { toast('This is not a backup file from this app.'); } };
sure($('bnext'), () => { const n = sheets.size; [...sheets.keys()].forEach(dropSheet); session = []; keys = {}; saveKeys(); cfg.exam = 'e' + Date.now().toString(36); cfg.title = 'Model Exam'; saveCfg(); idb.clear().catch(() => {}); draw(); toast(`Ready for the next exam. ${n} sheets cleared.`); });
sure($('bwipe'), () => { const ids = [...sheets.keys()]; ids.forEach(dropSheet); session = []; idb.clear().catch(() => {}); draw(); toast(`${ids.length} sheets deleted.`); });

// ---------- Google Sheets ----------
const saveGoog = () => { if (!HOSTED && live) disk.set('google', goog).catch(() => {}); };
const gmsg = (t, bad) => { $('gmsg').textContent = t; $('gmsg').style.color = bad ? 'var(--bad)' : ''; };
const gstate = (t, bad) => { $('ready').textContent = t; $('ready').classList.toggle('off', !!bad); };
const schoolLink = () => { const m = !HOSTED && goog.url.match(/\/s\/([\w-]+)\/exec/); return m ? location.origin + location.pathname.replace(/index\.html$/, '') + '?s=' + m[1] : ''; };
function drawGoogle() {
  $('where').textContent = db ? 'Marks, keys and students are kept in this page’s database, where people you allow to edit the page can see them. Full pictures of the sheets stay on this device.' : (goog.url ? 'Everything is kept in your Google Sheet and opens on every device where you sign in as admin. Only the full pictures of the sheets stay on the device that scanned them.' : 'Everything is kept in this browser on this device only. Connect a Google Sheet to use other devices.');
  const sl = schoolLink(); $('slbox').hidden = !sl; $('slno').hidden = !!sl; $('slink').value = sl; $('alink').value = HOSTED ? '' : location.origin + location.pathname + '#admin';
  $('gno').hidden = !HOSTED; $('gset').hidden = HOSTED; if (HOSTED || !live) return;      // nothing may be written before the saved connection has been read
  if (!goog.key) { goog.key = [...crypto.getRandomValues(new Uint8Array(18))].map(b => b.toString(36).padStart(2, '0')).join(''); saveGoog(); }
  if (document.activeElement !== $('g-url')) $('g-url').value = goog.url; $('gall').hidden = !goog.url; drawQr(); $('gdone').textContent = inConfig() ? 'Done. The plain address already works on every device.' : 'Not done yet.'; $('gdone').className = inConfig() ? 'tag' : 'tag bad'; $('gconf').textContent = `const SCHOOL_LINK = '${goog.url}';`;
  $('gcode').textContent = GOOGLE_SCRIPT.replace('__SECRET__', () => goog.key).replace('__PASSWORD__', '');
  const done = linked() && !!goog.last && !oldCode; $('gok').hidden = !done; if ($('gsteps').dataset.s !== String(done)) { $('gsteps').dataset.s = done; $('gsteps').open = !done; }
  if (!$('gmsg').textContent && goog.last) gmsg('Last synced ' + new Date(goog.last).toLocaleString());
}
const GURL = /^https:\/\/script\.google\.com\/[\w\/.-]+\/exec$/, copy = async (t, el, done) => { try { await navigator.clipboard.writeText(t); toast(done); } catch { if (el) getSelection().selectAllChildren(el); toast(el ? 'Press Ctrl+C to copy the selected code.' : 'Copying is blocked in this browser.'); } };
$('gbox').addEventListener('change', async e => {
  if (e.target.id !== 'g-url') return; const v = e.target.value.trim();
  if (!v) { goog.url = ''; goog.rev = ''; saveGoog(); drawGoogle(); offBar(); return gmsg('Google Sheet disconnected. This device now works alone.'); }
  if (!GURL.test(v)) return gmsg(/\/dev$|\/edit/.test(v) ? 'This is not the Web app URL. In Apps Script press Deploy → Manage deployments and copy the link that ends with /exec.' : 'The link must start with https://script.google.com and end with /exec.', true);
  if (v !== goog.url) { goog.rev = ''; goog.dirty = true; goog.sent = {}; goog.front = ''; } goog.url = v; away = ''; e.target.blur(); gmsg('Connecting…');
  try { goog.key = (await ask({ action: 'login', pass: cfg.pass })).key; } catch {}      // a sheet that was set up earlier gives its own key
  saveGoog(); drawGoogle(); offBar(); await gsync(false); loadExams();
});
$('gcopy').onclick = () => copy($('gcode').textContent, $('gcode'), 'Code copied. Paste it in Apps Script.'); $('gconfb').onclick = () => copy($('gconf').textContent, $('gconf'), 'Line copied. Paste it in config.js on GitHub.');
const GERR = { action: 'Your Google Sheet has the older code. Copy the code again from Settings, paste it in Apps Script, then press Deploy → Manage deployments → Edit → New version.', key: 'The Google Sheet did not accept this device. Use the same admin password as in your Google code. If it is the same, copy the code again into Apps Script, then press Deploy → Manage deployments → Edit → New version.', changed: 'Another device was saving at the same time. Sync again.', off: 'Google could not be reached. Check the internet, the web app URL, and that access is set to “Anyone”.' };
async function gcall(o) { let j; try { const c = new AbortController(), t = setTimeout(() => c.abort(), 60000), r = await fetch(goog.url, { method: 'POST', body: JSON.stringify({ key: goog.key, ...o }), signal: c.signal }); j = await r.json(); clearTimeout(t); } catch { throw new Error('off'); } if (!j.ok) throw new Error(j.error); return j; }
let later = false; document.addEventListener('focusout', () => { if (later) setTimeout(() => { if (later && !busy()) { later = false; draw(); } }, 60); });
let live = false, gbusy = false, gt = 0, oldCode = false;
const linked = () => !HOSTED && !!goog.url && !!goog.key;
function googleSoon() { if (!linked()) return; goog.dirty = true; saveGoog(); gstate('Saving to Google…'); clearTimeout(gt); gt = setTimeout(() => gsync(true), 2500); }
const takeNewer = (kind, theirs, stamps, set) => { for (const k of new Set([...Object.keys(theirs), ...Object.keys(stamps)])) { const t = stamps[k] || 0; if (t > (meta.s[kind][k] || 0)) { set(k, theirs[k]); meta.s[kind][k] = t; } } };
const oldStamps = (o, t) => Object.fromEntries(Object.keys(o || {}).map(k => [k, t || 0]));
function merge(d) {                              // the newest version of every single setting, key, sheet and exam wins; deleted ones stay deleted
  if (d.v !== 1 || !Array.isArray(d.sheets)) throw new Error('This Google Sheet holds data the app cannot read.');
  const m = { dead: {}, ...d.meta }, st = m.s || { cfg: oldStamps(d.cfg, m.cfg), keys: oldStamps(d.keys, m.keys), pubs: {} };
  takeNewer('cfg', d.cfg || {}, st.cfg, (k, v) => { if (v === undefined) delete cfg[k]; else cfg[k] = v; }); cfg = { ...DEF, ...cfg }; put('exam/config', cfg);
  takeNewer('keys', d.keys || {}, st.keys, (k, v) => { if (v === undefined) delete keys[k]; else keys[k] = v; }); put('exam/keys', keys);
  takeNewer('pubs', d.pubs || {}, st.pubs || {}, (k, v) => { if (!/^[a-z0-9]+$/.test(k)) return; if (v) pubs[k] = v; else delete pubs[k]; put('exam/pub_' + k, v || null); });
  if (m.roster > meta.roster) { setRoster(d.roster || []); put('exam/students', { list: roster }); meta.roster = m.roster; }
  meta.dead = { ...m.dead, ...meta.dead };
  d.sheets.forEach(s => { const o = sheets.get(s.id); if (!goodSheet(s) || (o && (o.upd || 0) >= (s.upd || 0))) return; if (o?.nameImg) s.nameImg = o.nameImg; sheets.set(s.id, s); put('sheets/' + s.id, s); });
  for (const id of Object.keys(meta.dead)) if (sheets.has(id)) { sheets.delete(id); put('sheets/' + id, null); }
  put('exam/meta', meta); rebase();
}
async function gsync(quiet) {                    // bring in what other devices did, then send what this device did
  if (!linked()) return quiet ? 0 : gmsg('Paste the Web app URL first.', true); clearTimeout(gt); if (gbusy || (cur && quiet)) { gt = setTimeout(() => gsync(true), 2500); return; }
  gbusy = true; let got = false, sent = false; if (!quiet) { $('gsync').disabled = true; gmsg('Syncing…'); }
  try {
    for (let n = 0; ; n++) {
      const p = await gcall({ action: 'pull', have: goog.rev }); oldCode = !p.now; if (p.now) goog.skew = Math.abs(p.now - Date.now()) > 30000 ? p.now - Date.now() : 0;
      if (!p.same) { if (p.data) { merge(JSON.parse(p.data)); got = true; } else goog.dirty = true; goog.rev = p.rev; }
      if (p.now && !p.door) goog.dirty = true;     // the sheet does not know the admin password yet
      if (!goog.dirty) break;
      const G = gradeAll(), t = v => table(v, G).map(r => r.map(plain));
      const tables = [{ name: 'Paper I', text: [2, 3], rows: t('1') }, { name: 'Paper II', text: [2, 3], rows: t('2') }, { name: 'Both papers', text: [2, 3], rows: t('both') }, { name: 'Students', text: [1, 2], rows: [['Roll No', 'Name'], ...roster.map(x => x.split('\t').map(plain))] }, { name: 'Answer keys', text: [1, 2, 3, 4, 5], rows: [['Paper', 'Set', 'Part', 'Language', 'Answers'], ...Object.entries(keys).map(([k, v]) => { const [, p1, s, c, l] = k.split('_'); return [PN[p1], s, PARTS[p1].find(x => x.c === c).t, l || '', v]; })] }];
      goog.dirty = false;
      try { goog.rev = (await gcall({ action: 'push', rev: goog.rev, pass: cfg.pass, tables, data: JSON.stringify({ v: 1, meta, cfg, keys, roster, pubs, sheets: [...sheets.values()].map(({ nameImg, ...s }) => s) }) })).rev; sent = true; if (!goog.dirty) break; }
      catch (e) { goog.dirty = true; if (e.message !== 'changed' || n > 6) throw e; await new Promise(r => setTimeout(r, 200 + Math.random() * 1200)); }
    }
    if (!oldCode && !goog.dirty && followPub()) got = true;
    // results published before the Google Sheet was connected still have to reach the students
    if (!oldCode) for (const p of Object.values(pubs)) if ((goog.sent ||= {})[p.id] !== meta.s.pubs[p.id]) { await gcall({ action: 'publish', exam: p.id, rows: pubPack(p) }); goog.sent[p.id] = meta.s.pubs[p.id]; }
    // names and headings go to every student's screen at once, without publishing the marks again
    const f = JSON.stringify({ id: 'front', school: cfg.school, exam: cfg.name, head: cfg.head, now: cfg.exam, date: '2000-01-01', at: 1 }); if (!oldCode && goog.front !== f) { await gcall({ action: 'publish', exam: 'front', rows: [['info', '#' + f]] }); goog.front = f; }
    goog.last = Date.now(); saveGoog(); if (!quiet) drawGoogle(); gstate('All devices up to date, ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })); if (!quiet || got || sent) gmsg(`Connected. ${sheets.size} sheets synced at ${new Date().toLocaleTimeString()}.`); if (oldCode) { gmsg(GERR.action, true); gstate('Google code must be updated. See Settings', true); } if (got) { if (!busy()) draw(); else { later = true; refresh(); } drawHome(); }
  } catch (e) { saveGoog(); console.warn(e); const t = GERR[e.message] || 'Google answered: ' + e.message; gmsg(t, true); gstate(e.message === 'off' ? 'No connection. Will sync later' : 'Not synced. See Settings', true); gbusy = false; $('gsync').disabled = false; if (goog.dirty) gt = setTimeout(() => gsync(true), 20000); return false; }
  gbusy = false; $('gsync').disabled = false; return true;
}
$('gsync').onclick = () => gsync(false);
setInterval(() => { if (isAdmin && !document.hidden) gsync(true); }, 30000);
document.addEventListener('visibilitychange', () => { if (!live || HOSTED) return; if (document.hidden) { if (goog.dirty) gsync(true); } else { if (isAdmin) gsync(true); if (tab === 'home') loadExams(); } });
const inConfig = () => typeof SCHOOL_LINK === 'string' && SCHOOL_LINK.trim() === goog.url;
const offBar = () => { $('offbar').hidden = HOSTED || !isAdmin || !!goog.url || tab === 'home' || tab === 'admin'; $('gbox').style.order = !HOSTED && !goog.url ? -1 : ''; };
const toGoogle = () => { const go = () => $('gbox').scrollIntoView({ behavior: 'smooth' }); if (tab === 'setup') go(); else { location.hash = 'setup'; setTimeout(go, 400); } };
$('offb').onclick = toGoogle;
async function drawQr() { const l = schoolLink() && schoolLink() + '#admin'; if (!l || $('gqr').dataset.l === l) return; $('gqr').dataset.l = l; try { if (!window.qrcode) await script('vendor/qrcode.js'); const q = qrcode(0, 'M'); q.addData(l); q.make(); const n = q.getModuleCount(); let d = ''; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`; $('gqr').innerHTML = `<svg viewBox="0 0 ${n + 8} ${n + 8}" role="img" aria-label="QR code of the school link" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n + 8}v${n + 8}H0z"/><path fill="#14264a" d="${d}"/></svg>`; } catch (e) { console.warn(e); $('gqr').dataset.l = ''; } }
sure($('bout'), async () => {
  if (linked() && goog.dirty && !(await gsync(false))) return toast('Not everything has reached Google yet. Connect to the internet and try again.');
  const home = lookUrl(); clearTimeout(gt); goog = { url: '', key: '', rev: '', dirty: false, skew: 0, last: 0 }; await Promise.all(Object.values(chain)); await disk.clear().catch(() => {}); await idb.clear().catch(() => {}); if (home) await disk.set('student', home).catch(() => {});
  try { sessionStorage.removeItem('omr-admin'); localStorage.removeItem('omr-panakkad-v1'); } catch {} history.replaceState(null, '', location.pathname); location.reload();
});

// ---------- sample ----------
$('bdemo').onclick = async () => { const b = $('bdemo'); b.disabled = true; try { const im = new Image(); im.src = 'assets/sample.jpg'; await im.decode(); const img = pixels(im, im.naturalWidth, im.naturalHeight), r = OMR.read(img), { s, pic } = build(img, r); s.ai = 'SAMPLE STUDENT'; delete s.sel; cur = { s, demo: true, pic: pic.toDataURL('image/jpeg', .75), K: { k_1_A_A_Arabic: 'BDACBADCABDCABD', k_1_A_B_Malayalam: 'ACDBBACDADBCCAB', k_1_A_C: 'DABCCBADBDACABDCBACD' } }; showSheet(); $('dlg').showModal(); $('dlg').scrollTop = 0; } catch (e) { console.error(e); toast(ERR.file); } b.disabled = false; };

// ---------- admin password: a lock for this screen ----------
let isAdmin = false; try { isAdmin = sessionStorage.getItem('omr-admin') === '1' && (!!window.claude?.use || !/[?&]s=/.test(location.search)); } catch {}
const hash = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('omr-admin:' + t)))].map(b => b.toString(16).padStart(2, '0')).join('');
let tries = 0, wait = 0;
// Opened from the link that students get: only the dashboard, never an Admin button, not even on the admin's own device
const SLINK = /[?&]s=/.test(location.search), CONF = typeof SCHOOL_LINK === 'string' && GURL.test(SCHOOL_LINK.trim());
// Once the school's link is in config.js, no address shows Admin on a visitor's device. The admin opens the address that ends in #admin
let kid = !HOSTED && (SLINK || CONF);
const adminUi = () => { $('nav').hidden = !isAdmin; $('badmin').hidden = kid && !isAdmin; $('badmin').textContent = isAdmin ? 'Lock' : 'Admin'; $('ready').hidden = !isAdmin; };
$('badmin').onclick = () => { if (isAdmin) { try { sessionStorage.removeItem('omr-admin'); } catch {} stopCam(); location.hash = 'home'; location.reload(); } else { location.hash = 'admin'; route(); $('a-pass').focus(); } };
$('aback').onclick = () => { location.hash = 'home'; route(); };
const fresh = () => !cfg.pass && (!lookUrl() || !!goog.url);      // no password anywhere yet: the first person makes one
let alone = false;                                 // chosen: work on this device without a Google Sheet
const linkOf = v => { const m = v.match(/[?&]s=([\w-]{20,})/); return m ? `https://script.google.com/macros/s/${m[1]}/exec` : GURL.test(v) ? v : ''; };
let relink = false;                                // the person asked to type another Google link
function drawAdmin() {
  const f = fresh(), known = !HOSTED && !!lookUrl(), make = f && (HOSTED || alone), box = !HOSTED && !make && (!known || relink);
  $('ahead').textContent = make ? 'Make an admin password' : 'Admin'; $('anote').textContent = make ? 'It opens scanning, results, answer keys and settings on this device.' : box ? 'Paste your Google link once. After that this device needs only the password.' : 'Type the password. Everything saved on your other devices opens here too.';
  $('alink').hidden = !box; $('atwo').hidden = !make; $('ago').textContent = make ? 'Save and open' : 'Open';
  $('aalone').hidden = HOSTED || (!f && !known); $('aalone').textContent = known ? (relink ? 'Keep the old link' : 'Use another Google link') : alone ? 'I have a Google link' : 'Use only this device, without Google';
}
$('aalone').onclick = () => { if (lookUrl()) { relink = !relink; $('a-url').value = relink ? lookUrl() : ''; } else alone = !alone; $('amsg').textContent = ''; drawAdmin(); };
async function signIn(h) {                       // ask the school's Google Sheet, then bring everything to this device
  const url = lookUrl(), j = await ask({ action: 'login', pass: h }), mine = roster.slice(), had = sheets.size || roster.length || Object.keys(keys).length;
  if (goog.url && goog.url !== url && goog.key !== j.key) { sheets.clear(); keys = {}; setRoster([]); pubs = {}; await disk.clear(); mine.length = 0; meta = { roster: 0, dead: {}, s: { cfg: {}, keys: {}, pubs: {} } }; }
  cfg = { ...DEF, pass: h }; meta.s.cfg = {}; meta.roster = 0; rebase();           // the school's own settings win over this device's
  goog = { ...goog, url, key: j.key, rev: '', dirty: !!had, sent: {}, front: '' }; away = ''; saveGoog(); $('amsg').textContent = 'Bringing your work to this device…'; const ok = await gsync(false);
  if (cfg.pass !== h) { cfg.pass = h; saveCfg(); } if (!ok) return toast('Signed in, but not everything has arrived yet. See Settings.'); const have = new Set(roster.map(x => x.split('\t')[0])), more = mine.filter(x => !have.has(x.split('\t')[0])); if (more.length) { setRoster([...roster, ...more]); saveRoster(); }
}
$('aform').onsubmit = async e => {
  e.preventDefault(); const f = $('a-pass'), say = t => { $('amsg').textContent = t; }; if (Date.now() < wait) return say(`Too many tries. Wait ${Math.ceil((wait - Date.now()) / 1000)} seconds.`);
  if (!live) return say('Still loading. Try again in a moment.'); const pw = f.value; if (!pw) return f.focus(); const h = await hash(pw);
  const typed1 = $('alink').hidden ? '' : $('a-url').value.trim(), u = linkOf(typed1);
  if (typed1 && !u) return say('That is not the right link. It starts with https://script.google.com and ends with /exec.');
  if (fresh() && !HOSTED && !alone && !u) return say('Paste the Google link first. It starts with https://script.google.com and ends with /exec.');
  if (u && u !== lookUrl()) { away = u; await disk.set('student', u).catch(() => {}); loadExams(); }
  if (fresh()) { if (pw.length < 4) return say('Use at least 4 letters or numbers.'); if (pw !== $('a-two').value) return say('The two passwords are not the same.'); cfg.pass = h; saveCfg(); }
  else if (cfg.pass !== h || (lookUrl() && lookUrl() !== goog.url)) {
    const no = t => { f.value = ''; if (++tries % 5 === 0) wait = Date.now() + 30000; say(t); f.focus(); }; if (!lookUrl()) return no('Wrong password for this device. If your password is in the Google code, paste your Google link above and try again.');
    $('ago').disabled = true; say('Checking…'); const old = 'The Google link is still running older code. In Apps Script press Deploy → Manage deployments → pencil → Version: New version → Deploy, then try again.';
    try { await signIn(h); relink = false; } catch (x) {
      console.warn(x); const m = { wait: 'Closed for 15 minutes after five wrong passwords. To open it now, raise the RESET number in the Google code by 1 and deploy a new version.', nopass: 'No password is set yet. Write one in the Google code at ADMIN_PASSWORD and deploy a new version.', key: old, action: old, off: 'Could not reach Google. Check the internet. In the Google deployment “Who has access” must be Anyone.', page: 'Google sent a page instead of an answer. In the Google deployment “Who has access” must be Anyone, and the link must end with /exec.' };
      if ((x.message === 'pass' || x.message === 'wait') && x.code === 0) say(old); else if (x.message === 'pass') no('Wrong password. It must be the same as ADMIN_PASSWORD in the Google code.'); else say(m[x.message] || (/null/.test(x.message) ? 'The code must be pasted from inside the Google Sheet: Extensions → Apps Script.' : 'Google answered: ' + x.message)); $('atest').hidden = false; $('atest').href = lookUrl(); return;
    } finally { $('ago').disabled = false; }
  }
  f.value = $('a-two').value = ''; tries = 0; say(''); $('atest').hidden = true; isAdmin = true; kid = false; disk.del('kid').catch(() => {}); plainAddr(); try { sessionStorage.setItem('omr-admin', '1'); } catch {} adminUi(); location.hash = 'scan'; route(); if (linked()) gsync(true);
};
$('bpass').onclick = async () => { const a = $('p-new').value, b = $('p-two').value; if (a.length < 4) return $('pmsg').textContent = 'Use at least 4 letters or numbers.'; if (a !== b) return $('pmsg').textContent = 'The two passwords are not the same.'; cfg.pass = await hash(a); saveCfg(); if (linked()) try { await gcall({ action: 'setpass', pass: cfg.pass }); } catch (e) { if (e.message !== 'action') return $('pmsg').textContent = 'Changed on this device only. ' + (GERR[e.message] || e.message); } $('p-new').value = $('p-two').value = ''; $('pmsg').textContent = linked() ? (await gsync(false) ? 'Password changed on every device.' : 'Changed here. It reaches the other devices when the internet is back.') : 'Password changed.'; };

// ---------- publishing and the student's own result ----------
let front = null;                                   // the school's name and headings as the admin has them now, for screens that are not signed in
let pubs = {}, exams = null, examErr = false, picked = '', away = '';   // away: the school's Web app, when this screen was opened from a student link
const lookUrl = () => HOSTED ? '' : away || goog.url;
const today = (t = Date.now()) => { const d = new Date(t); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(v => String(v).padStart(2, '0')).join('-'); };
const oldPub = x => ({ id: 'first', rows: x.rows, info: { title: 'Model Exam', date: today(x.info.at), ...x.info, id: 'first' } });
const dateOf = s => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s || ''); return m ? new Date(+m[1], m[2] - 1, +m[3]) : new Date(); }, longDate = s => dateOf(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
function snapshot(G) {                              // only sheets with nothing left to check
  const rows = {}, ok = G.filter(r => !r.iss.length).sort(byId);
  ok.forEach(r => { const o = rows[r.roll] = rows[r.roll] || { name: '', p: {} }; o.name = o.name || r.name; o.p[r.s.paper] = { s: r.parts.map(p => [p.t, p.lang || '', p.score, p.max]), t: r.total, m: r.max }; });
  if (cfg.rank) for (const p of ['1', '2']) { const v = steps(Object.values(rows).filter(o => o.p[p]).map(o => o.p[p].t)); Object.values(rows).forEach(o => { if (o.p[p]) o.p[p].r = v.indexOf(o.p[p].t) + 1; }); }
  return rows;
}
// What students should see now. A sheet that needs checking again keeps the marks that were already published
function liveRows(G, pub) {
  const rows = snapshot(G); if (pub) G.filter(r => r.iss.length && r.rollOk).sort(byId).forEach(r => { const o = pub.rows[r.roll], p = o?.p?.[r.s.paper]; if (!p) return; const n = rows[r.roll] = rows[r.roll] || { name: o.name, p: {} }; if (!n.p[r.s.paper]) n.p[r.s.paper] = p; });
  return rows;
}
function followPub() {                              // after a publish, later scans and corrections reach the students by themselves
  const pub = pubs[cfg.exam]; if (!pub) return false; const rows = liveRows(gradeAll(), pub); if (!Object.keys(rows).length || bare(rows) === bare(pub.rows)) return false;
  pubs[cfg.exam] = { ...pub, rows }; put('exam/pub_' + cfg.exam, pubs[cfg.exam]); meta.s.pubs[cfg.exam] = now(); saveMeta(); return true;
}
const bare = r => JSON.stringify(Object.entries(r).sort());
const examName = () => pubs[cfg.exam]?.info.title || cfg.title;
function drawPub(G) {
  const pub = pubs[cfg.exam], now = liveRows(G, pub), n = Object.keys(now).length; $('bunpub').hidden = !pub; $('bdelx').hidden = !pub && !sheets.size; $('bpub').disabled = !n; $('bpub').textContent = pub ? 'Publish again' : 'Publish results'; 
  if (document.activeElement !== $('x-title')) $('x-title').value = examName();
  $('pubt').textContent = pub ? `Published to ${Object.keys(pub.rows).length} students` : 'Not published to students';
  $('pubs').textContent = pub ? (bare(now) === bare(pub.rows) ? `Dated ${longDate(pub.info.date)}. Students see the latest marks.${linked() ? ' New scans and corrections reach them by themselves.' : ''}` : linked() ? 'Sending the new marks to students…' : 'Marks have changed since then. Publish again to show the new ones.') : n ? `${n} student${n > 1 ? 's' : ''} ready to publish.` : 'Sheets marked Check must be corrected first.';
  const no = G.filter(r => r.iss.length); $('hid').hidden = !no.length; $('hidh').textContent = `${no.length} sheet${no.length > 1 ? 's need' : ' needs'} checking before students can see ${no.length > 1 ? 'them' : 'it'}`;
  $('hidl').innerHTML = no.slice(0, 60).map(r => `<li><button data-id="${r.s.id}"><b>${whoE(r)}</b> <span class="num">${esc(r.roll)}</span> · ${PN[r.s.paper]}<br><span class="dim">${esc(r.iss.join('. '))}</span></button></li>`).join('');
  const old = Object.values(pubs).filter(p => p.id !== cfg.exam).sort((a, b) => a.info.date < b.info.date ? 1 : -1); $('past').hidden = !old.length;
  $('pastl').innerHTML = old.map(p => `<li><span><b>${esc(p.info.title)}</b><br><span class="dim">${longDate(p.info.date)}, ${Object.keys(p.rows).length} students</span></span><button class="btn o" data-old="${esc(p.id)}">Rank list PDF</button><button class="btn d" data-del="${esc(p.id)}">Delete</button></li>`).join('');
}
$('x-title').onchange = async e => {               // the exam's name, used for the Home card, the PDFs and their file names
  const t = e.target.value.trim(), p = pubs[cfg.exam]; if (!t) { e.target.value = examName(); return; } if (t !== cfg.title) { cfg.title = t; saveCfg(); }
  if (p && p.info.title !== t) try { await sendPub(cfg.exam, { ...p, info: { ...p.info, title: t } }); toast('Name changed for students too.'); } catch (x) { pubErr(x); }
};
const needGoogle = () => !HOSTED && !goog.url;
$('bpub').onclick = () => {
  const G = gradeAll(), n = Object.keys(snapshot(G)).length, no = G.filter(r => r.iss.length).length, p = pubs[cfg.exam], stop = needGoogle(); $('pb-title').value = examName(); $('pb-date').value = p?.info.date || today();
  $('pubh').textContent = stop ? 'Connect your Google Sheet first' : 'Publish results?'; $('pubf').hidden = stop; $('pubyes').textContent = stop ? 'Connect now' : 'Publish';
  $('pubinfo').innerHTML = stop ? '<p>Results travel to other phones through your Google Sheet. Connect it once, then publish. After that every publish reaches every device by itself.</p>' : `<p><b>${n} student${n > 1 ? 's' : ''}</b> will be able to see their marks.</p>${no ? `<p>${no} sheet${no > 1 ? 's' : ''} still marked Check will not be shown.</p>` : ''}<p class="dim">Anyone who types a roll number sees that student’s name and marks.</p>${HOSTED ? '<p style="color:var(--bad)">Here, students can look only on this screen. For their own phones, publish from the app on your GitHub page.</p>' : ''}`; $('pub').showModal();
};
$('pubno').onclick = () => $('pub').close();
const pubPack = p => [['info', '#' + JSON.stringify(p.info)], ...Object.entries(p.rows).map(([k, v]) => [k, '#' + JSON.stringify(v)])];
async function sendPub(id, p) {
  if (goog.url && !HOSTED) { const j = await gcall({ action: 'publish', exam: id, rows: p ? pubPack(p) : [] }); if (!j.many) setTimeout(() => toast('Your Google Sheet has the older code, so it can show only one exam. Copy the new code from Settings.'), 300); }
  if (p) pubs[id] = p; else delete pubs[id]; put('exam/pub_' + id, p); meta.s.pubs[id] = now(); if (goog.url) (goog.sent ||= {})[id] = meta.s.pubs[id]; saveMeta(); if (id === 'first') put('exam/published', null); refresh(); loadExams();
}
const pubErr = e => { console.error(e); toast(GERR[e.message] || 'Google answered: ' + e.message); };
$('pubyes').onclick = async () => {
  if (needGoogle()) { $('pub').close(); toGoogle(); return; }
  const b = $('pubyes'), t = $('pb-title').value.trim(), d = $('pb-date').value; if (!t) return $('pb-title').focus(); if (!d) return $('pb-date').focus(); b.disabled = true; b.textContent = 'Publishing…'; if (t !== cfg.title) { cfg.title = t; saveCfg(); }
  try { await sendPub(cfg.exam, { id: cfg.exam, info: { id: cfg.exam, title: t, date: d, at: Date.now(), school: cfg.school, exam: cfg.name, head: cfg.head }, rows: liveRows(gradeAll(), pubs[cfg.exam]) }); $('pub').close(); if (schoolLink()) { $('livet').textContent = `${t} is published`; $('livel').value = schoolLink(); $('live').showModal(); } else toast('Results published.'); } catch (e) { $('pub').close(); pubErr(e); } b.disabled = false; b.textContent = 'Publish';
};
$('livec').onclick = async () => { $('live').close(); await copy($('livel').value, null, 'Link copied. Send it to students and parents.'); }; $('livex').onclick = () => $('live').close();
sure($('bunpub'), async () => { try { await sendPub(cfg.exam, null); toast('Unpublished. Students can no longer see these results. The marks are still here.'); } catch (e) { pubErr(e); } });

// Delete a whole exam, such as a trial one: students stop seeing it, and its marks are removed from every admin device
let delId = '';
function askDel(id) {
  const p = pubs[id], here = id === cfg.exam, n = sheets.size; delId = id; $('delh').textContent = `Delete ${p?.info.title || examName()}?`;
  $('deli').innerHTML = `${p ? '<p>Students will no longer see it on the Home page.</p>' : ''}${here ? (n ? `<p>${n} scanned sheet${n > 1 ? 's' : ''} and the marks will be deleted. Answer keys and students stay.</p>` : '') : '<p>Its marks and rank list will be deleted. If you may need them, download the Rank list PDF first.</p>'}<p><b>This cannot be undone.</b></p>`; $('del').showModal();
}
$('hidl').onclick = e => { const b = e.target.closest('button'); if (b) open(b.dataset.id); };
$('bdelx').onclick = () => askDel(cfg.exam); $('delno').onclick = () => $('del').close();
$('delyes').onclick = async () => {
  const b = $('delyes'), id = delId; b.disabled = true; b.textContent = 'Deleting…';
  try { if (pubs[id]) await sendPub(id, null); if (id === cfg.exam) { [...sheets.keys()].forEach(dropSheet); session = []; idb.clear().catch(() => {}); cfg.title = DEF.title; saveCfg(); } draw(); toast('Exam deleted.'); } catch (e) { pubErr(e); }
  $('del').close(); b.disabled = false; b.textContent = 'Delete';
};

// ---------- rank list: both papers side by side, highest total first ----------
function rankRows(rows, G = []) {
  const m = new Map(Object.entries(rows).map(([roll, o]) => [roll, { roll, name: o.name, p: o.p, wait: {} }])); let lost = 0;
  G.filter(r => r.iss.length).forEach(r => { if (!r.rollOk) { lost++; return; } const o = m.get(r.roll) || { roll: r.roll, name: r.name, p: {}, wait: {} }; if (!o.p[r.s.paper]) o.wait[r.s.paper] = true; o.name = o.name || r.name; m.set(r.roll, o); });
  const l = [...m.values()].map(o => ({ ...o, open: Object.keys(o.wait).length > 0, total: Math.round([1, 2].reduce((a, p) => a + (o.p[p]?.t || 0), 0) * 100) / 100 })), v = steps(l.filter(o => !o.open).map(o => o.total));
  l.forEach(o => { o.rank = o.open ? 0 : v.indexOf(o.total) + 1; }); l.sort((a, b) => (a.rank || 1e9) - (b.rank || 1e9) || (a.roll < b.roll ? -1 : 1)); return { list: l, lost };
}
async function rankPdf(b, rows, G, info) {
  if (making) return; const { list, lost } = rankRows(rows, G); if (!list.length) return toast('No marks to list yet. Correct the sheets marked Check first.'); const t = b.textContent; making = true; b.disabled = true; b.textContent = 'Making PDF…';
  try {
    await pdfTools(); const max = [1, 2].flatMap(p => { const o = list.find(x => x.p[p]); return o ? o.p[p].s.map(x => x[3]) : maxes(String(p)); });
    const pdf = await REPORT.ranks(list, { ...info, subjects: [1, 2].map(p => PARTS[p].map(x => x.t)), max, lost }); await save(`${info.title} mark list`.replace(/[^\p{L}\p{M}\d ._-]/gu, '').trim() + '.pdf', pdf, 'application/pdf');
  } catch (e) { console.error(e); toast('The PDF could not be made. Check your connection and try again.'); }
  making = false; b.disabled = false; b.textContent = t; draw();
}
// Reports page: every student once, both papers together, best total first
function drawReports(G) {
  if ($('rnames').contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
  const { list, lost } = rankRows(snapshot(G), G), ready = new Set(reportData(G).map(x => x.roll)), M = maxes('both'), H = heads('both'), P = p => M.slice(p * 3 - 3, p * 3).reduce((a, b) => a + b, 0);
  shown = list.map(o => o.roll).filter(r => ready.has(r)); $('brank').disabled = !list.length || making; $('brep').disabled = !shown.length || making;
  $('rsub').textContent = `${examName()} · ${list.length} student${list.length === 1 ? '' : 's'} · ${list.filter(o => o.p[1] && o.p[2]).length} with both papers`;
  const seen = new Set(), nm = G.filter(r => r.rollOk && !['list', 'fix'].includes(r.nameFrom) && !seen.has(r.roll) && seen.add(r.roll)).sort((a, b) => (a.s.rc || 0) - (b.s.rc || 0)); $('rnbox').hidden = !nm.length; $('rnh').textContent = `Check ${nm.length} name${nm.length > 1 ? 's' : ''} before making the PDF`; if ($('rnbox').open) $('rnames').innerHTML = nm.slice(0, 40).map(r => `<li><b class="num">${esc(r.roll)}</b>${nameBox(r)}</li>`).join('');
  const sub = (o, p) => o.p[p] ? o.p[p].s.map(([t, l, a], j) => `<td class="n" data-l="${esc(t)}">${fmt(a)}${l ? `<br><span class="sm dim">${esc(l)}</span>` : ''}</td>`).join('') + `<td class="n pt" data-l="${PN[p]}"><b>${fmt(o.p[p].t)}</b></td>` : `<td class="n dim miss" colspan="4" data-l="${PN[p]}">${o.wait[p] ? 'Needs checking' : 'Not scanned'}</td>`;
  $('rtbl').innerHTML = list.length ? `<table class="stack rep"><thead><tr><th rowspan="2">Rank</th><th rowspan="2">Name</th><th rowspan="2">Roll no.</th><th colspan="4" class="p1">Paper I</th><th colspan="4" class="p2">Paper II</th><th rowspan="2" class="n">Total<br>of ${fmt(P(1) + P(2))}</th></tr><tr>${[1, 2].map(p => H.slice(p * 3 - 3, p * 3).map((h, j) => `<th class="n">${h}<br>of ${fmt(M[(p - 1) * 3 + j])}</th>`).join('') + `<th class="n">Total<br>of ${fmt(P(p))}</th>`).join('')}</tr></thead><tbody>${list.map(o => `<tr data-roll="${esc(o.roll)}"><td data-l="Rank">${o.rank ? `<span class="rk num ${o.rank <= 3 ? 'top' : ''}">${o.rank}</span>` : '–'}</td><td class="w2" data-l="Name"><button class="lk">${o.name ? esc(o.name) : 'No name yet'}</button></td><td class="num" data-l="Roll no.">${esc(o.roll)}</td>${sub(o, 1)}${sub(o, 2)}<td class="n tot" data-l="Total"><span class="fig">${o.open ? '–' : fmt(o.total)}</span></td></tr>`).join('')}</tbody></table>` : '<p class="dim">No marks yet. Scan Paper I and Paper II, and the list appears here.</p>';
  const n = []; if (list.some(o => !o.open && (!o.p[1] || !o.p[2]))) n.push('A paper that is not scanned counts as 0 in the total.'); if (list.some(o => o.open)) n.push('Students marked Needs checking get their rank after the sheet is corrected in Results.'); if (lost) n.push(`${lost} sheet${lost > 1 ? 's' : ''} without a clear roll number ${lost > 1 ? 'are' : 'is'} left out. Correct ${lost > 1 ? 'them' : 'it'} in Results.`); $('rnote').textContent = n.join(' ');
}
$('rall').onclick = () => { const by = new Map(gradeAll().map(r => [r.s.id, r])); let n = 0; $('rnames').querySelectorAll('[data-nm]').forEach(f => { const r = by.get(f.dataset.nm), v = f.querySelector('input').value; if (r && v.trim()) { setName(r, v); n++; } }); draw(); toast(`${n} name${n === 1 ? '' : 's'} saved.`); };
$('rnbox').ontoggle = () => { if (tab === 'reports') refresh(); };
$('rtbl').onclick = e => { const t = e.target.closest('tr[data-roll]'); if (!t) return; const r = gradeAll().filter(x => x.roll === t.dataset.roll).sort((a, b) => b.iss.length - a.iss.length || a.s.paper - b.s.paper)[0]; if (r) open(r.s.id); };
$('brank').onclick = () => { const G = gradeAll(); rankPdf($('brank'), snapshot(G), G, { school: cfg.school, exam: cfg.name, title: examName(), date: longDate(pubs[cfg.exam]?.info.date || today()) }); };
$('pastl').onclick = e => { const x = e.target.closest('[data-del]'); if (x) return askDel(x.dataset.del); const b = e.target.closest('[data-old]'), p = b && pubs[b.dataset.old]; if (p) rankPdf(b, p.rows, [], { school: p.info.school || cfg.school, exam: p.info.exam || cfg.name, title: p.info.title, date: longDate(p.info.date) }); };
$('bslink').onclick = () => copy($('slink').value, null, 'School link copied.');

async function ask(o) { const c = new AbortController(), t = setTimeout(() => c.abort(), 30000); try { let r, j; try { r = await fetch(lookUrl(), { method: 'POST', body: JSON.stringify(o), signal: c.signal }); } catch { throw new Error('off'); } try { j = await r.json(); } catch { throw new Error('page'); } if (!j.ok) throw Object.assign(new Error(j.error), { code: j.code || 0 }); return j; } finally { clearTimeout(t); } }
async function loadExams() {                     // the exams students may open, newest first
  let l = []; examErr = false;
  if (lookUrl()) try { const i = (await ask({ action: 'info' })).info; l = (Array.isArray(i) ? i : i ? [i] : []).map(x => ({ title: 'Model Exam', date: today(x.at), id: 'first', ...x })); } catch (e) { console.warn(e); examErr = true; l = exams || []; }
  else l = Object.values(pubs).map(p => p.info);
  const fr = l.find(x => x.id === 'front'); if (fr) { front = { school: String(fr.school || ''), exam: String(fr.exam || ''), head: String(fr.head || ''), now: String(fr.now || '') }; if (!HOSTED && away) disk.set('front', { url: away, front }).catch(() => {}); }
  exams = l.filter(x => x.id !== 'front').filter(x => /^[a-z0-9]+$/.test(x.id)).sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : b.at - a.at); drawHome(); if (!isAdmin) refresh();
}
$('tick').innerHTML = (() => { const on = ['2,4', '3,5', '4,6', '5,5', '6,4', '7,3', '8,2']; let s = ''; for (let y = 0; y < 9; y++) for (let x = 0; x < 10; x++) { const i = on.indexOf(x + ',' + y); s += `<circle cx="${15 + x * 30}" cy="${15 + y * 30}" r="${i < 0 ? 10.5 : 12.5}" ${i < 0 ? '' : `class="f" style="--i:${i}"`}/>`; } return s; })();
function drawHome() {
  const x = picked && exams?.find(e => e.id === picked); $('one').hidden = !x; $('exams').hidden = !!x;
  if (x) { $('odate').textContent = longDate(x.date); $('otitle').textContent = x.title; return; }
  $('hhead').textContent = (away ? front?.head || exams?.[0]?.head : cfg.head) || DEF.head;
  const lost = !HOSTED && !lookUrl() && !exams?.length; $('stext').textContent = exams?.length ? 'Choose your exam to see your marks.' : lost ? 'Open the full link that your school sent you.' : 'Your marks will be here as soon as your school publishes them.';
  $('tix').innerHTML = exams === null ? '<li class="none"><h3>Looking for results…</h3></li>' : exams.length ? exams.map((e, i) => { const d = dateOf(e.date); return `<li><a href="#exam-${e.id}"><span class="day"><span>${d.toLocaleDateString('en-GB', { weekday: 'long' })}</span><b class="fig">${d.getDate()}</b><span>${d.toLocaleDateString('en-GB', { month: 'long' })}<br>${d.getFullYear()}</span></span><span class="about">${i === 0 && Date.now() - e.at < 6048e5 ? '<span class="tag">New result</span>' : ''}<h3>${esc(e.title)}</h3><p>${esc(away ? (front?.now === e.id && front.exam) || e.exam : e.id === cfg.exam ? cfg.name : e.exam)}</p></span><span class="go"><span>See my result</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span></a></li>`; }).join('') : examErr ? '<li class="none"><h3>Could not reach the results</h3><p class="dim">Check the internet, then try again.</p><div><button class="btn" data-retry>Try again</button></div></li>' : lost ? '<li class="none"><h3>Which school?</h3><p class="dim">This address does not say which school you want. Use the link from your teacher. Teachers: press Admin and connect the Google Sheet once.</p></li>' : '<li class="none"><h3>No results yet</h3><p class="dim">Please check again later.</p></li>';
}
$('tix').onclick = e => { if (e.target.closest('[data-retry]')) { exams = null; drawHome(); loadExams(); } };
const lroll = $('l-roll');
$('bubs').innerHTML = Array.from({ length: 60 }, (_, i) => `<button type="button" tabindex="-1" data-c="${i % 6}" data-d="${i / 6 | 0}" aria-label="Digit ${i % 6 + 1} is ${i / 6 | 0}">${i / 6 | 0}</button>`).join('');
function drawRoll() { const v = lroll.value; [...$('cells').querySelectorAll('span')].forEach((s, i) => { s.textContent = v[i] || ''; s.classList.toggle('on', i === Math.min(v.length, 5)); }); $('bubs').querySelectorAll('button').forEach(b => b.classList.toggle('f', v[b.dataset.c] === b.dataset.d)); }
lroll.oninput = () => { lroll.value = lroll.value.replace(/\D/g, '').slice(0, 6); $('lmsg').textContent = ''; $('lres').innerHTML = ''; drawRoll(); };
$('bubs').onclick = e => { const b = e.target.closest('button'); if (!b) return; const c = +b.dataset.c, v = lroll.value; if (c > v.length) return $('lmsg').textContent = 'Fill the digits from left to right.'; lroll.value = v.slice(0, c) + b.dataset.d + v.slice(c + 1); $('lmsg').textContent = ''; $('lres').innerHTML = ''; drawRoll(); };
let asking = 0;
$('lform').onsubmit = async e => {
  e.preventDefault(); const roll = lroll.value, my = ++asking, say = t => { if (my === asking) $('lmsg').textContent = t; }; $('lres').innerHTML = ''; if (!/^\d{6}$/.test(roll)) return say('Type all 6 digits of the roll number.');
  let info = null, row = null; $('lgo').disabled = true; say('Looking…');
  try { if (lookUrl() && !HOSTED) { const j = await ask({ action: 'result', exam: picked, roll }); info = j.info; row = j.row; } else if (pubs[picked]) { info = pubs[picked].info; row = pubs[picked].rows[roll]; } }
  catch (x) { console.error(x); $('lgo').disabled = false; return say(x.message === 'key' || x.message === 'action' ? 'The school has not set up this page yet. Tell your teacher.' : 'Could not reach the results. Check the internet and try again.'); }
  $('lgo').disabled = false; if (my !== asking) return; if (!info) return say('These results are not open now. Please check later.'); if (!row) return say(`${info.title || 'This exam'} has no result for ${roll} yet. Check the number, and check that you opened the right exam.`);
  say(''); const ps = [1, 2].filter(p => row.p?.[p]), T = ps.reduce((a, p) => a + +row.p[p].t, 0), M = ps.reduce((a, p) => a + +row.p[p].m, 0);
  $('lres').innerHTML = `<div class="res"><div class="top"><div><h2>${esc(row.name || 'Roll number ' + roll)}</h2><p class="dim">${row.name ? `Roll number <span class="num">${roll}</span><br>` : ''}${esc(info.title || 'Model Exam')}, ${longDate(info.date || today(info.at))}</p></div><div class="fig num">${fmt(T)}<small>/${fmt(M)}</small></div></div><div class="cols">${ps.map(p => { const d = row.p[p]; return `<div class="v" style="gap:18px"><h3>${PN[p]} <span class="dim num" style="font-weight:500">${fmt(+d.t)}/${fmt(+d.m)}${d.r ? ` · Rank ${+d.r}` : ''}</span></h3>${d.s.map(([t, l, a, m]) => `<div class="sub"><span>${esc(t)}${l ? ` <span class="dim">${esc(l)}</span>` : ''}</span><span class="fig num">${fmt(+a)}<small>/${fmt(+m)}</small></span><i style="--w:${Math.max(0, Math.min(100, a / m * 100 || 0))}%"></i></div>`).join('')}</div>`; }).join('')}</div>${ps.length < 2 ? `<p class="dim">${PN[3 - ps[0]]} is not published for this roll number.</p>` : ''}</div>`; $('lres').scrollIntoView({ behavior: 'smooth', block: 'start' });
};
async function student() {                       // which school's results this screen shows
  if (HOSTED) return loadExams(); const m = new URLSearchParams(location.search).get('s'), cl = typeof SCHOOL_LINK === 'string' ? SCHOOL_LINK.trim() : '', cf = GURL.test(cl) ? cl : '';
  if (m && /^[\w-]{20,}$/.test(m)) { away = `https://script.google.com/macros/s/${m}/exec`; disk.set('student', away).catch(() => {}); if (/iPhone|iPad/.test(navigator.userAgent)) document.querySelector('link[rel=manifest]')?.remove(); } else if (!goog.url) away = cf || await disk.get('student').catch(() => '') || '';
  if (away) { const c = await disk.get('front').catch(() => null); if (c?.url === away) front = c.front; }
  if (away && isAdmin && !goog.url) { isAdmin = false; try { sessionStorage.removeItem('omr-admin'); } catch {} adminUi(); location.hash = 'admin'; route(); $('amsg').textContent = 'This device now belongs to your school. Type the password once to bring everything here.'; }
  if (away && away === goog.url) away = '';
  const own = !!goog.url && !!goog.key && !!goog.last, app = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (!SLINK) kid = !own && (CONF || (app && !!(await disk.get('kid').catch(() => false)))); else if (!own) disk.set('kid', true).catch(() => {}); if (isAdmin) kid = false; adminUi();
  loadExams();
}
// The link with ?s= is the students' link and never shows Admin. So once the admin is in, the address goes back to the plain one
function plainAddr() { if (location.search) try { history.replaceState(null, '', location.pathname + location.hash); } catch {} }
drawRoll();

// ---------- Install app button ----------
function installer() {
  const b = document.querySelector('.inst'), alone = matchMedia('(display-mode: standalone)').matches || navigator.standalone; let ask = null;
  if (alone) return; b.hidden = false;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); ask = e; b.hidden = false; });
  addEventListener('appinstalled', () => { ask = null; b.hidden = true; toast('OMR Scanner is installed. Open it from its own icon.'); });
  b.onclick = async () => {
    if (ask) { const a = ask; ask = null; a.prompt(); const c = await a.userChoice.catch(() => null); if (c?.outcome === 'accepted') b.hidden = true; return; }
    // iPhone and some browsers have no install window of their own, so show where their menu is
    const u = navigator.userAgent, ios = /iPhone|iPad/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1);
    $('hows').innerHTML = (ios ? ['Open this page in Safari.', 'Press the Share button (a square with an arrow).', 'Choose “Add to Home Screen”, then press Add.'] : /Android/.test(u) ? ['Open this page in Chrome.', 'Press the three dots at the top right.', 'Choose “Add to Home screen” or “Install app”, then press Install.'] : ['Open this page in Chrome or Edge.', 'Press the install icon at the right end of the address bar. In Chrome it is also under the three dots → Cast, save and share.', 'Press Install. If it is already installed, open it from your apps.']).map(x => `<li>${x}</li>`).join('');
    $('how').showModal();
  };
}
$('howx').onclick = () => $('how').close();

// ---------- hero picture, tabs, start ----------
$('rings').innerHTML = (() => { const K = 'BDACBADCABDCABDACDBBACDADBCCABDABCCBADBDACABDCBACD', was = { 4: 'A', 12: 'A', 20: 'D', 33: 'A', 41: 'B', 47: 'D', 9: 'AC', 26: 'BD', 38: 'AD', 15: '', 44: '' };
  return OMR.LAYOUT(1).q.map((row, i) => { const m = was[i + 1] ?? K[i]; return row.map((c, j) => !m.includes(L4[j]) ? '' : `<circle cx="${c.x}" cy="${c.y}" r="6.6" fill="none" stroke="${m === K[i] ? '#3f74ff' : '#e0246f'}" stroke-width="2.1"/>` + (m.length > 1 ? `<path d="M${c.x - 6} ${c.y - 6}l12 12m0-12l-12 12" stroke="#e0246f" stroke-width="1.8"/>` : '')).join(''); }).join(''); })();
let tab = 'home'; const TABS = ['home', 'admin', 'scan', 'results', 'reports', 'keys', 'students', 'sheets', 'setup'];
function route() { const h = location.hash.slice(1); tab = TABS.includes(h) ? h : 'home'; const ex = h.startsWith('exam-') ? h.slice(5) : ''; if (ex !== picked) { picked = ex; $('l-roll').value = ''; $('lres').innerHTML = ''; $('lmsg').textContent = ''; drawRoll(); } drawHome(); drawAdmin(); if (!isAdmin && tab !== 'home') tab = 'admin'; if (isAdmin && tab === 'admin') tab = 'scan'; TABS.forEach(t => $(t).hidden = t !== tab); document.querySelectorAll('nav a').forEach(a => a.getAttribute('href') === '#' + tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')); kmsg(''); draw(); scrollTo(0, 0); }
addEventListener('hashchange', route);
document.querySelector('nav').onclick = e => { const a = e.target.closest('a'); if (a) { e.preventDefault(); location.hash = a.getAttribute('href'); if (tab !== a.getAttribute('href').slice(1)) setTimeout(route, 0); } };
$('log').onclick = e => { const b = e.target.closest('[data-id]'); if (b) open(b.dataset.id); }; $('tbl').onclick = e => { const p = e.target.closest('[data-rep]'); if (p) { if (!p.disabled) report([p.dataset.rep], p); return; } const b = e.target.closest('tr[data-id]'); if (b) { const r = view === 'both' && rowsFor(gradeAll()).find(x => x.id === b.dataset.id); open(r ? r.ids.find(i => i && grade(sheets.get(i)).iss.length) || b.dataset.id : b.dataset.id); } };
$('q').oninput = () => refresh(); $('sort').onchange = () => refresh(); $('brev').onclick = () => { rev = !rev; $('brev').setAttribute('aria-pressed', rev); $('brev').className = rev ? 'btn' : 'btn o'; refresh(); };
$('bfile').onclick = () => $('file').click(); $('bcam').onclick = camera; $('bstop').onclick = stopCam; for (const i of ['file', 'shot']) $(i).onchange = e => { const f = [...e.target.files]; e.target.value = ''; scan(f); };
const H = $('hero'); for (const n of ['dragover', 'dragleave', 'drop']) addEventListener(n, e => { e.preventDefault(); H.classList.toggle('over', n === 'dragover'); if (n === 'drop' && live && tab === 'scan') scan([...e.dataTransfer.files]); });

const start = msg => { live = true; if (HOSTED) loadExams(); $('bfile').disabled = $('bcam').disabled = false; $('ready').textContent = msg; $('ready').hidden = !isAdmin; draw(); drawAdmin(); };
const loadLocal = async () => { try {
  const [k, v, g] = await Promise.all([disk.keys(), disk.all(), disk.get('google')]); if (g) goog = { ...goog, ...g };
  k.forEach((p, i) => { const x = v[i]; if (p === 'exam/config') cfg = { ...DEF, ...x }; else if (p === 'exam/keys') keys = x; else if (p === 'exam/students') setRoster(x.list || []); else if (p === 'exam/meta') meta = { ...meta, ...x, s: x.s || null }; else if (p === 'exam/published' && x.rows) pubs.first = oldPub(x); else if (String(p).startsWith('exam/pub_')) pubs[x.id] = x; else if (String(p).startsWith('sheets/') && goodSheet(x) && !sheets.has(x.id)) sheets.set(x.id, x); });
  if (!meta.s) { meta.s = { cfg: oldStamps(k.includes('exam/config') ? cfg : {}, meta.cfg), keys: oldStamps(keys, meta.keys), pubs: Object.fromEntries(Object.values(pubs).map(p => [p.id, p.info.at || 1])) }; if (goog.url) goog.dirty = true; } for (const id in pubs) meta.s.pubs[id] ||= pubs[id].info.at || 1; rebase();
  if (!k.length) { const d = JSON.parse(localStorage.getItem('omr-panakkad-v1') || 'null'); if (d) { cfg = { ...DEF, ...d.cfg }; keys = d.keys || {}; setRoster(d.roster || []); (d.sheets || []).filter(goodSheet).forEach(s => { sheets.set(s.id, s); put('sheets/' + s.id, s); }); saveCfg(); saveKeys(); saveRoster(); } }
  navigator.storage?.persist?.().catch(() => {});
} catch (e) { console.error(e); toast('This browser is not keeping data. Download a backup before closing.'); } };
const connect = d => {
  let a = false, b = false, up = false; const offline = [...sheets.values()], had = live; 
  const go = () => { if (!a || !b || up) return; up = true; db = d; if (had) { offline.forEach(s => { sheets.set(s.id, s); saveSheet(s); }); if (Object.keys(keys).length) saveKeys(); } start('Saved automatically'); };
  const fail = e => { console.error(e); if (!live) loadLocal().then(() => start('Saved in this browser only')); };
  d.collection('exam').onSnapshot(q => { if (q.metadata?.fromCache && !a && !q.docs.length) return; const np = {}; for (const id in pubs) if (chain['exam/pub_' + id]) np[id] = pubs[id]; for (const x of q.docs) { const v = JSON.parse(JSON.stringify(x.data())), p = 'exam/' + x.id; if (chain[p]) continue; if (x.id === 'config') cfg = { ...DEF, ...v }; if (x.id === 'keys') keys = { ...(had && !up ? keys : {}), ...v }; if (x.id === 'students') setRoster(v.list || []); if (x.id === 'published' && v.rows) np.first = oldPub(v); if (x.id.startsWith('pub_')) np[v.id] = v; } pubs = np; if (up) loadExams(); a = true; go(); if (up && !busy()) draw(); }, fail);
  d.collection('sheets').onSnapshot(q => {
    if (q.metadata?.fromCache && !b && !q.docs.length) return;
    for (const c of q.docChanges()) { const x = c.doc; if (chain['sheets/' + x.id]) continue; if (c.type === 'removed') { sheets.delete(x.id); continue; } const v = JSON.parse(JSON.stringify(x.data())); v.id = x.id; if (goodSheet(v)) { if (cur?.s.id !== x.id) sheets.set(x.id, v); } }
    b = true; go(); if (up && !busy()) refresh();
  }, fail);
};
const busy = () => tab !== 'scan' && tab !== 'results' && tab !== 'reports' && /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName);
adminUi(); route();
if (!HOSTED) {
  loadLocal().then(async () => { await student(); start(linked() ? 'Checking your other devices…' : 'Saved in this browser only'); if (linked()) gsync(true); });
  if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(console.warn);
  installer();
} else {
  const t = setTimeout(() => { if (!live) loadLocal().then(() => start('Offline: saved in this browser for now')); }, 15000);
  claude.use('db').then(d => { if (d) connect(d); else if (!live) { clearTimeout(t); loadLocal().then(() => start('Saved in this browser only')); } }).catch(() => {});
  claude.use('sample').then(s => { sample = s; draw(); }).catch(() => {}); claude.use('downloads').then(d => dls = d).catch(() => {});
}
}
