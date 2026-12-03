// Settings: the list of goals (edit, reorder), steps setup, and backup.

import { getState, moveGoal, setSetting, importText, readBackup, caloriesGoal } from '../store.js';
import { getServer, saveServer, serverReady, checkServer } from '../food.js';
import { todayKey, parseKey } from '../dates.js';
import { esc, fmt, icons, toast } from '../util.js';
import { backupIsOld, scheduleLabel } from '../logic.js';
import { saveBackup } from '../backup.js';
import { openEditor } from '../editor.js';
import { openSheet, closeSheet } from '../sheet.js';
import { stepsGoal, startSync } from '../steps.js';

function goalSummary(goal) {
  const type = goal.type === 'number' ? `Target ${fmt(goal.target)}${goal.unit ? ' ' + esc(goal.unit) : ''}` : 'Done / not done';
  return `${goal.category ? esc(goal.category) + ' · ' : ''}${type} · ${scheduleLabel(goal)}${goal.isSteps ? ' · Health sync' : ''}${goal.isCalories ? ' · Food list' : ''}`;
}

function restoreBackup(text) {
  let backup;
  try {
    backup = readBackup(text);
  } catch (err) {
    toast(err.message);
    return;
  }
  const goals = backup.goals.filter((g) => !g.archivedAt).length;
  const days = Object.keys(backup.log).length;
  const sheet = openSheet(`
    <div class="sheet-head"><h2>Restore this backup?</h2>
      <button class="icon-btn" data-close aria-label="Close">${icons.close}</button></div>
    <p>The backup has <b>${goals} ${goals === 1 ? 'goal' : 'goals'}</b> and <b>${days} ${days === 1 ? 'day' : 'days'}</b> of history.</p>
    <p class="muted">It will replace everything that is in the app now.</p>
    <button class="btn primary big" id="do-restore">Replace with the backup</button>
    <button class="btn ghost" data-close>Cancel</button>`);
  sheet.querySelector('#do-restore').addEventListener('click', () => {
    closeSheet();
    importText(text);
    toast('Backup restored');
  });
}

function openStepsGuide() {
  const name = esc(getState().settings.shortcutName);
  openSheet(`
    <div class="sheet-head"><h2>Steps Shortcut setup</h2>
      <button class="icon-btn" data-close aria-label="Close">${icons.close}</button></div>
    <p class="muted">You do this once, on your iPhone. It takes about 3 minutes.</p>
    <ol class="guide">
      <li>Open the <b>Shortcuts</b> app and tap <b>+</b> at the top right.</li>
      <li>Tap <b>Search Actions</b>, type <b>Health</b>, and tap <b>Find Health Samples</b>.</li>
      <li>In the box that appears, tap <b>Add Filter</b>. Set that line to say <b>Type</b> is <b>Steps</b>.</li>
      <li>Tap <b>Add Filter</b> again. Set the new line to say <b>Start Date</b> is <b>today</b>.</li>
      <li>Search again, type <b>Calculate</b>, and tap <b>Calculate Statistics</b>. Tap the word <b>Average</b> and choose <b>Sum</b>.</li>
      <li>Search again, type <b>Copy</b>, and tap <b>Copy to Clipboard</b>.</li>
      <li>Tap the name at the very top, tap <b>Rename</b>, and type exactly: <b class="mono">${name}</b></li>
      <li>Tap <b>Done</b>. Then tap your new Shortcut once to test it. When the iPhone asks to read Health data, tap <b>Allow</b>, switch on <b>Steps</b>, and tap <b>Allow</b> again.</li>
    </ol>
    <p class="muted">If you wear an Apple Watch, add one more filter in step 3: <b>Source</b> is your <b>Apple Watch</b>. Otherwise steps can be counted twice.</p>
    <p class="muted">After that, tap <b>Sync from Health</b> on your steps goal. The first time, the iPhone may ask to open Shortcuts. Tap <b>Open</b>.</p>
    <button class="btn primary big" data-close>Got it</button>`);
}

const FOOD_GUIDE_URL = 'https://github.com/Giga244/goal-tracker/blob/main/docs/FOOD-SETUP.md';

function openFoodGuide() {
  openSheet(`
    <div class="sheet-head"><h2>Food photos setup</h2>
      <button class="icon-btn" data-close aria-label="Close">${icons.close}</button></div>
    <p class="muted">You do this once. It is easiest on a computer and takes about 15 minutes.</p>
    <ol class="guide">
      <li><b>Get an AI key.</b> Make an account at <b>platform.claude.com</b>, buy a little credit (5 dollars lasts a long time), and create an API key. Copy it somewhere safe for a minute.</li>
      <li><b>Make the private server.</b> Make a free account at <b>cloudflare.com</b>, create a Worker, and paste in the server code from this app’s GitHub page.</li>
      <li><b>Give the server its two secrets:</b> the AI key (named <b class="mono">ANTHROPIC_API_KEY</b>) and a passcode you make up (named <b class="mono">APP_PASSCODE</b>, 12 characters or more).</li>
      <li><b>Come back here.</b> Type the server address (it ends in <b>workers.dev</b>) and the same passcode, then tap <b>Save and test</b>.</li>
    </ol>
    <p class="muted">The full guide, with every click, is here:</p>
    <a class="btn" href="${FOOD_GUIDE_URL}" target="_blank" rel="noopener">Open the full guide</a>
    <p class="tip"><b>Cost:</b> roughly 1 to 2 cents for each photo and under 1 cent for typed food, paid from your credit. Typing the calories yourself is free.</p>
    <button class="btn primary big" data-close>Got it</button>`);
}

export function render(root) {
  const state = getState();
  const active = state.goals.filter((g) => !g.archivedAt);
  const steps = stepsGoal();
  const eaten = caloriesGoal();
  const food = getServer();
  const lastBackup = state.settings.lastBackup
    ? parseKey(state.settings.lastBackup).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
    : null;

  root.innerHTML = `
    <header class="top plain">
      <div class="top-title"><h1>Settings</h1><p>Goals, steps and backup</p></div>
    </header>

    <h2 class="section">My goals</h2>
    <section class="card manage">
      ${active.length ? active.map((g, i) => `
        <div class="mg-row">
          <button class="mg-main" data-edit="${g.id}">
            ${g.emoji ? `<span class="emoji">${esc(g.emoji)}</span>` : '<span class="emoji none"></span>'}
            <span class="g-main">
              <span class="g-name">${esc(g.name)}</span>
              <span class="g-sub">${goalSummary(g)}</span>
            </span>
          </button>
          <button class="icon-btn small" data-move="-1" data-id="${g.id}" aria-label="Move up" ${i === 0 ? 'disabled' : ''}>${icons.up}</button>
          <button class="icon-btn small" data-move="1" data-id="${g.id}" aria-label="Move down" ${i === active.length - 1 ? 'disabled' : ''}>${icons.down}</button>
        </div>`).join('') : '<p class="muted pad">You have no goals yet.</p>'}
    </section>
    <button class="btn ghost" id="add-goal">+ Add goal</button>
    ${active.length ? '<p class="hint">Tap a goal to change or delete it. Use the arrows to change the order.</p>' : ''}

    <h2 class="section">Steps from Apple Health</h2>
    <section class="card pad">
      ${steps
        ? `<p>Your steps goal: <b>${esc(steps.emoji)} ${esc(steps.name)}</b></p>`
        : '<p class="muted">No steps goal yet. Add a goal of type “Number with a target” and switch on “This is my steps goal”.</p>'}
      <label class="field">
        <span class="label">Name of your Shortcut</span>
        <input id="shortcut-name" type="text" maxlength="60" autocomplete="off" value="${esc(state.settings.shortcutName)}">
      </label>
      <div class="btn-row">
        <button class="btn" id="steps-guide">Setup guide</button>
        ${steps ? '<button class="btn" id="steps-test">Sync now</button>' : ''}
      </div>
    </section>

    <h2 class="section">Food photos (AI)</h2>
    <section class="card pad">
      ${eaten
        ? `<p>Your calories goal: <b>${esc(eaten.emoji)} ${esc(eaten.name)}</b></p>`
        : '<p class="muted">No calories goal yet. Add a goal of type “Number with a target” and switch on “This is my calories goal”.</p>'}
      <label class="field">
        <span class="label">Server address</span>
        <input id="food-url" type="text" inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="off" placeholder="https://….workers.dev" value="${esc(food.url)}">
      </label>
      <label class="field">
        <span class="label">Passcode</span>
        <input id="food-pass" type="password" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="off" value="${esc(food.passcode)}">
      </label>
      <div class="btn-row">
        <button class="btn" id="food-guide">Setup guide</button>
        <button class="btn" id="food-test">Save and test</button>
      </div>
      <p class="backup-date ${serverReady() ? 'fresh' : 'old'}" id="food-status">${serverReady() ? 'Saved on this device.' : 'Not set up yet. Typing food by hand works without it.'}</p>
      <p class="hint">The passcode stays on this device. It is not put in your backup file.</p>
    </section>

    <h2 class="section">Backup</h2>
    <section class="card pad">
      <p class="muted">Your goals are saved only on this device. Save a backup file now and then, and before you change phones.</p>
      <p class="warning"><b>Deleting the app icon from your Home Screen deletes all your goals.</b> Save a backup first.</p>
      <p class="tip"><b>Tip:</b> save your backups to iCloud Drive, so they are safe even if you lose your phone. After “Save backup”, choose <b>Save to Files</b>, then <b>iCloud Drive</b>.</p>
      <div class="btn-row">
        <button class="btn" id="backup-save">Save backup</button>
        <button class="btn" id="backup-restore">Restore backup</button>
      </div>
      <input type="file" id="backup-file" accept=".json,application/json" hidden>
      <p class="backup-date ${backupIsOld(state.settings.lastBackup, todayKey()) ? 'old' : 'fresh'}">${lastBackup ? `Last backup: ${lastBackup}` : 'No backup saved yet.'}</p>
    </section>

    <p class="about">Goal Tracker by flip.ya · version 1.3</p>`;

  root.querySelectorAll('[data-edit]').forEach((b) =>
    b.addEventListener('click', () => openEditor(getState().goals.find((g) => g.id === b.dataset.edit))));
  root.querySelectorAll('[data-move]').forEach((b) =>
    b.addEventListener('click', () => moveGoal(b.dataset.id, Number(b.dataset.move))));
  root.querySelector('#add-goal').addEventListener('click', () => openEditor());

  const nameInput = root.querySelector('#shortcut-name');
  nameInput.addEventListener('change', () => {
    const value = nameInput.value.trim() || 'Goal Steps';
    setSetting('shortcutName', value, { silent: true });
  });
  root.querySelector('#steps-guide').addEventListener('click', openStepsGuide);
  const test = root.querySelector('#steps-test');
  if (test) test.addEventListener('click', startSync);

  // Food server: save what was typed, then ask the server whether the passcode is right.
  const foodStatus = root.querySelector('#food-status');
  const foodTest = root.querySelector('#food-test');
  root.querySelector('#food-guide').addEventListener('click', openFoodGuide);
  foodTest.addEventListener('click', async () => {
    saveServer({ url: root.querySelector('#food-url').value, passcode: root.querySelector('#food-pass').value });
    root.querySelector('#food-url').value = getServer().url;
    const say = (text, good) => {
      foodStatus.textContent = text;
      foodStatus.className = `backup-date ${good ? 'fresh' : 'old'}`;
    };
    if (!serverReady()) {
      say('Type the server address and the passcode first.', false);
      return;
    }
    foodTest.disabled = true;
    say('Testing…', true);
    try {
      await checkServer();
      say('Connected. Food photos are ready.', true);
      toast('Food photos are ready');
    } catch (err) {
      say(err.message, false);
    }
    foodTest.disabled = false;
  });

  root.querySelector('#backup-save').addEventListener('click', saveBackup);
  const fileInput = root.querySelector('#backup-file');
  root.querySelector('#backup-restore').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    if (file) restoreBackup(await file.text());
    fileInput.value = '';
  });
}
