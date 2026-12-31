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

1. Press **Admin** and make a password. **Settings**: school name, sets in use, marks.
2. **Sheets**: download the OMR PDF with your school's name. Print on A4 at *Actual size* (100%).
3. **Keys**: enter the answers for each set. In Paper I press a language (Arabic, Urdu, Malayalam, Sanskrit and so on), enter its answers, then press the next language. All of them are kept.
4. **Students**: paste roll numbers and names. On GitHub names come from this list; handwriting is not read.
5. **Scan**: for Paper I choose the language of the sheets, scan them all, then change it for the next language. With *From the sheet* the app reads the language bubble instead. If the bubble and your choice differ, the sheet is marked *Check*. Use photos, scanner PDF or live camera. Two bubbles in one question are Invalid and get no mark.
6. **Results**: look at the sheets marked *Check*, then publish to students or download for Excel.

## Every device shows the same

After the Google Sheet is connected (see below), keys, results, students, settings and published exams are saved in it after every change. Another device that is open picks up changes within about half a minute.

- **Link for students:** press **Copy link** after publishing, or **Settings → Copy school link**. It has `?s=` in it, works on every phone and computer, and never shows **Admin**.
- On your own phone you can also scan the QR code under **Settings → Use it on every device**.
- Optional: to make the short address without `?s=` work too, follow **Settings → Make the short GitHub address work too** once. That uses a small file, `config.js`.
- The link with `?s=` is for students: it shows only the results, no **Admin** button. Once the school link is in `config.js`, the plain address does not show **Admin** to visitors either. The admin opens the address with `#admin` at the end, or scans the QR code. On a device where the admin has already signed in, the plain address still shows **Admin**.
- Then type the password. Everything comes to that device.
- Full pictures of the sheets stay on the device that scanned them.

## Admin and students

- The page opens on **Home**, which shows each published exam with its title and date. A student opens one and types the roll number. Everything else is behind **Admin**.
- The admin password can be written in the private Apps Script code, in the line `ADMIN_PASSWORD`. If that line is empty, the first person to press **Admin** makes it. Never write it in a file on GitHub. Five wrong tries close sign-in for 15 minutes, thirty for a day.
- Press **Results → Publish results** when the marks are final. Sheets marked *Check* are left out. After a correction press **Publish again**; **Unpublish** hides the results and keeps the marks. **Delete exam** removes a trial exam completely; older exams have their own **Delete** in the list below. You choose the title and date when you publish.
- For another exam use **Settings → Start the next exam**. It clears sheets and keys, and the earlier published results stay on Home.
- Publishing needs the Google Sheet. The app asks for it if it is not connected.
- Anyone who knows a roll number can see that student's name and marks.
- **Lock** closes admin on a device. On a borrowed device use **Settings → Sign out and clear this device**.
- Forgot the password? In Apps Script change `ADMIN_PASSWORD` or raise the number at `RESET` by 1 (this also lifts the 15-minute lock), then **Deploy → Manage deployments → Edit → New version**. The new one works at once.

## Scanning and reports
On the **Scan** page choose **Paper I**, **Paper II** or **Both, mixed**. The two papers of a student are joined by the roll number.

The name is read from the capital letters in the name boxes. Check it and press **Save name** once; it then shows on both papers and in every report. Names in **Students** are always used first.

**Reports → Mark list PDF** has every student with the marks of Paper I and Paper II, the total and the rank, best first. Equal totals share a rank and the next total takes the very next rank (1, 1, 2). **Report cards PDF** makes one page for each student.

## Report cards

In **Results**, press **PDF** beside a student, or **Reports → Report cards PDF** for everyone (one A4 page each). Only the admin can make them. Papers marked *Check* are left out until corrected.

## Google Sheets backup

Every teacher connects their own Google Sheet. In the app open **Settings → Google Sheets backup** and:

1. Make a new sheet at [sheets.new](https://sheets.new).
2. In the sheet open **Extensions → Apps Script**, delete what is there, paste the code from the app (**Copy code**) and save.
3. **Deploy → New deployment → Web app**. *Execute as*: **Me**. *Who has access*: **Anyone**. Press **Deploy**.
4. **Authorize access** with your Google account. If Google says the app is not verified: **Advanced → Go to … (unsafe) → Allow**. The code can open only this one sheet.
5. Copy the **Web app URL** (it ends with `/exec`) and paste it in the app. It connects at once and then syncs after every change.

- Copy the code from inside the app, not from `google-backup.js`: the app puts your own secret key in it. Do **not** upload the finished code to GitHub.
- If *Anyone* is missing, your school's Google account blocks it. Use a personal Gmail account.
- Pictures of the sheets are not sent to Google. They stay on the device that scanned them.

## Privacy

The code in a public repository is visible to everyone. Student names, marks and answer keys are **not** in it: they stay in the browser of each device, and in your Google Sheet if you connect one. Do not upload backup files to the repository.

## Files

| File | What it does |
| --- | --- |
| `index.html` | Page and design |
| `app.js` | Scanning, marking, results, settings, Google sync |
| `config.js` | Optional and not in the download: your school's link for the short address |
| `report.js` | Draws the report card PDF |
| `engine.js` | Finds the sheet in a picture and reads the bubbles |
| `google-backup.js` | Template of the Apps Script code |
| `sw.js`, `manifest.webmanifest` | Install as an app, work offline |
| `assets/` | Fonts, pictures and the blank sheet PDF |
| `vendor/` | [pdf.js](https://github.com/mozilla/pdf.js) 3.11.174 (Apache 2.0), [pdf-lib](https://github.com/Hopding/pdf-lib) 1.17.1 and its fontkit 1.1.1 (MIT), [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) 1.4.4 (MIT) |

Fonts: League Spartan and Figtree, SIL Open Font License.

The starting school name is in `app.js`, in the line that begins `const DEF`.
