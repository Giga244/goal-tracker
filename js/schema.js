// The shape of the saved data, and the check that makes old or imported data safe to use.
//
//   goals:    [{ id, name, emoji, category, type: 'check' | 'number', target, unit, days: [0-6],
//                perWeek: 0 or 1-7, createdAt, archivedAt, isSteps, isCalories }]
//             perWeek 0 = the goal is for the fixed weekdays in "days";
//             perWeek 1-7 = "this many times a week", on any days.
//   log:      { '2026-12-03': { goalId: value } }   (check goals store 1, number goals the number)
//   days:     { '2026-12-03': { mood: 1-5 or 0, note: 'text' } }
//   food:     { '2026-12-03': [{ id, name, portion, calories, protein, carbs, fat }] }
//             What was eaten that day. Its calories add up into the calories goal.
//             Only names and numbers are kept, never the photos.
//   settings: { shortcutName, lastBackup, stepsSyncedAt }
//
// Anything missing is filled in, so data saved by an older version of the app still loads.

import { isKey, todayKey } from './dates.js';

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const MAX_FOOD_PER_DAY = 200;

const amount = (value) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 10) / 10 : 0;
};

// One food entry with every field present and sensible, or null if it is not an entry at all.
export function cleanFood(item, fallbackId = '') {
  if (!item || typeof item !== 'object') return null;
  const name = typeof item.name === 'string' ? item.name.trim().slice(0, 80) : '';
  return {
    id: typeof item.id === 'string' && item.id ? item.id : fallbackId,
    name: name || 'Food',
    portion: typeof item.portion === 'string' ? item.portion.trim().slice(0, 60) : '',
    calories: Math.round(amount(item.calories)),
    protein: amount(item.protein),
    carbs: amount(item.carbs),
    fat: amount(item.fat),
  };
}

export function blank() {
  return {
    version: 1,
    goals: [],
    log: {},
    days: {},
    food: {},
    settings: { shortcutName: 'Goal Steps', lastBackup: null, stepsSyncedAt: null },
  };
}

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
      category: typeof g.category === 'string' ? g.category.trim().slice(0, 30) : '',
      type,
      target: type === 'number' && Number(g.target) > 0 ? Number(g.target) : 1,
      unit: typeof g.unit === 'string' ? g.unit.slice(0, 20) : '',
      days: days.length ? days : [...ALL_DAYS],
      perWeek: [1, 2, 3, 4, 5, 6, 7].includes(g.perWeek) ? g.perWeek : 0,
      createdAt: isKey(g.createdAt) ? g.createdAt : todayKey(),
      archivedAt: isKey(g.archivedAt) ? g.archivedAt : null,
      isSteps: type === 'number' && !!g.isSteps && !g.isCalories,
      isCalories: type === 'number' && !!g.isCalories,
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

  if (data.days && typeof data.days === 'object') {
    for (const [day, entry] of Object.entries(data.days)) {
      if (!isKey(day) || !entry || typeof entry !== 'object') continue;
      const mood = [1, 2, 3, 4, 5].includes(entry.mood) ? entry.mood : 0;
      const note = typeof entry.note === 'string' ? entry.note.slice(0, 500) : '';
      if (mood || note.trim()) out.days[day] = { mood, note };
    }
  }

  if (data.food && typeof data.food === 'object') {
    for (const [day, list] of Object.entries(data.food)) {
      if (!isKey(day) || !Array.isArray(list)) continue;
      const clean = list.slice(0, MAX_FOOD_PER_DAY).map((item, i) => cleanFood(item, `f${day}-${i}`)).filter(Boolean);
      if (clean.length) out.food[day] = clean;
    }
  }

  // Only one goal can be the calories goal.
  let seenCalories = false;
  for (const g of out.goals) {
    if (g.isCalories && (seenCalories || g.archivedAt)) g.isCalories = false;
    if (g.isCalories) seenCalories = true;
  }

  if (data.settings && typeof data.settings === 'object') {
    const s = data.settings;
    if (typeof s.shortcutName === 'string' && s.shortcutName.trim()) out.settings.shortcutName = s.shortcutName.trim().slice(0, 60);
    if (isKey(s.lastBackup)) out.settings.lastBackup = s.lastBackup;
    if (Number.isFinite(s.stepsSyncedAt) && s.stepsSyncedAt > 0) out.settings.stepsSyncedAt = s.stepsSyncedAt;
  }
  return out;
}
