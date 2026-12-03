// The form for adding a new goal or changing an existing one.

import { getState, addGoal, updateGoal, removeGoal, undoRemoveGoal } from './store.js';
import { WEEK } from './dates.js';
import { categoriesOf } from './logic.js';
import { openSheet, closeSheet } from './sheet.js';
import { esc, icons, parseNum, toast } from './util.js';

const EMOJI = [
  '✅', '⭐', '🔥', '💪', '🏃', '🚶', '🧘', '🏋️', '🚴', '🏊',
  '😴', '💧', '🥗', '🍎', '🚭', '🧠', '📚', '✍️', '💻', '🎯',
  '🎵', '🎨', '🌱', '☀️', '🌙', '🧹', '💰', '📵', '🙏', '❤️',
  '👟', '🦷', '💊', '☕', '🍬', '📝', '⏰', '🗣️', '👨‍👩‍👧', '🐕',
];

// goal = null opens an empty form for a new goal.
export function openEditor(goal = null) {
  const isNew = !goal;
  const draft = {
    type: goal ? goal.type : 'check',
    emoji: goal ? goal.emoji : '',
    days: goal ? [...goal.days] : [0, 1, 2, 3, 4, 5, 6],
    mode: goal && goal.perWeek ? 'week' : 'days', // fixed weekdays, or "times per week"
    perWeek: goal && goal.perWeek ? goal.perWeek : 3,
  };
  const categories = categoriesOf(getState().goals);

  const sheet = openSheet(`
    <div class="sheet-head">
      <h2>${isNew ? 'New goal' : 'Edit goal'}</h2>
      <button class="icon-btn" data-close aria-label="Close">${icons.close}</button>
    </div>

    <label class="field">
      <span class="label">Goal</span>
      <input id="g-name" type="text" maxlength="80" placeholder="Write your goal" autocomplete="off" value="${esc(goal ? goal.name : '')}">
    </label>

    <div class="field">
      <span class="label">Category (optional)</span>
      <input id="g-category" type="text" maxlength="30" placeholder="Write your own" autocomplete="off" value="${esc(goal ? goal.category : '')}">
      ${categories.length ? `
        <div class="chips">
          ${categories.map((c) => `<button type="button" data-category="${esc(c)}">${esc(c)}</button>`).join('')}
        </div>` : ''}
    </div>

    <div class="field">
      <span class="label">Type</span>
      <div class="seg" id="g-type">
        <button type="button" data-type="check">Done / not done</button>
        <button type="button" data-type="number">Number with a target</button>
      </div>
    </div>

    <div id="number-fields" hidden>
      <div class="two">
        <label class="field">
          <span class="label">Target</span>
          <input id="g-target" type="text" inputmode="decimal" placeholder="0" value="${goal && goal.type === 'number' ? goal.target : ''}">
        </label>
        <label class="field">
          <span class="label">Unit (optional)</span>
          <input id="g-unit" type="text" maxlength="20" autocomplete="off" value="${esc(goal ? goal.unit : '')}">
        </label>
      </div>
      <label class="toggle">
        <input id="g-steps" type="checkbox" ${goal && goal.isSteps ? 'checked' : ''}>
        <span>This is my steps goal<small>Shows a “Sync from Health” button for it</small></span>
      </label>
      <label class="toggle">
        <input id="g-calories" type="checkbox" ${goal && goal.isCalories ? 'checked' : ''}>
        <span>This is my calories goal<small>Adds “📷 Add food” and a food list that adds up into it</small></span>
      </label>
    </div>

    <div class="field">
      <span class="label">Emoji (optional)</span>
      <div class="emoji-pick">
        <input id="g-emoji" type="text" maxlength="16" placeholder="—" value="${esc(draft.emoji)}" aria-label="Emoji">
        <div class="emoji-grid">
          ${EMOJI.map((e) => `<button type="button" data-emoji="${e}">${e}</button>`).join('')}
        </div>
      </div>
    </div>

    <div class="field">
      <span class="label">How often</span>
      <div class="seg" id="g-mode">
        <button type="button" data-mode="days">Fixed days</button>
        <button type="button" data-mode="week">Times per week</button>
      </div>
      <div class="sub-field" id="days-fields">
        <div class="days" id="g-days">
          ${WEEK.map((d) => `<button type="button" data-day="${d.n}">${d.short}</button>`).join('')}
        </div>
        <button type="button" class="link" id="g-everyday">Every day</button>
      </div>
      <div class="sub-field" id="week-fields" hidden>
        <div class="days" id="g-times">
          ${[1, 2, 3, 4, 5, 6, 7].map((n) => `<button type="button" data-times="${n}" aria-label="${n} times per week">${n}</button>`).join('')}
        </div>
        <p class="hint" id="g-times-hint"></p>
      </div>
    </div>

    <p class="error" id="g-error" hidden></p>
    <button class="btn primary big" id="g-save">${isNew ? 'Add goal' : 'Save changes'}</button>
    ${isNew ? '' : `
      <button class="btn danger-ghost" id="g-delete">Delete goal</button>
      <div class="confirm" id="g-confirm" hidden>
        <p>Delete “${esc(goal.name)}”?</p>
        <button class="btn" id="g-archive">Stop tracking, keep past days</button>
        <button class="btn danger" id="g-wipe">Delete with all its history</button>
        <button class="btn ghost" id="g-cancel">Cancel</button>
      </div>`}
  `);

  const $ = (sel) => sheet.querySelector(sel);
  const nameInput = $('#g-name');
  const emojiInput = $('#g-emoji');

  function paint() {
    sheet.querySelectorAll('#g-type button').forEach((b) => b.classList.toggle('on', b.dataset.type === draft.type));
    $('#number-fields').hidden = draft.type !== 'number';
    sheet.querySelectorAll('#g-mode button').forEach((b) => b.classList.toggle('on', b.dataset.mode === draft.mode));
    $('#days-fields').hidden = draft.mode !== 'days';
    $('#week-fields').hidden = draft.mode !== 'week';
    sheet.querySelectorAll('#g-times button').forEach((b) => b.classList.toggle('on', Number(b.dataset.times) === draft.perWeek));
    $('#g-times-hint').textContent = draft.perWeek === 7
      ? 'Every day of the week, Monday to Sunday.'
      : `On any ${draft.perWeek === 1 ? 'day' : draft.perWeek + ' days'} you like, Monday to Sunday. Missing a day does not break your streak.`;
    sheet.querySelectorAll('#g-days button').forEach((b) => b.classList.toggle('on', draft.days.includes(Number(b.dataset.day))));
    sheet.querySelectorAll('.emoji-grid button').forEach((b) => b.classList.toggle('on', b.dataset.emoji === draft.emoji));
    $('#g-everyday').hidden = draft.days.length === 7;
  }

  sheet.querySelectorAll('#g-type button').forEach((b) =>
    b.addEventListener('click', () => {
      draft.type = b.dataset.type;
      paint();
      if (draft.type === 'number' && !$('#g-target').value) $('#g-target').focus();
    }));

  sheet.querySelectorAll('#g-mode button').forEach((b) =>
    b.addEventListener('click', () => {
      draft.mode = b.dataset.mode;
      paint();
    }));

  sheet.querySelectorAll('#g-times button').forEach((b) =>
    b.addEventListener('click', () => {
      draft.perWeek = Number(b.dataset.times);
      paint();
    }));

  sheet.querySelectorAll('#g-days button').forEach((b) =>
    b.addEventListener('click', () => {
      const n = Number(b.dataset.day);
      draft.days = draft.days.includes(n) ? draft.days.filter((d) => d !== n) : [...draft.days, n];
      paint();
    }));

  $('#g-everyday').addEventListener('click', () => {
    draft.days = [0, 1, 2, 3, 4, 5, 6];
    paint();
  });

  sheet.querySelectorAll('.emoji-grid button').forEach((b) =>
    b.addEventListener('click', () => {
      draft.emoji = draft.emoji === b.dataset.emoji ? '' : b.dataset.emoji;
      emojiInput.value = draft.emoji;
      paint();
    }));

  sheet.querySelectorAll('.chips button').forEach((b) =>
    b.addEventListener('click', () => {
      $('#g-category').value = b.dataset.category;
    }));

  // A goal is the steps goal or the calories goal, not both.
  $('#g-steps').addEventListener('change', () => {
    if ($('#g-steps').checked) $('#g-calories').checked = false;
  });
  $('#g-calories').addEventListener('change', () => {
    if (!$('#g-calories').checked) return;
    $('#g-steps').checked = false;
    if (!$('#g-unit').value.trim()) $('#g-unit').value = 'kcal';
  });

  emojiInput.addEventListener('input', () => {
    draft.emoji = emojiInput.value.trim();
    paint();
  });

  function showError(message) {
    const el = $('#g-error');
    el.textContent = message;
    el.hidden = false;
  }

  $('#g-save').addEventListener('click', () => {
    const name = nameInput.value.trim();
    const target = parseNum($('#g-target').value);
    if (!name) {
      showError('Please write your goal.');
      nameInput.focus();
      return;
    }
    if (draft.type === 'number' && !target) {
      showError('Please type a target number, bigger than 0.');
      $('#g-target').focus();
      return;
    }
    if (draft.mode === 'days' && !draft.days.length) {
      showError('Please choose at least one day.');
      return;
    }
    if (!draft.days.length) draft.days = [0, 1, 2, 3, 4, 5, 6];
    const fields = {
      name,
      emoji: draft.emoji,
      category: $('#g-category').value.trim(),
      type: draft.type,
      target,
      unit: $('#g-unit').value.trim(),
      days: [...draft.days].sort(),
      perWeek: draft.mode === 'week' ? draft.perWeek : 0,
      isSteps: $('#g-steps').checked,
      isCalories: $('#g-calories').checked,
    };
    closeSheet();
    if (isNew) {
      addGoal(fields);
      toast('Goal added');
    } else {
      updateGoal(goal.id, fields);
      toast('Goal saved');
    }
  });

  nameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') $('#g-save').click();
  });

  if (!isNew) {
    $('#g-delete').addEventListener('click', () => {
      $('#g-delete').hidden = true;
      $('#g-confirm').hidden = false;
      $('#g-confirm').scrollIntoView({ block: 'end', behavior: 'smooth' });
    });
    $('#g-cancel').addEventListener('click', () => {
      $('#g-delete').hidden = false;
      $('#g-confirm').hidden = true;
    });
    // After a delete, an "Undo" button stays on screen for a few seconds.
    const offerUndo = (message) => toast(message, {
      action: 'Undo',
      duration: 7000,
      onAction: () => {
        if (undoRemoveGoal()) toast('Goal is back');
      },
    });
    $('#g-archive').addEventListener('click', () => {
      closeSheet();
      removeGoal(goal.id, true);
      offerUndo('Goal removed, past days kept');
    });
    $('#g-wipe').addEventListener('click', () => {
      closeSheet();
      removeGoal(goal.id, false);
      offerUndo('Goal deleted');
    });
  }

  paint();
  if (isNew) nameInput.focus();
}
