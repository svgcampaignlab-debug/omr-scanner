/* The Apps Script code that Settings shows. The app fills in __SECRET__.
   Never put a real secret key in this file: everything on GitHub Pages is public. */
const GOOGLE_SCRIPT = `/**
 * OMR Scanner backup. Paste into Extensions > Apps Script of your Google Sheet, then deploy as a Web app.
 * The next line lets this code open only this one sheet, nothing else in your Drive.
 * @OnlyCurrentDoc
 */
const SECRET = '__SECRET__';

// Opening the Web app link in a browser shows this line, so you can see that it works
function doGet() {
  return ContentService.createTextOutput('OMR Scanner backup is working. Paste this link in the app under Settings.');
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
    if (r.key !== SECRET) return reply({ ok: false, error: 'key' });
    const book = open;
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
    const cells = store.getLastRow() ? store.getRange(1, 1, store.getLastRow(), 1).getValues().map(function (x) { return String(x[0]); }) : [];
    const rev = cells.length ? cells[0] : '';
    if (r.action === 'pull') return reply({ ok: true, rev: rev, data: cells.slice(1).map(function (s) { return s.slice(1); }).join('') });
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
    return reply({ ok: true, rev: next });
  } catch (err) {
    return reply({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function roomFor(sheet, rows) {
  const have = sheet.getMaxRows();
  if (rows > have) sheet.insertRowsAfter(have, rows - have);
}

function reply(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
`;
