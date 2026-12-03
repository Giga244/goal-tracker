# Goal Tracker by flip.ya

A simple personal daily goals tracker. It runs in the browser, can be added to the iPhone Home Screen, works offline, and keeps all data on the device.

## What it does

- Daily goals you write yourself: tick them off, or type a number toward a target.
- Each goal can have an emoji, a category you write yourself, and its own weekdays.
- A mood and a short note for each day.
- Daily score, streaks, perfect days, a calendar coloured by how much was done, and 7 / 30 day statistics.
- Steps from Apple Health through an Apple Shortcut (or typed by hand).
- Backup to a file and restore from it, with a reminder when the last backup is older than 7 days.
- Undo after deleting a goal.

## Try it on a computer

```
node tools/serve.mjs
```

Then open http://localhost:4810

## Check the rules still work

```
node --test "tests/*.test.mjs"
```

## Where things are

| File | What it is |
| --- | --- |
| `index.html` | The page and the tab bar |
| `css/style.css` | All the looks |
| `js/store.js` | The data and saving it on the device |
| `js/schema.js` | The shape of the saved data; makes old saved data load safely |
| `js/logic.js` | The rules: scores, streaks, statistics, reading step counts |
| `js/dates.js` | Date helpers |
| `js/views/day.js` | The Today screen |
| `js/views/calendar.js` | The Calendar screen |
| `js/views/stats.js` | The Stats screen |
| `js/views/settings.js` | Goals list, steps setup, backup |
| `js/editor.js` | The add / edit goal form |
| `js/steps.js` | Steps sync with the Apple Shortcut |
| `js/backup.js` | Saving a backup file |
| `js/motivation.js` | The lines shown when all goals are done |
| `sw.js` | Offline mode |
| `tools/` | A small test server and the icon maker |

## After changing the app

Raise the number in `CACHE` at the top of `sw.js` (for example from `goal-tracker-v2` to `goal-tracker-v3`). Phones then pick up the new version the second time the app is opened.

## Steps from Apple Health

A web app cannot read Apple Health, and a Home Screen app keeps its data apart from Safari. So the steps travel through the clipboard:

1. "Sync from Health" in the app runs the Shortcut named in Settings (`Goal Steps`).
2. The Shortcut reads today's steps and copies the number.
3. Back in the app, "Paste steps" reads the number.

The Shortcut has three actions: **Find Health Samples** (Type is Steps, Start Date is today), **Calculate Statistics** (Sum), **Copy to Clipboard**.
