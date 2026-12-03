# Goal Tracker by flip.ya

A simple personal daily goals tracker. It runs in the browser, can be added to the iPhone Home Screen, works offline, and keeps all data on the device.

## What it does

- Daily goals you write yourself: tick them off, or type a number toward a target.
- Each goal can have an emoji, a category you write yourself, and either its own weekdays or "times per week" (for example 4 times a week, on any days).
- A pencil on each goal, or pressing and holding the goal, opens its edit screen.
- A mood and a short note for each day.
- Daily score, streaks, perfect days, a calendar coloured by how much was done, and 7 / 30 day statistics.
- Steps from Apple Health through an Apple Shortcut (or typed by hand).
- Calorie counting: a photo of the food (or a typed description) is estimated by an AI, checked by you, and added to the day's food list. Setup: [docs/FOOD-SETUP.md](docs/FOOD-SETUP.md).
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
| `js/food.js` | The food list, the add / edit food forms, and talking to the food server |
| `js/photo.js` | Makes a photo small before it is sent |
| `worker/food-worker.js` | The food server (a Cloudflare Worker). It holds the secret AI key |
| `docs/FOOD-SETUP.md` | How to set up food photos, click by click |
| `js/backup.js` | Saving a backup file |
| `js/motivation.js` | The lines shown when all goals are done |
| `sw.js` | Offline mode |
| `tools/` | A small test server, a stand-in food server for testing, and the icon maker |

## After changing the app

Raise the number in `CACHE` at the top of `sw.js` (for example from `goal-tracker-v4` to `goal-tracker-v5`). Phones then pick up the new version the second time the app is opened.

## "Times per week" goals

A goal can be set to a number of times per week (1 to 7) instead of fixed weekdays. Weeks run from Monday to Sunday.

- It shows every day, with progress such as "2/4 this week".
- Once the number is reached it counts as done for the rest of that week.
- The daily score only counts it on days it was done, or after the week's number is reached. A skipped day costs nothing.
- Its streak counts weeks in a row where the number was reached. The week still running never breaks it.
- In Stats it is measured in times (for example "3 of 4 times" over 7 days).

## Steps from Apple Health

A web app cannot read Apple Health, and a Home Screen app keeps its data apart from Safari. So the steps travel through the clipboard:

1. "Sync from Health" in the app runs the Shortcut named in Settings (`Goal Steps`).
2. The Shortcut reads today's steps and copies the number.
3. Back in the app, "Paste steps" reads the number.

The Shortcut has three actions: **Find Health Samples** (Type is Steps, Start Date is today), **Calculate Statistics** (Sum), **Copy to Clipboard**.

## Calories from food photos

One number goal can be marked "This is my calories goal". It then gets a food list for each day, and its number is the sum of that list.

- "📷 Add food" takes or picks a photo. The app shrinks it to at most 1024 pixels on the long side and sends it to the food server. The answer (name, portion, calories, protein, carbs, fat) is shown to be checked and changed before it is saved.
- "Type food" sends a short description instead, or lets the numbers be typed by hand with no AI.
- Photos are never saved. Only the names and numbers are, under `food` in the saved data, so they are in the backup file.
- The goal counts as done for the day once the target is reached.

### Why there is a server

The app is a public website, so a secret key can never be inside it. The key lives in a Cloudflare Worker (`worker/food-worker.js`) as a secret, and the Worker only answers requests that carry the owner's passcode. The server address and the passcode are saved on the device, apart from the goals, and are not in the backup file.

**Never put an API key or the passcode in this repository.**

### Trying it without spending money

```
node tools/serve.mjs
node tools/food-server-local.mjs
```

The second command runs the real server code on this computer with a pretend AI. In the app's Settings use the address `http://localhost:4811` and the passcode `local-test-passcode`.
