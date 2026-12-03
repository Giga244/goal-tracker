// Getting today's steps from Apple Health into the app.
//
// A web app cannot read Apple Health, and an app on the iPhone Home Screen keeps its data
// apart from Safari. So the steps travel through the clipboard:
//   1. "Sync from Health" here runs the user's Shortcut (shortcuts://run-shortcut?name=...).
//   2. The Shortcut reads today's steps from Health and copies the number.
//   3. The user comes back to the app, which offers a "Paste steps" button.

import { getState, setValue, setSetting, refresh } from './store.js';
import { todayKey, keyOf } from './dates.js';
import { parseSteps } from './logic.js';
import { openSheet, closeSheet } from './sheet.js';
import { esc, fmt, icons, isIOS, toast } from './util.js';

const PENDING_KEY = 'goal-tracker-sync-pending';
const PENDING_MS = 10 * 60 * 1000;
let leftTheApp = false;

export function stepsGoal() {
  return getState().goals.find((g) => g.isSteps && !g.archivedAt) || null;
}

// True for ten minutes after "Sync" was tapped, until steps are pasted.
export function isSyncPending() {
  const at = Number(localStorage.getItem(PENDING_KEY));
  return !!at && Date.now() - at < PENDING_MS;
}

function clearPending() {
  localStorage.removeItem(PENDING_KEY);
}

export function startSync() {
  if (!isIOS()) {
    openPasteSheet(true);
    return;
  }
  localStorage.setItem(PENDING_KEY, String(Date.now()));
  leftTheApp = false;
  refresh();
  window.location.href = 'shortcuts://run-shortcut?name=' + encodeURIComponent(getState().settings.shortcutName);
}

function saveSteps(n) {
  const goal = stepsGoal();
  if (!goal) return;
  clearPending();
  closeSheet();
  setSetting('stepsSyncedAt', Date.now(), { silent: true });
  toast(`Steps updated: ${fmt(n)}`);
  setValue(todayKey(), goal.id, n); // may start the celebration, which then replaces the message above
}

// "Last synced at 18:30" for the steps goal, or an empty text when steps were never synced.
export function syncedText() {
  const at = getState().settings.stepsSyncedAt;
  if (!at) return '';
  const when = new Date(at);
  if (keyOf(when) !== todayKey()) return 'Not synced yet today';
  return `Last synced at ${when.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
}

export function openPasteSheet(notIphone = false) {
  const goal = stepsGoal();
  if (!goal) return;
  const sheet = openSheet(`
    <div class="sheet-head">
      <h2>${esc(goal.emoji)} Today's steps</h2>
      <button class="icon-btn" data-close aria-label="Close">${icons.close}</button>
    </div>
    ${notIphone
      ? '<p class="muted">Syncing from Apple Health works on the iPhone. Here you can type your steps.</p>'
      : `<p class="muted">Your Shortcut copied today's steps. Tap the button, then tap the small <b>Paste</b> bubble the iPhone shows.</p>
         <button class="btn primary big" id="paste-btn">Paste steps</button>
         <p class="or">or type them</p>`}
    <div class="inline">
      <input id="steps-manual" type="text" inputmode="numeric" placeholder="0" aria-label="Steps">
      <button class="btn" id="steps-save">Save</button>
    </div>
    <p class="error" id="paste-error" hidden></p>
  `, { onClose: refresh });

  const error = sheet.querySelector('#paste-error');
  const manual = sheet.querySelector('#steps-manual');

  function fail(message) {
    error.textContent = message;
    error.hidden = false;
    manual.focus();
  }

  const pasteBtn = sheet.querySelector('#paste-btn');
  if (pasteBtn) {
    pasteBtn.addEventListener('click', async () => {
      let text;
      try {
        text = await navigator.clipboard.readText();
      } catch (err) {
        fail('The iPhone did not allow pasting. Tap “Paste steps” again and then “Paste”, or type the number here.');
        return;
      }
      const n = parseSteps(text);
      if (n == null) {
        fail('The copied text is not a step count. Run the Shortcut again, or type the number here.');
        return;
      }
      saveSteps(n);
    });
  }

  function saveManual() {
    const n = parseSteps(manual.value);
    if (n == null) {
      fail('Please type a number, for example 8000.');
      return;
    }
    saveSteps(n);
  }
  sheet.querySelector('#steps-save').addEventListener('click', saveManual);
  manual.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') saveManual();
  });
  if (notIphone) manual.focus();
}

export function initSteps() {
  // Coming back from the Shortcuts app: offer to paste.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (isSyncPending()) leftTheApp = true;
    } else if (leftTheApp && isSyncPending()) {
      leftTheApp = false;
      openPasteSheet();
    }
  });

  // The iPhone sometimes restarts the app while the Shortcut runs.
  if (isSyncPending() && stepsGoal()) openPasteSheet();

  // A link that ends in ?steps=1234 also sets today's steps.
  const fromLink = new URLSearchParams(window.location.search).get('steps');
  if (fromLink != null) {
    const n = parseSteps(fromLink);
    window.history.replaceState(null, '', window.location.pathname);
    if (n != null && stepsGoal()) saveSteps(n);
  }
}
