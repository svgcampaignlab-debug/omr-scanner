/* The Apps Script code that Settings shows. The app fills in __SECRET__ and leaves the password empty.
   Never put a real secret key in this file: everything on GitHub Pages is public. */
const GOOGLE_SCRIPT = `/**
 * OMR Scanner backup. Paste into Extensions > Apps Script of your Google Sheet, then deploy as a Web app.
 * The next line lets this code open only this one sheet, nothing else in your Drive.
 * @OnlyCurrentDoc
 */
const SECRET = '__SECRET__';
// The admin password may be written between these quotes. To reset it, change it here, then Deploy > Manage deployments > Edit > New version.
const ADMIN_PASSWORD = '__PASSWORD__';
// To bring that password back and lift a lock after wrong tries, raise this number by 1 and deploy a new version.
const RESET = 1;
const CODE = 3;

// Opening the Web app link in a browser shows this line, so you can see that it works
function doGet() {
  return ContentService.createTextOutput('OMR Scanner is working. Code version ' + CODE + '. Admin password written in the code: ' + (ADMIN_PASSWORD ? 'yes' : 'no') + '. Reset number: ' + RESET + '.');
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(25000);
    const r = JSON.parse(e.postData.contents);
    const open = SpreadsheetApp.getActiveSpreadsheet();
    // The only two things anyone may ask without the key: has anything been published, and one roll number's own result
    if (r.action === 'info' || r.action === 'result') {
      // Each row of this tab is: exam, roll number (or the word info), data
      const pub = open.getSheetByName('Published exams'), n = pub ? pub.getLastRow() : 0;
      const rows = n ? pub.getRange(1, 1, n, 3).getValues() : [];
      const read = function (x) { return JSON.parse(String(x[2]).slice(1)); };
      const infos = rows.filter(function (x) { return x[1] === 'info'; });
      if (r.action === 'info') return reply({ ok: true, info: infos.map(read) });
      const own = infos.filter(function (x) { return String(x[0]) === String(r.exam); })[0];
      const hit = rows.filter(function (x) { return x[1] !== 'info' && String(x[0]) === String(r.exam) && String(x[1]).padStart(6, '0') === String(r.roll); })[0];
      return reply({ ok: true, info: own ? read(own) : null, row: own && hit ? read(hit) : null });
    }
    // Signing in as admin on a new device: the right password gets the key. Five wrong tries close it for 15 minutes, thirty for a day
    if (r.action === 'login') {
      const door = loginTab(open), t = Date.now();
      if (!door || String(door.v[0]).length < 65) return reply({ ok: false, error: 'nopass' });
      const st = door.v[1] ? JSON.parse(String(door.v[1]).slice(1)) : { n: 0, until: 0 };
      if (t < st.until) return reply({ ok: false, error: 'wait' });
      const good = String(door.v[0]) === '#' + r.pass;
      if (good) { st.n = 0; } else { st.n++; if (st.n % 30 === 0) st.until = t + 864e5; else if (st.n % 5 === 0) st.until = t + 9e5; }
      door.tab.getRange(2, 1, 1, 1).setValues([['#' + JSON.stringify(st)]]);
      return reply(good ? { ok: true, key: SECRET } : { ok: false, error: 'pass' });
    }
    if (r.key !== SECRET) return reply({ ok: false, error: 'key' });
    const book = open;
    if (r.action === 'setpass') { const d = loginTab(book); setLogin(book, '#' + r.pass, d ? String(d.v[2] || '') : ''); return reply({ ok: true }); }
    if (r.action === 'publish') {
      const p = book.getSheetByName('Published exams') || book.insertSheet('Published exams');
      const had = p.getLastRow() ? p.getRange(1, 1, p.getLastRow(), 3).getValues() : [];
      const all = had.filter(function (x) { return String(x[0]) !== String(r.exam); }).concat(r.rows.map(function (x) { return [r.exam, x[0], x[1]]; }));
      p.clearContents();
      if (all.length) {
        roomFor(p, all.length);
        p.getRange(1, 1, p.getMaxRows(), 3).setNumberFormat('@');
        p.getRange(1, 1, all.length, 3).setValues(all);
      }
      return reply({ ok: true, many: true });
    }
    const store = book.getSheetByName('App data') || book.insertSheet('App data');
    if (r.action === 'pull' && r.have && store.getLastRow() && String(store.getRange(1, 1, 1, 1).getValues()[0][0]) === r.have) return reply({ ok: true, same: true, rev: r.have, now: Date.now(), door: !!loginTab(book) });
    const cells = store.getLastRow() ? store.getRange(1, 1, store.getLastRow(), 1).getValues().map(function (x) { return String(x[0]); }) : [];
    const rev = cells.length ? cells[0] : '';
    if (r.action === 'pull') return reply({ ok: true, rev: rev, now: Date.now(), door: !!loginTab(book), data: cells.slice(1).map(function (s) { return s.slice(1); }).join('') });
    if (r.action !== 'push') return reply({ ok: false, error: 'action' });
    if (r.rev !== rev) return reply({ ok: false, error: 'changed' });

    // Results first, for people to read
    r.tables.forEach(function (t) {
      const sh = book.getSheetByName(t.name) || book.insertSheet(t.name);
      sh.clearContents();
      if (!t.rows.length) return;
      roomFor(sh, t.rows.length);
      t.text.forEach(function (c) { sh.getRange(1, c, sh.getMaxRows(), 1).setNumberFormat('@'); });
      sh.getRange(1, 1, t.rows.length, t.rows[0].length).setValues(t.rows);
      sh.getRange(1, 1, 1, t.rows[0].length).setFontWeight('bold');
      sh.setFrozenRows(1);
    });
    // Then the full data the app reads back. Each piece starts with # so Sheets keeps it as text
    const next = 'r' + Date.now(), out = [[next]];
    for (let i = 0; i < r.data.length; i += 45000) out.push(['#' + r.data.slice(i, i + 45000)]);
    store.clearContents();
    store.getRange(1, 1, out.length, 1).setValues(out);
    store.hideSheet();
    if (r.pass && !loginTab(book)) setLogin(book, '#' + r.pass, '');
    return reply({ ok: true, rev: next });
  } catch (err) {
    return reply({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

// The hidden App login tab holds: password (hashed), wrong tries, and the password last written in this code
function setLogin(book, hash, seen) {
  const tab = book.getSheetByName('App login') || book.insertSheet('App login');
  tab.getRange(1, 1, 3, 1).setValues([[hash], ['#' + JSON.stringify({ n: 0, until: 0 })], [seen]]);
  tab.hideSheet();
  return tab;
}
function loginTab(book) {
  let tab = book.getSheetByName('App login'), v = tab && tab.getLastRow() ? tab.getRange(1, 1, 3, 1).getValues().map(function (x) { return x[0]; }) : null;
  if (ADMIN_PASSWORD) {
    const own = '#' + Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'omr-admin:' + ADMIN_PASSWORD, Utilities.Charset.UTF_8).map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join(''), seen = own + '/' + RESET;
    if (!v || String(v[2]) !== seen) { tab = setLogin(book, own, seen); v = [own, '', seen]; }   // first use, or the password or the number above was changed
  }
  return v ? { tab: tab, v: v } : null;
}

function roomFor(sheet, rows) {
  const have = sheet.getMaxRows();
  if (rows > have) sheet.insertRowsAfter(have, rows - have);
}

function reply(o) {
  o.code = CODE;
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
`;
