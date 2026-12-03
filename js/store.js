// All the app's data lives here and is saved on this device (localStorage).
// The shape of the data is described in schema.js.

import { todayKey } from './dates.js';
import { blank, normalize, cleanFood } from './schema.js';
import { caloriesGoalOf, syncAllCalories, addFoodTo, updateFoodIn, removeFoodFrom } from './logic.js';

const STORAGE_KEY = 'goal-tracker-data-v1';
const listeners = new Set();

let state = load();
let lastValueChangeAt = 0;
let undoSnapshot = null; // goals, log and food as they were just before the last delete

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return normalize(JSON.parse(raw));
  } catch (err) {
    console.error('Could not read saved data', err);
  }
  return blank();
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

function newId(prefix = 'g') {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

// 1-7 for a "times per week" goal, 0 for a goal with fixed weekdays.
function cleanPerWeek(value) {
  const n = Math.floor(Number(value));
  return n >= 1 && n <= 7 ? n : 0;
}

function clearOtherStepsGoals(keepId) {
  for (const g of state.goals) if (g.id !== keepId) g.isSteps = false;
}

// The steps goal and the calories goal are each one single goal, and never the same one.
function setSpecial(goal, fields) {
  const number = fields.type === 'number';
  const wasCalories = goal.isCalories;
  goal.isCalories = number && !!fields.isCalories;
  goal.isSteps = number && !!fields.isSteps && !goal.isCalories;
  if (goal.isSteps) clearOtherStepsGoals(goal.id);
  if (goal.isCalories) {
    for (const g of state.goals) if (g.id !== goal.id) g.isCalories = false;
    if (!wasCalories) syncAllCalories(state);
  }
}

export function caloriesGoal() {
  return caloriesGoalOf(state);
}

export function addGoal(fields) {
  const goal = {
    id: newId(),
    name: fields.name,
    emoji: fields.emoji || '',
    category: fields.category || '',
    type: fields.type,
    target: fields.type === 'number' ? fields.target : 1,
    unit: fields.type === 'number' ? fields.unit || '' : '',
    days: fields.days,
    perWeek: cleanPerWeek(fields.perWeek),
    createdAt: todayKey(),
    archivedAt: null,
    isSteps: false,
    isCalories: false,
  };
  state.goals.push(goal);
  setSpecial(goal, fields);
  commit();
  return goal;
}

export function updateGoal(id, fields) {
  const goal = state.goals.find((g) => g.id === id);
  if (!goal) return;
  goal.name = fields.name;
  goal.emoji = fields.emoji || '';
  goal.category = fields.category || '';
  goal.type = fields.type;
  goal.target = fields.type === 'number' ? fields.target : 1;
  goal.unit = fields.type === 'number' ? fields.unit || '' : '';
  goal.days = fields.days;
  goal.perWeek = cleanPerWeek(fields.perWeek);
  setSpecial(goal, fields);
  commit();
}

// keepHistory = true: the goal stops from today but past days still show it.
// keepHistory = false: the goal and everything saved for it are removed.
// Either way the delete can be taken back with undoRemoveGoal().
export function removeGoal(id, keepHistory) {
  const goal = state.goals.find((g) => g.id === id);
  if (!goal) return;
  undoSnapshot = JSON.stringify({ goals: state.goals, log: state.log, food: state.food });

  const today = todayKey();
  const hasPast = Object.keys(state.log).some((day) => day < today && state.log[day][id] != null);
  if (keepHistory && hasPast) {
    goal.archivedAt = today;
    goal.isSteps = false;
    goal.isCalories = false;
    if (state.log[today]) delete state.log[today][id];
  } else {
    state.goals = state.goals.filter((g) => g.id !== id);
    for (const day of Object.keys(state.log)) delete state.log[day][id];
    if (goal.isCalories) state.food = {}; // the food list belongs to the calories goal
  }
  for (const day of Object.keys(state.log)) {
    if (!Object.keys(state.log[day]).length) delete state.log[day];
  }
  commit();
}

// Puts back the goal that was just deleted, with all its history.
export function undoRemoveGoal() {
  if (!undoSnapshot) return false;
  const saved = JSON.parse(undoSnapshot);
  undoSnapshot = null;
  state.goals = saved.goals;
  state.log = saved.log;
  state.food = saved.food || {};
  commit();
  return true;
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

// Food entries: { name, portion, calories, protein, carbs, fat }. Their calories add up
// into the calories goal of that day. "index" puts an entry back where it was (undo).
export function addFood(day, fields, index = -1) {
  const item = cleanFood({ ...fields, id: fields.id || newId('f') });
  addFoodTo(state, day, item, index);
  lastValueChangeAt = Date.now();
  commit();
  return item;
}

export function updateFood(day, id, fields) {
  if (!updateFoodIn(state, day, id, cleanFood({ ...fields, id }))) return;
  lastValueChangeAt = Date.now();
  commit();
}

export function removeFood(day, id) {
  const removed = removeFoodFrom(state, day, id);
  if (removed) commit();
  return removed;
}

// The mood (1-5, or 0 for none) and the note of a day. Pass only what changed.
export function setDayNote(day, change, { silent = false } = {}) {
  const next = { mood: 0, note: '', ...state.days[day], ...change };
  if (!next.mood && !next.note.trim()) delete state.days[day];
  else state.days[day] = next;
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
  undoSnapshot = null;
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
