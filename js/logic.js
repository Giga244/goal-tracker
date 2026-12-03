// The rules of the app, with no screen code: which goals belong to a day,
// when a goal counts as done, scores, streaks and statistics.

import { addDays, weekday, weekStart, isKey, daysBetween, daysLabel } from './dates.js';

// A "times per week" goal has perWeek set to 1-7. Other goals have fixed weekdays.
export function isWeekly(goal) {
  return goal.perWeek > 0;
}

// Is this goal shown on this day? Weekly goals are shown every day.
export function isScheduled(goal, day) {
  if (day < goal.createdAt) return false;
  if (goal.archivedAt && day >= goal.archivedAt) return false;
  return isWeekly(goal) || goal.days.includes(weekday(day));
}

// "Mon, Wed, Fri", "Every day" or "4 times a week".
export function scheduleLabel(goal) {
  if (!isWeekly(goal)) return daysLabel(goal.days);
  return goal.perWeek === 1 ? 'Once a week' : `${goal.perWeek} times a week`;
}

export function valueOf(state, goalId, day) {
  const entry = state.log[day];
  return entry && entry[goalId] != null ? entry[goalId] : 0;
}

function hasEntry(state, goalId, day) {
  const entry = state.log[day];
  return !!entry && entry[goalId] != null;
}

export function isDone(goal, value) {
  return goal.type === 'number' ? value >= goal.target : value >= 1;
}

// 0..1, how far along the goal is.
export function progress(goal, value) {
  if (goal.type !== 'number') return value >= 1 ? 1 : 0;
  return Math.max(0, Math.min(1, value / goal.target));
}

// Goals shown on a day: planned ones, plus anything that already has a value saved.
export function goalsForDay(state, day) {
  return state.goals.filter((g) => isScheduled(g, day) || hasEntry(state, g.id, day));
}

// How many days the goal was done in the week of "day", from Monday up to and including "day".
export function weekCount(state, goal, day) {
  let count = 0;
  for (let d = weekStart(day); d <= day; d = addDays(d, 1)) {
    if (isDone(goal, valueOf(state, goal.id, d))) count += 1;
  }
  return count;
}

// Has a weekly goal reached its number for the week by this day?
export function weekMet(state, goal, day) {
  return isWeekly(goal) && weekCount(state, goal, day) >= goal.perWeek;
}

// Does the goal count as done on this day? A weekly goal also counts as done
// on every day after its number for the week has been reached.
export function doneOn(state, goal, day) {
  return isDone(goal, valueOf(state, goal.id, day)) || weekMet(state, goal, day);
}

// Is the goal part of the score of this day? A weekly goal is only counted on days
// it was done, or once the week's number is reached, so a skipped day costs nothing.
function countsOn(state, goal, day) {
  return isWeekly(goal) ? doneOn(state, goal, day) : true;
}

export function dayScore(state, day) {
  const goals = goalsForDay(state, day).filter((g) => countsOn(state, g, day));
  const done = goals.filter((g) => doneOn(state, g, day)).length;
  return { done, total: goals.length };
}

// For a weekly goal: weeks in a row where the number was reached.
// The week that is still running does not break the streak.
function weekStreaks(state, goal, today, end) {
  let run = 0;
  let best = 0;
  const thisWeek = weekStart(today);
  for (let week = weekStart(goal.createdAt); week <= end; week = addDays(week, 7)) {
    const sunday = addDays(week, 6);
    if (weekCount(state, goal, sunday < end ? sunday : end) >= goal.perWeek) {
      run += 1;
      if (run > best) best = run;
    } else if (week !== thisWeek) {
      run = 0;
    }
  }
  return { current: run, best };
}

// Days in a row a goal was done. Days when the goal is not planned are skipped,
// and today does not break the streak while it is still open.
// For a weekly goal the streak counts weeks, not days.
export function streaks(state, goal, today) {
  let run = 0;
  let best = 0;
  const end = goal.archivedAt && goal.archivedAt <= today ? addDays(goal.archivedAt, -1) : today;
  if (isWeekly(goal)) return weekStreaks(state, goal, today, end);
  for (let day = goal.createdAt; day <= end; day = addDays(day, 1)) {
    const done = isDone(goal, valueOf(state, goal.id, day));
    if (done) {
      run += 1;
      if (run > best) best = run;
    } else if (isScheduled(goal, day) && day !== today) {
      run = 0;
    }
  }
  return { current: run, best };
}

// For each goal: on how many of its days in the range it was done. Best first.
// A weekly goal is measured in times: how often it was done, out of how often it was
// meant to be done in that many days (4 times a week over 7 days = 4 times).
// "count" is the real number of times; "done" never goes above "total".
export function rangeStats(state, from, to) {
  const rows = [];
  for (const goal of state.goals) {
    let count = 0;
    let total = 0;
    for (let day = from; day <= to; day = addDays(day, 1)) {
      const value = valueOf(state, goal.id, day);
      if (!isScheduled(goal, day) && !hasEntry(state, goal.id, day)) continue;
      total += 1;
      if (isDone(goal, value)) count += 1;
    }
    if (!total) continue;
    if (isWeekly(goal)) total = Math.max(1, Math.round((goal.perWeek * total) / 7));
    const done = Math.min(count, total);
    rows.push({ goal, done, total, count, rate: done / total });
  }
  rows.sort((a, b) => b.rate - a.rate || b.done - a.done);
  return rows;
}

// Reads a step count out of copied text such as "8432", "8,432" or "8432.0".
// Returns null when the text is not a plain number.
export function parseSteps(text) {
  if (typeof text !== 'string') return null;
  const match = text.match(/^\s*(\d[\d\s.,  ]*?)\s*(steps)?\s*$/i);
  if (!match) return null;
  let s = match[1].replace(/[\s  ]/g, '').replace(/[.,]+$/, '');
  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  if (lastDot > -1 && lastComma > -1) {
    const decimal = lastDot > lastComma ? '.' : ',';
    const thousands = decimal === '.' ? ',' : '.';
    s = s.split(thousands).join('').replace(decimal, '.');
  } else if (/^\d{1,3}([.,]\d{3})+$/.test(s)) {
    s = s.replace(/[.,]/g, '');
  } else {
    s = s.replace(',', '.');
  }
  const n = Math.round(parseFloat(s));
  return Number.isFinite(n) && n >= 0 && n < 1000000 ? n : null;
}

// A backup is "old" when there is none, or the last one is more than 7 days ago.
export function backupIsOld(lastBackup, today) {
  if (!isKey(lastBackup)) return true;
  return daysBetween(lastBackup, today) > 7;
}

// Goals grouped under their category, in the order the categories first appear.
// Goals without a category come last, in a group with an empty name.
export function groupByCategory(goals) {
  const groups = [];
  const byKey = new Map();
  const rest = [];
  for (const goal of goals) {
    const name = (goal.category || '').trim();
    if (!name) {
      rest.push(goal);
      continue;
    }
    const key = name.toLowerCase();
    if (!byKey.has(key)) {
      byKey.set(key, { name, goals: [] });
      groups.push(byKey.get(key));
    }
    byKey.get(key).goals.push(goal);
  }
  if (rest.length) groups.push({ name: '', goals: rest });
  return groups;
}

// The category names in use, for quick picking in the goal form.
export function categoriesOf(goals) {
  return groupByCategory(goals.filter((g) => !g.archivedAt)).map((g) => g.name).filter(Boolean);
}

// Calendar colour for a day: null = no goals that day, 0 = nothing done ... 4 = everything done.
export function heatLevel(done, total) {
  if (!total) return null;
  if (done >= total) return 4;
  const part = done / total;
  if (part === 0) return 0;
  if (part < 0.34) return 1;
  if (part < 0.67) return 2;
  return 3;
}

// Perfect days are days where every goal of the day was done.
// count = how many ever; streak = how many in a row up to now (an unfinished today does not break it).
export function perfectDays(state, today) {
  const starts = [...state.goals.map((g) => g.createdAt), ...Object.keys(state.log)];
  if (!starts.length) return { count: 0, streak: 0 };
  const first = starts.reduce((a, b) => (a < b ? a : b));
  let count = 0;
  let streak = 0;
  for (let day = first; day <= today; day = addDays(day, 1)) {
    const score = dayScore(state, day);
    if (!score.total) continue;
    if (score.done === score.total) {
      count += 1;
      streak += 1;
    } else if (day !== today) {
      streak = 0;
    }
  }
  return { count, streak };
}

// The values of one goal for the last n days, oldest first.
export function lastDays(state, goalId, today, n) {
  const out = [];
  for (let i = n - 1; i >= 0; i -= 1) {
    const day = addDays(today, -i);
    out.push({ day, value: valueOf(state, goalId, day) });
  }
  return out;
}

// ---------- Food and calories ----------

// The goal that the food list adds up into, if there is one.
export function caloriesGoalOf(state) {
  return state.goals.find((g) => g.isCalories && !g.archivedAt) || null;
}

// Calories, protein, carbs and fat of a list of food entries, added together.
export function foodTotals(list = []) {
  const sum = (key) => Math.round(list.reduce((n, item) => n + (item[key] || 0), 0) * 10) / 10;
  return { calories: Math.round(sum('calories')), protein: sum('protein'), carbs: sum('carbs'), fat: sum('fat') };
}

// Makes the calories goal of a day equal to the calories of that day's food list.
export function syncCalories(state, day) {
  const goal = caloriesGoalOf(state);
  if (!goal) return;
  const total = foodTotals(state.food[day]).calories;
  if (total > 0) {
    if (!state.log[day]) state.log[day] = {};
    state.log[day][goal.id] = total;
  } else if (state.log[day]) {
    delete state.log[day][goal.id];
    if (!Object.keys(state.log[day]).length) delete state.log[day];
  }
}

// When a goal becomes the calories goal, every day that has a food list gets its total.
export function syncAllCalories(state) {
  for (const day of Object.keys(state.food)) syncCalories(state, day);
}

// Adds a food entry to a day. If the calories goal already had a number typed for that day
// (from before food lists existed), that number is kept as an entry of its own, so nothing is lost.
export function addFoodTo(state, day, item, index = -1) {
  let list = state.food[day];
  if (!list) {
    list = [];
    state.food[day] = list;
    const goal = caloriesGoalOf(state);
    const earlier = goal ? Math.round(valueOf(state, goal.id, day)) : 0;
    if (earlier > 0) {
      list.push({ id: `earlier-${day}`, name: 'Typed earlier', portion: '', calories: earlier, protein: 0, carbs: 0, fat: 0 });
    }
  }
  if (index >= 0 && index <= list.length) list.splice(index, 0, item);
  else list.push(item);
  syncCalories(state, day);
}

export function updateFoodIn(state, day, id, item) {
  const list = state.food[day] || [];
  const index = list.findIndex((f) => f.id === id);
  if (index < 0) return false;
  list[index] = { ...item, id };
  syncCalories(state, day);
  return true;
}

// Removes an entry and returns it with its place in the list, so the delete can be undone.
export function removeFoodFrom(state, day, id) {
  const list = state.food[day] || [];
  const index = list.findIndex((f) => f.id === id);
  if (index < 0) return null;
  const [item] = list.splice(index, 1);
  if (!list.length) delete state.food[day];
  syncCalories(state, day);
  return { item, index };
}
