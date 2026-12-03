// Food and calories: the food list under the calories goal, adding food from a photo,
// from a typed description or by hand, and talking to the food server.
//
// The AI needs a secret key, and this app is public, so the key is never here. The app
// sends the photo to a small private server (worker/food-worker.js), which holds the key.
// The server only answers when the app sends the right passcode.

import { getState, addFood, updateFood, removeFood } from './store.js';
import { todayKey } from './dates.js';
import { foodTotals } from './logic.js';
import { openSheet, closeSheet } from './sheet.js';
import { esc, fmt, icons, toast } from './util.js';
import { shrinkPhoto } from './photo.js';
import { go } from './nav.js';

// ---------- The server address and passcode ----------
// Kept apart from the goals on purpose: they stay on this device and are not in the backup file.

const SERVER_KEY = 'goal-tracker-food-server';
const WAIT_MS = 45000;

export function getServer() {
  try {
    const saved = JSON.parse(localStorage.getItem(SERVER_KEY)) || {};
    return { url: typeof saved.url === 'string' ? saved.url : '', passcode: typeof saved.passcode === 'string' ? saved.passcode : '' };
  } catch (err) {
    return { url: '', passcode: '' };
  }
}

// "food.me.workers.dev/" -> "https://food.me.workers.dev"
export function cleanServerUrl(text) {
  let url = String(text || '').trim().replace(/\s/g, '');
  if (!url) return '';
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  return url.replace(/\/+(estimate|check)?\/*$/i, '');
}

export function saveServer({ url, passcode }) {
  localStorage.setItem(SERVER_KEY, JSON.stringify({ url: cleanServerUrl(url), passcode: String(passcode || '').trim() }));
}

export function serverReady() {
  const { url, passcode } = getServer();
  return !!url && !!passcode;
}

async function callServer(path, body) {
  const { url, passcode } = getServer();
  if (!url || !passcode) throw new Error('Food photos are not set up yet. Open Settings, then “Food photos (AI)”.');

  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), WAIT_MS);
  let response;
  try {
    response = await fetch(url + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${passcode}` },
      body: JSON.stringify(body),
      signal: stop.signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw new Error('This is taking too long. Please try again.');
    throw new Error(navigator.onLine === false
      ? 'You are offline. Connect to the internet and try again, or type the calories yourself.'
      : 'Could not reach your food server. Check the server address in Settings.');
  } finally {
    clearTimeout(timer);
  }

  let data = null;
  try {
    data = await response.json();
  } catch (err) {
    // not an answer from the food server
  }
  if (!response.ok || !data || !data.ok) {
    throw new Error((data && data.message) || 'The server address does not look right. Check it in Settings.');
  }
  return data;
}

export function checkServer() {
  return callServer('/check', {});
}

// Give it { image } (a small photo as text) or { text } (a description). Returns the food entry.
export async function estimateFood(input) {
  return (await callServer('/estimate', input)).food;
}

// ---------- The food list under the calories goal ----------

const whichDay = (day) => (day === todayKey() ? 'today' : 'this day');

// "P 82 g · C 130 g · F 41 g", or nothing when no entry has these numbers.
export function macrosText(day) {
  const t = foodTotals(getState().food[day]);
  if (!t.protein && !t.carbs && !t.fat) return '';
  return `Protein ${fmt(Math.round(t.protein))} g · Carbs ${fmt(Math.round(t.carbs))} g · Fat ${fmt(Math.round(t.fat))} g`;
}

export function foodBlock(day) {
  const list = getState().food[day] || [];
  return `
    <div class="food-actions">
      <button class="mini primary" data-food-photo>📷 Add food</button>
      <button class="mini" data-food-type>Type food</button>
    </div>
    <input type="file" accept="image/*" hidden data-food-file aria-hidden="true" tabindex="-1">
    ${list.length ? `
      <div class="food-list">
        ${list.map((item) => `
          <button class="food-item" data-food="${esc(item.id)}">
            <span class="food-name">${esc(item.name)}${item.portion ? `<small>${esc(item.portion)}</small>` : ''}</span>
            <span class="food-kcal">${fmt(item.calories)}</span>
          </button>`).join('')}
      </div>` : `<p class="food-empty">No food added ${day === todayKey() ? 'today' : 'for this day'} yet.</p>`}`;
}

export function wireFood(row, day) {
  const fileInput = row.querySelector('[data-food-file]');
  row.querySelector('[data-food-photo]').addEventListener('click', () => {
    if (!serverReady()) {
      openSetupNeeded(day);
      return;
    }
    fileInput.click(); // the iPhone then offers the camera or the photo library
  });
  fileInput.addEventListener('change', () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (file) estimateFromPhoto(day, file);
  });
  row.querySelector('[data-food-type]').addEventListener('click', () => openTypeSheet(day));
  row.querySelectorAll('[data-food]').forEach((b) =>
    b.addEventListener('click', () => {
      const item = (getState().food[day] || []).find((f) => f.id === b.dataset.food);
      if (item) openFoodForm(day, { item });
    }));
}

// ---------- Sheets ----------

const head = (title) => `
  <div class="sheet-head">
    <h2>${title}</h2>
    <button class="icon-btn" data-close aria-label="Close">${icons.close}</button>
  </div>`;

function openSetupNeeded(day) {
  const sheet = openSheet(`
    ${head('Food photos need a setup')}
    <p>To read a photo, the app uses an AI through a small private server that keeps your secret key safe. You set it up once. It takes about 15 minutes.</p>
    <button class="btn primary big" id="to-settings">Open Settings</button>
    <button class="btn" id="type-instead">Type the calories myself</button>`);
  sheet.querySelector('#to-settings').addEventListener('click', () => {
    closeSheet();
    go('settings');
  });
  sheet.querySelector('#type-instead').addEventListener('click', () => openFoodForm(day, {}));
}

// Only the answer to the newest request is used. Closing the sheet throws the answer away.
let currentJob = 0;

async function runEstimate(day, { title, waitHtml, work, preview = '', retry, name = '' }) {
  const job = ++currentJob;
  openSheet(`
    ${head(title)}
    <div class="food-wait">
      ${waitHtml}
      <div class="spinner" aria-hidden="true"></div>
      <p><b>Asking the AI…</b></p>
      <p class="muted">This takes a few seconds.</p>
    </div>`, { onClose: () => { currentJob += 1; } });

  try {
    const food = await work();
    if (job !== currentJob) return;
    openFoodForm(day, { draft: food, ai: true, preview });
  } catch (err) {
    if (job !== currentJob) return;
    const sheet = openSheet(`
      ${head('That did not work')}
      <p class="error">${esc(err.message)}</p>
      <button class="btn primary big" id="again">Try again</button>
      <button class="btn" id="by-hand">Type the calories myself</button>`);
    sheet.querySelector('#again').addEventListener('click', retry);
    sheet.querySelector('#by-hand').addEventListener('click', () => openFoodForm(day, { draft: { name } }));
  }
}

async function estimateFromPhoto(day, file) {
  let photo;
  try {
    photo = await shrinkPhoto(file);
  } catch (err) {
    toast('Could not read that photo');
    return;
  }
  runEstimate(day, {
    title: 'Looking at your food',
    waitHtml: `<img class="food-photo" src="${photo.preview}" alt="">`,
    preview: photo.preview,
    work: () => estimateFood({ image: photo.base64 }),
    retry: () => estimateFromPhoto(day, file),
  });
}

function estimateFromText(day, text) {
  runEstimate(day, {
    title: 'Working it out',
    waitHtml: `<p class="food-said">“${esc(text)}”</p>`,
    work: () => estimateFood({ text }),
    name: text.slice(0, 80),
    // Back to the typing box with the words still there, so they can be changed or sent again.
    retry: () => openTypeSheet(day, text),
  });
}

export function openTypeSheet(day, text = '') {
  const sheet = openSheet(`
    ${head('Type food')}
    <label class="field">
      <span class="label">What did you eat?</span>
      <input id="t-text" type="text" maxlength="300" autocomplete="off" placeholder="For example: 2 eggs and toast" value="${esc(text)}">
    </label>
    <p class="error" id="t-error" hidden></p>
    <button class="btn primary big" id="t-ai">Estimate with AI</button>
    <p class="or">or</p>
    <button class="btn" id="t-manual">Type the calories myself</button>`);
  const input = sheet.querySelector('#t-text');
  const error = sheet.querySelector('#t-error');
  const fail = (message) => {
    error.textContent = message;
    error.hidden = false;
  };
  const askAi = () => {
    const text = input.value.trim();
    if (!text) {
      fail('Please write what you ate.');
      input.focus();
      return;
    }
    if (!serverReady()) {
      fail('The AI is not set up yet (Settings, then “Food photos (AI)”). You can still type the calories yourself.');
      return;
    }
    estimateFromText(day, text);
  };
  sheet.querySelector('#t-ai').addEventListener('click', askAi);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') askAi();
  });
  sheet.querySelector('#t-manual').addEventListener('click', () => openFoodForm(day, { draft: { name: input.value.trim() } }));
  input.focus();
}

const SCALES = [
  { label: 'Half', times: 0.5, prefix: '½ × ' },
  { label: 'All of it', times: 1, prefix: '' },
  { label: '1½', times: 1.5, prefix: '1½ × ' },
  { label: 'Double', times: 2, prefix: '2 × ' },
];

// Reads a typed amount. Empty or not a number gives null; "0" gives 0.
function readAmount(text) {
  const clean = String(text).trim().replace(/\s/g, '').replace(',', '.');
  if (!clean) return null;
  const n = parseFloat(clean);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

// The form for one food entry.
//   item:    an entry that is already in the list (edit or delete it)
//   draft:   values to start from (an AI estimate, or a name the user typed)
//   ai:      true when the draft is an AI estimate, to be checked before saving
//   preview: the small photo, shown above the form (never saved)
export function openFoodForm(day, { item = null, draft = {}, ai = false, preview = '' } = {}) {
  const start = item || draft;
  const show = (n) => (n || n === 0 ? String(n) : '');
  // Protein, carbs and fat are optional: an untyped 0 is shown as an empty field.
  const optional = (n) => (n || (ai && n === 0) ? String(n) : '');
  const sheet = openSheet(`
    ${head(item ? 'Edit food' : ai ? 'Check and save' : 'Add food')}
    ${preview ? `<img class="food-photo small" src="${preview}" alt="">` : ''}
    ${ai ? '<p class="tip"><b>This is an estimate.</b> Change anything that looks wrong, then save.</p>' : ''}
    <label class="field">
      <span class="label">Food</span>
      <input id="f-name" type="text" maxlength="80" autocomplete="off" placeholder="What you ate" value="${esc(start.name || '')}">
    </label>
    <label class="field">
      <span class="label">Portion (optional)</span>
      <input id="f-portion" type="text" maxlength="60" autocomplete="off" placeholder="For example: 1 plate" value="${esc(start.portion || '')}">
    </label>
    ${ai ? `
      <div class="field">
        <span class="label">How much of it did you eat?</span>
        <div class="seg" id="f-scale">
          ${SCALES.map((s) => `<button type="button" data-times="${s.times}" class="${s.times === 1 ? 'on' : ''}">${s.label}</button>`).join('')}
        </div>
      </div>` : ''}
    <div class="two">
      <label class="field">
        <span class="label">Calories (kcal)</span>
        <input id="f-calories" type="text" inputmode="decimal" placeholder="0" value="${show(start.calories)}">
      </label>
      <label class="field">
        <span class="label">Protein (g)</span>
        <input id="f-protein" type="text" inputmode="decimal" placeholder="optional" value="${optional(start.protein)}">
      </label>
    </div>
    <div class="two">
      <label class="field">
        <span class="label">Carbs (g)</span>
        <input id="f-carbs" type="text" inputmode="decimal" placeholder="optional" value="${optional(start.carbs)}">
      </label>
      <label class="field">
        <span class="label">Fat (g)</span>
        <input id="f-fat" type="text" inputmode="decimal" placeholder="optional" value="${optional(start.fat)}">
      </label>
    </div>
    <p class="error" id="f-error" hidden></p>
    <button class="btn primary big" id="f-save">${item ? 'Save changes' : `Add to ${whichDay(day)}`}</button>
    ${item ? '<button class="btn danger-ghost" id="f-delete">Delete this food</button>' : ''}`);

  const $ = (sel) => sheet.querySelector(sel);

  // "Half", "Double"…: recalculates the numbers from the AI's estimate.
  sheet.querySelectorAll('#f-scale button').forEach((b) =>
    b.addEventListener('click', () => {
      const scale = SCALES.find((s) => s.times === Number(b.dataset.times));
      sheet.querySelectorAll('#f-scale button').forEach((other) => other.classList.toggle('on', other === b));
      $('#f-calories').value = show(Math.round((draft.calories || 0) * scale.times));
      for (const key of ['protein', 'carbs', 'fat']) {
        $(`#f-${key}`).value = show(Math.round((draft[key] || 0) * scale.times * 10) / 10);
      }
      $('#f-portion').value = (scale.prefix + (draft.portion || '')).trim().slice(0, 60);
    }));

  $('#f-save').addEventListener('click', () => {
    const error = $('#f-error');
    const name = $('#f-name').value.trim();
    const calories = readAmount($('#f-calories').value);
    if (!name) {
      error.textContent = 'Please write what you ate.';
      error.hidden = false;
      $('#f-name').focus();
      return;
    }
    if (calories == null) {
      error.textContent = 'Please type the calories as a number.';
      error.hidden = false;
      $('#f-calories').focus();
      return;
    }
    const fields = {
      name,
      portion: $('#f-portion').value.trim(),
      calories,
      protein: readAmount($('#f-protein').value) || 0,
      carbs: readAmount($('#f-carbs').value) || 0,
      fat: readAmount($('#f-fat').value) || 0,
    };
    closeSheet();
    if (item) {
      updateFood(day, item.id, fields);
      toast('Food saved');
    } else {
      addFood(day, fields);
      toast(`Added: ${fmt(Math.round(calories))} kcal`);
    }
  });

  if (item) {
    $('#f-delete').addEventListener('click', () => {
      closeSheet();
      const removed = removeFood(day, item.id);
      if (!removed) return;
      toast('Food deleted', {
        action: 'Undo',
        duration: 7000,
        onAction: () => addFood(day, removed.item, removed.index),
      });
    });
  }

  if (!item && !ai) (start.name ? $('#f-calories') : $('#f-name')).focus();
}
