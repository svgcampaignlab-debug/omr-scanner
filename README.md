# OMR Scanner

Scans the C M Kids Scholarship practice OMR sheets (Paper I and Paper II) and gives marks for each subject. It runs in the browser: no server and no installation.

## Put it on GitHub Pages

1. Create a new repository on GitHub, for example `omr-scanner`. On a free account it must be **Public**.
2. Choose **Add file → Upload files**. Open this folder, select everything inside it, including the `assets` and `vendor` folders, and drag it in. Press **Commit changes**.
3. Open **Settings → Pages**. Under *Branch* choose `main` and `/ (root)`, then **Save**.
4. After a minute or two the app is at `https://YOUR-NAME.github.io/omr-scanner/`.

Use that address, not the files on your computer: the camera, saving and PDF download need a web address. Press **Install app** on the screen to install it with its own icon. It then also opens without internet.

## Several teachers

One GitHub page is enough. Send the same link to everyone: each person installs it, sets their own school name and connects their own Google Sheet. Nobody sees another person's work.

## First use

1. Press **Admin** and enter the password. **Settings**: school name, sets in use, marks.
2. **Sheets**: download the OMR PDF with your school's name. Print on A4 at *Actual size* (100%).
3. **Keys**: enter the answers for each set. In Paper I press a language (Arabic, Urdu, Malayalam, Sanskrit and so on), enter its answers, then press the next language. All of them are kept.
4. **Students**: paste roll numbers and names. On GitHub names come from this list; handwriting is not read.
5. **Scan**: for Paper I choose the language of the sheets, scan them all, then change it for the next language. With *From the sheet* the app reads the language bubble instead. If the bubble and your choice differ, the sheet is marked *Check*. Use photos, scanner PDF or live camera. Two bubbles in one question are Invalid and get no mark.
6. **Results**: look at the sheets marked *Check*, then publish to students or download for Excel.

## Admin and students

- The page opens on **Home**, which shows each published exam with its title and date. A student opens one and types the roll number. Everything else is behind **Admin**. The first password is not written here because this file is public. Change it in **Settings → Admin password**.
- Press **Results → Publish results** when the marks are final. Sheets marked *Check* are left out. After a correction press **Publish again**; **Take back** hides the results. You choose the title and date when you publish.
- For another exam use **Settings → Start the next exam**. It clears sheets and keys, and the earlier published results stay on Home.
- Give students the link from **Settings → Student results**. It works after the Google Sheet is connected. If only one school uses the page, you can instead put the Web app link in `config.js`, and then the plain address works for students.
- Anyone who knows a roll number can see that student's name and marks.
- The password locks the screen of a device you share. It is not strong protection against someone with technical skill who has your unlocked phone or computer in hand. Students' own phones never receive the other marks, keys or settings.
- Forgot the password? Clearing this site's data in the browser resets it, and also deletes what is saved on that device. Sync with Google or download a backup regularly.

## Report cards

In **Results**, press **PDF** beside a student, or **Report cards PDF** for everyone in the list (one A4 page each). Only the admin can make them. Papers marked *Check* are left out until corrected.

## Google Sheets backup

Every teacher connects their own Google Sheet. In the app open **Settings → Google Sheets backup** and:

1. Make a new sheet at [sheets.new](https://sheets.new).
2. In the sheet open **Extensions → Apps Script**, delete what is there, paste the code from the app (**Copy code**) and save.
3. **Deploy → New deployment → Web app**. *Execute as*: **Me**. *Who has access*: **Anyone**. Press **Deploy**.
4. **Authorize access** with your Google account. If Google says the app is not verified: **Advanced → Go to … (unsafe) → Allow**. The code can open only this one sheet.
5. Copy the **Web app URL** (it ends with `/exec`) and paste it in the app. It connects at once and then syncs after every change.

- Copy the code from inside the app, not from `google-backup.js`: the app puts your own secret key in it. Do **not** upload the finished code to GitHub.
- If *Anyone* is missing, your school's Google account blocks it. Use a personal Gmail account.
- For a second device use **Copy connection code** and paste that in the same box there.
- Pictures of the sheets are not sent to Google. They stay on the device that scanned them.

## Privacy

The code in a public repository is visible to everyone. Student names, marks and answer keys are **not** in it: they stay in the browser of each device, and in your Google Sheet if you connect one. Do not upload backup files to the repository.

## Files

| File | What it does |
| --- | --- |
| `index.html` | Page and design |
| `app.js` | Scanning, marking, results, settings, Google sync |
| `config.js` | Optional: results link for the plain address |
| `report.js` | Draws the report card PDF |
| `engine.js` | Finds the sheet in a picture and reads the bubbles |
| `google-backup.js` | Template of the Apps Script code |
| `sw.js`, `manifest.webmanifest` | Install as an app, work offline |
| `assets/` | Fonts, pictures and the blank sheet PDF |
| `vendor/` | [pdf.js](https://github.com/mozilla/pdf.js) 3.11.174 (Apache 2.0), [pdf-lib](https://github.com/Hopding/pdf-lib) 1.17.1 and its fontkit 1.1.1 (MIT) |

Fonts: League Spartan and Figtree, SIL Open Font License.

The starting school name is in `app.js`, in the line that begins `const DEF`.
