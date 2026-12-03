// All the app's data lives here and is saved on this device (localStorage).
// Shape:
//   goals:    [{ id, name, emoji, type: 'check' | 'number', target, unit, days: [0-6],
//                createdAt, archivedAt, isSteps }]
//   log:      { '2026-12-03': { goalId: value } }   (check goals store 1, number goals the number)
//   settings: { shortcutName, lastBackup }

import { isKey, todayKey } from './dates.js';

const STORAGE_KEY = 'goal-tracker-data-v1';
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const listeners = new Set();

let state = load();
let lastValueChangeAt = 0;

function blank() {
  return { version: 1, goals: [], log: {}, settings: { shortcutName: 'Goal Steps', lastBackup: null } };
}

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return normalize(JSON.parse(raw));
  } catch (err) {
    console.error('Could not read saved data', err);
  }
  return blank();
}

// Checks data that comes from storage or from a backup file and fills in anything missing.
export function normalize(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.goals)) {
    throw new Error('This file is not a Goal Tracker backup.');
  }
  const out = blank();
  const seen = new Set();
  for (const g of data.goals) {
    if (!g || typeof g.id !== 'string' || typeof g.name !== 'string' || seen.has(g.id)) continue;
    seen.add(g.id);
    const type = g.type === 'number' ? 'number' : 'check';
    const days = Array.isArray(g.days) ? ALL_DAYS.filter((d) => g.days.includes(d)) : [];
    out.goals.push({
      id: g.id,
      name: g.name.slice(0, 80),
      emoji: typeof g.emoji === 'string' ? g.emoji.slice(0, 16) : '',
      type,
      target: type === 'number' && Number(g.target) > 0 ? Number(g.target) : 1,
      unit: typeof g.unit === 'string' ? g.unit.slice(0, 20) : '',
      days: days.length ? days : [...ALL_DAYS],
      createdAt: isKey(g.createdAt) ? g.createdAt : todayKey(),
      archivedAt: isKey(g.archivedAt) ? g.archivedAt : null,
      isSteps: type === 'number' && !!g.isSteps,
    });
  }
  if (data.log && typeof data.log === 'object') {
    for (const [day, entry] of Object.entries(data.log)) {
      if (!isKey(day) || !entry || typeof entry !== 'object') continue;
      const clean = {};
      for (const [id, value] of Object.entries(entry)) {
        const n = Number(value);
        if (seen.has(id) && Number.isFinite(n) && n > 0) clean[id] = n;
      }
      if (Object.keys(clean).length) out.log[day] = clean;
    }
  }
  if (data.settings && typeof data.settings === 'object') {
    const name = data.settings.shortcutName;
    if (typeof name === 'string' && name.trim()) out.settings.shortcutName = name.trim().slice(0, 60);
    if (typeof data.settings.lastBackup === 'string') out.settings.lastBackup = data.settings.lastBackup;
  }
  return out;
}

function commit(silent) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  if (!silent) listeners.forEach((fn) => fn());
}

export function getState() {
  return state;
}

export function subscribe(fn) {
  listeners.add(fn);
}

// Redraw the screen without changing any data.
export function refresh() {
  listeners.forEach((fn) => fn());
}

export function lastValueChange() {
  return lastValueChangeAt;
}

function newId() {
  return 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function clearOtherStepsGoals(keepId) {
  for (const g of state.goals) if (g.id !== keepId) g.isSteps = false;
}

export function addGoal(fields) {
  const goal = {
    id: newId(),
    name: fields.name,
    emoji: fields.emoji || '',
    type: fields.type,
    target: fields.type === 'number' ? fields.target : 1,
    unit: fields.type === 'number' ? fields.unit || '' : '',
    days: fields.days,
    createdAt: todayKey(),
    archivedAt: null,
    isSteps: fields.type === 'number' && !!fields.isSteps,
  };
  state.goals.push(goal);
  if (goal.isSteps) clearOtherStepsGoals(goal.id);
  commit();
  return goal;
}

export function updateGoal(id, fields) {
  const goal = state.goals.find((g) => g.id === id);
  if (!goal) return;
  goal.name = fields.name;
  goal.emoji = fields.emoji || '';
  goal.type = fields.type;
  goal.target = fields.type === 'number' ? fields.target : 1;
  goal.unit = fields.type === 'number' ? fields.unit || '' : '';
  goal.days = fields.days;
  goal.isSteps = fields.type === 'number' && !!fields.isSteps;
  if (goal.isSteps) clearOtherStepsGoals(goal.id);
  commit();
}

// keepHistory = true: the goal stops from today but past days still show it.
// keepHistory = false: the goal and everything saved for it are removed.
export function removeGoal(id, keepHistory) {
  const goal = state.goals.find((g) => g.id === id);
  if (!goal) return;
  const today = todayKey();
  const hasPast = Object.keys(state.log).some((day) => day < today && state.log[day][id] != null);
  if (keepHistory && hasPast) {
    goal.archivedAt = today;
    goal.isSteps = false;
    if (state.log[today]) delete state.log[today][id];
  } else {
    state.goals = state.goals.filter((g) => g.id !== id);
    for (const day of Object.keys(state.log)) delete state.log[day][id];
  }
  for (const day of Object.keys(state.log)) {
    if (!Object.keys(state.log[day]).length) delete state.log[day];
  }
  commit();
}

// Move a goal up (-1) or down (+1) among the goals that are still active.
export function moveGoal(id, direction) {
  const active = state.goals.filter((g) => !g.archivedAt);
  const from = active.findIndex((g) => g.id === id);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= active.length) return;
  const a = state.goals.indexOf(active[from]);
  const b = state.goals.indexOf(active[to]);
  [state.goals[a], state.goals[b]] = [state.goals[b], state.goals[a]];
  commit();
}

export function setValue(day, goalId, value, { silent = false } = {}) {
  const n = Number(value);
  if (Number.isFinite(n) && n > 0) {
    if (!state.log[day]) state.log[day] = {};
    state.log[day][goalId] = n;
  } else if (state.log[day]) {
    delete state.log[day][goalId];
    if (!Object.keys(state.log[day]).length) delete state.log[day];
  }
  lastValueChangeAt = Date.now();
  commit(silent);
}

export function setSetting(name, value, { silent = false } = {}) {
  state.settings[name] = value;
  commit(silent);
}

export function exportText() {
  return JSON.stringify({ app: 'goal-tracker', exportedAt: new Date().toISOString(), ...state }, null, 1);
}

// Replaces everything with the content of a backup. Throws if the text is not a backup.
export function importText(text) {
  const next = normalize(JSON.parse(text));
  state = next;
  commit();
}

// Reads a backup without saving it, so the app can show what is inside first.
export function readBackup(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (err) {
    throw new Error('This file is not a Goal Tracker backup.');
  }
  return normalize(data);
}
