// Settings: the list of goals (edit, reorder), steps setup, and backup.

import { getState, moveGoal, setSetting, exportText, importText, readBackup } from '../store.js';
import { todayKey, daysLabel, parseKey } from '../dates.js';
import { esc, fmt, icons, isIOS, toast } from '../util.js';
import { openEditor } from '../editor.js';
import { openSheet, closeSheet } from '../sheet.js';
import { stepsGoal, startSync } from '../steps.js';

function goalSummary(goal) {
  const type = goal.type === 'number' ? `Target ${fmt(goal.target)}${goal.unit ? ' ' + esc(goal.unit) : ''}` : 'Done / not done';
  return `${type} · ${daysLabel(goal.days)}${goal.isSteps ? ' · Health sync' : ''}`;
}

async function saveBackup() {
  const name = `goal-tracker-backup-${todayKey()}.json`;
  const file = new File([exportText()], name, { type: 'application/json' });

  // On the iPhone the share sheet is the reliable way to save a file ("Save to Files").
  if (isIOS() && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      setSetting('lastBackup', todayKey());
      toast('Backup saved');
    } catch (err) {
      if (err.name !== 'AbortError') toast('Could not save the backup');
    }
    return;
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  setSetting('lastBackup', todayKey());
  toast('Backup saved to your downloads');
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

export function render(root) {
  const state = getState();
  const active = state.goals.filter((g) => !g.archivedAt);
  const steps = stepsGoal();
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

    <h2 class="section">Backup</h2>
    <section class="card pad">
      <p class="muted">Your goals are saved only on this device. Save a backup file now and then, and before you change phones.</p>
      <div class="btn-row">
        <button class="btn" id="backup-save">Save backup</button>
        <button class="btn" id="backup-restore">Restore backup</button>
      </div>
      <input type="file" id="backup-file" accept=".json,application/json" hidden>
      <p class="hint">${lastBackup ? `Last backup: ${lastBackup}` : 'No backup saved yet.'}</p>
    </section>

    <p class="about">Goal Tracker by flip.ya · version 1.0</p>`;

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

  root.querySelector('#backup-save').addEventListener('click', saveBackup);
  const fileInput = root.querySelector('#backup-file');
  root.querySelector('#backup-restore').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    if (file) restoreBackup(await file.text());
    fileInput.value = '';
  });
}
