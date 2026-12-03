// Checks for the rules of the app. Run with:  node --test "tests/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isScheduled, goalsForDay, dayScore, isDone, progress, streaks, rangeStats, parseSteps } from '../js/logic.js';
import { addDays, weekday, daysLabel } from '../js/dates.js';

const ALL = [0, 1, 2, 3, 4, 5, 6];
const goal = (over = {}) => ({
  id: 'a', name: 'A', emoji: '', type: 'check', target: 1, unit: '', days: ALL,
  createdAt: '2026-11-01', archivedAt: null, isSteps: false, ...over,
});

test('dates: adding days crosses months and years', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(weekday('2026-12-03'), 4); // a Thursday
});

test('days label', () => {
  assert.equal(daysLabel(ALL), 'Every day');
  assert.equal(daysLabel([1, 3, 0]), 'Mon, Wed, Sun');
});

test('a goal is only planned on its weekdays, from the day it was created', () => {
  const g = goal({ days: [1, 2, 3, 4, 5], createdAt: '2026-12-01' });
  assert.equal(isScheduled(g, '2026-12-03'), true);  // Thursday
  assert.equal(isScheduled(g, '2026-12-05'), false); // Saturday
  assert.equal(isScheduled(g, '2026-11-30'), false); // before it existed
});

test('a removed goal stays on past days only', () => {
  const g = goal({ archivedAt: '2026-12-03' });
  assert.equal(isScheduled(g, '2026-12-02'), true);
  assert.equal(isScheduled(g, '2026-12-03'), false);
});

test('number goals are done when the target is reached', () => {
  const g = goal({ type: 'number', target: 10000 });
  assert.equal(isDone(g, 9999), false);
  assert.equal(isDone(g, 10000), true);
  assert.equal(progress(g, 2500), 0.25);
  assert.equal(progress(g, 20000), 1);
});

test('daily score counts done goals out of the goals of that day', () => {
  const state = {
    goals: [goal(), goal({ id: 'b', type: 'number', target: 8 }), goal({ id: 'c', days: [6] })],
    log: { '2026-12-03': { a: 1, b: 5 } },
  };
  assert.deepEqual(dayScore(state, '2026-12-03'), { done: 1, total: 2 });
  assert.equal(goalsForDay(state, '2026-12-05').length, 3); // Saturday adds goal c
});

test('a value saved on a day that is not planned still shows that goal', () => {
  const state = { goals: [goal({ days: [1] })], log: { '2026-12-03': { a: 1 } } };
  assert.deepEqual(dayScore(state, '2026-12-03'), { done: 1, total: 1 });
});

test('streak: counts days in a row and remembers the best', () => {
  const log = {};
  for (const d of ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04']) log[d] = { a: 1 }; // 4 in a row
  for (const d of ['2026-12-01', '2026-12-02']) log[d] = { a: 1 };                               // then 2
  const state = { goals: [goal()], log };
  assert.deepEqual(streaks(state, state.goals[0], '2026-12-03'), { current: 2, best: 4 });
});

test('streak: today not done yet does not break it, a missed yesterday does', () => {
  const state = { goals: [goal()], log: { '2026-12-01': { a: 1 }, '2026-12-02': { a: 1 } } };
  assert.equal(streaks(state, state.goals[0], '2026-12-03').current, 2);
  assert.equal(streaks(state, state.goals[0], '2026-12-04').current, 0);
  state.log['2026-12-03'] = { a: 1 };
  assert.equal(streaks(state, state.goals[0], '2026-12-03').current, 3);
});

test('streak: days when the goal is not planned are skipped', () => {
  const g = goal({ days: [1, 2, 3, 4, 5] }); // weekdays only
  const state = { goals: [g], log: { '2026-11-27': { a: 1 }, '2026-11-30': { a: 1 }, '2026-12-01': { a: 1 } } };
  // Friday 27, (weekend skipped), Monday 30, Tuesday 1
  assert.equal(streaks(state, g, '2026-12-02').current, 3);
});

test('streak: a number goal below its target breaks the streak', () => {
  const g = goal({ type: 'number', target: 8 });
  const state = { goals: [g], log: { '2026-12-01': { a: 8 }, '2026-12-02': { a: 5 } } };
  assert.deepEqual(streaks(state, g, '2026-12-03'), { current: 0, best: 1 });
});

test('range stats sort the best goal first', () => {
  const state = {
    goals: [goal({ createdAt: '2026-11-27' }), goal({ id: 'b', createdAt: '2026-11-27' })],
    log: { '2026-12-01': { a: 1, b: 1 }, '2026-12-02': { b: 1 }, '2026-12-03': { b: 1 } },
  };
  const rows = rangeStats(state, '2026-11-27', '2026-12-03');
  assert.equal(rows[0].goal.id, 'b');
  assert.deepEqual([rows[0].done, rows[0].total], [3, 7]);
  assert.deepEqual([rows[1].done, rows[1].total], [1, 7]);
});

test('reading copied steps', () => {
  assert.equal(parseSteps('8432'), 8432);
  assert.equal(parseSteps(' 8432\n'), 8432);
  assert.equal(parseSteps('8,432'), 8432);
  assert.equal(parseSteps('8.432'), 8432);
  assert.equal(parseSteps('8 432'), 8432);
  assert.equal(parseSteps('12,345.6'), 12346);
  assert.equal(parseSteps('12.345,6'), 12346);
  assert.equal(parseSteps('8432.0'), 8432);
  assert.equal(parseSteps('8432 steps'), 8432);
  assert.equal(parseSteps('0'), 0);
  assert.equal(parseSteps('hello'), null);
  assert.equal(parseSteps('https://example.com/123'), null);
  assert.equal(parseSteps(''), null);
  assert.equal(parseSteps('99999999'), null);
});

// ---------- version 1.1: backup reminder, categories, heatmap, perfect days, steps chart ----------

import { backupIsOld, groupByCategory, categoriesOf, heatLevel, perfectDays, lastDays } from '../js/logic.js';
import { daysBetween } from '../js/dates.js';
import { blank, normalize } from '../js/schema.js';
import { LINES, randomLine } from '../js/motivation.js';

test('days between two dates', () => {
  assert.equal(daysBetween('2026-11-27', '2026-12-04'), 7);
  assert.equal(daysBetween('2026-12-04', '2026-12-04'), 0);
  assert.equal(daysBetween('2026-03-28', '2026-03-30'), 2); // across a clock change
});

test('backup reminder: shown when there is no backup or it is older than 7 days', () => {
  assert.equal(backupIsOld(null, '2026-12-04'), true);
  assert.equal(backupIsOld('2026-12-04', '2026-12-04'), false);
  assert.equal(backupIsOld('2026-11-27', '2026-12-04'), false); // exactly 7 days
  assert.equal(backupIsOld('2026-11-26', '2026-12-04'), true);  // 8 days
  assert.equal(backupIsOld('rubbish', '2026-12-04'), true);
});

test('categories: goals are grouped in the order categories first appear, the rest last', () => {
  const goals = [
    goal({ id: '1', category: 'Health' }),
    goal({ id: '2' }),
    goal({ id: '3', category: 'Trading' }),
    goal({ id: '4', category: 'health ' }), // same category, typed a little differently
  ];
  const groups = groupByCategory(goals);
  assert.deepEqual(groups.map((g) => g.name), ['Health', 'Trading', '']);
  assert.deepEqual(groups.map((g) => g.goals.map((x) => x.id)), [['1', '4'], ['3'], ['2']]);
  assert.deepEqual(categoriesOf(goals), ['Health', 'Trading']);
});

test('categories: with no categories there is one group without a name', () => {
  const groups = groupByCategory([goal({ id: '1' }), goal({ id: '2' })]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].name, '');
});

test('calendar colour goes from 0 (nothing) to 4 (everything)', () => {
  assert.equal(heatLevel(0, 0), null);
  assert.equal(heatLevel(0, 4), 0);
  assert.equal(heatLevel(1, 4), 1);
  assert.equal(heatLevel(2, 4), 2);
  assert.equal(heatLevel(3, 4), 3);
  assert.equal(heatLevel(4, 4), 4);
  assert.equal(heatLevel(1, 1), 4);
});

test('perfect days: count and current run', () => {
  const state = {
    goals: [goal({ createdAt: '2026-11-28' }), goal({ id: 'b', createdAt: '2026-11-28' })],
    log: {
      '2026-11-28': { a: 1, b: 1 }, // perfect
      '2026-11-29': { a: 1 },       // not perfect
      '2026-11-30': { a: 1, b: 1 }, // perfect
      '2026-12-01': { a: 1, b: 1 }, // perfect
    },
  };
  assert.deepEqual(perfectDays(state, '2026-12-01'), { count: 3, streak: 2 });
  // the next day is still open: the run is kept
  assert.deepEqual(perfectDays(state, '2026-12-02'), { count: 3, streak: 2 });
  // one day later, the missed day breaks the run
  assert.deepEqual(perfectDays(state, '2026-12-03'), { count: 3, streak: 0 });
  assert.deepEqual(perfectDays({ goals: [], log: {} }, '2026-12-03'), { count: 0, streak: 0 });
});

test('last 7 days of a goal, oldest first', () => {
  const state = { goals: [goal()], log: { '2026-12-03': { a: 8000 }, '2026-11-27': { a: 500 } } };
  const days = lastDays(state, 'a', '2026-12-03', 7);
  assert.equal(days.length, 7);
  assert.deepEqual(days[0], { day: '2026-11-27', value: 500 });
  assert.deepEqual(days[6], { day: '2026-12-03', value: 8000 });
  assert.equal(days[3].value, 0);
});

test('motivation always includes "Never give up"', () => {
  assert.ok(LINES.includes('Never give up'));
  assert.equal(randomLine(() => 0), 'Never give up');
  assert.ok(LINES.includes(randomLine(() => 0.999999)));
});

test('data saved by the first version of the app still loads, with nothing lost', () => {
  const old = {
    version: 1,
    goals: [
      { id: 'g1', name: 'ვარჯიში', emoji: '🏋️', type: 'check', target: 1, unit: '', days: [1, 2, 3, 4, 5], createdAt: '2026-12-01', archivedAt: null, isSteps: false },
      { id: 'g2', name: 'Steps', emoji: '👟', type: 'number', target: 10000, unit: 'steps', days: [0, 1, 2, 3, 4, 5, 6], createdAt: '2026-12-01', archivedAt: null, isSteps: true },
    ],
    log: { '2026-12-02': { g1: 1, g2: 8432 }, '2026-12-03': { g2: 10250 } },
    settings: { shortcutName: 'Goal Steps', lastBackup: null },
  };
  const loaded = normalize(JSON.parse(JSON.stringify(old)));
  assert.deepEqual(loaded.log, old.log);
  assert.equal(loaded.goals.length, 2);
  for (const [i, g] of old.goals.entries()) assert.deepEqual(loaded.goals[i], { ...g, category: '', perWeek: 0, isCalories: false });
  assert.deepEqual(loaded.days, {});
  assert.deepEqual(loaded.food, {});
  assert.deepEqual(loaded.settings, { shortcutName: 'Goal Steps', lastBackup: null, stepsSyncedAt: null });
});

test('new data (categories, mood, notes, sync time) survives a save and load', () => {
  const data = blank();
  data.goals.push({ id: 'g1', name: 'A', emoji: '', category: 'Health', type: 'check', target: 1, unit: '', days: [1], perWeek: 0, createdAt: '2026-12-01', archivedAt: null, isSteps: false, isCalories: false });
  data.log['2026-12-03'] = { g1: 1 };
  data.days['2026-12-03'] = { mood: 4, note: 'კარგი დღე' };
  data.settings.lastBackup = '2026-12-02';
  data.settings.stepsSyncedAt = 1796000000000;
  assert.deepEqual(normalize(JSON.parse(JSON.stringify(data))), data);
});

test('broken mood and note values are dropped, not kept', () => {
  const loaded = normalize({ goals: [], days: { '2026-12-03': { mood: 9, note: '' }, 'bad-key': { mood: 3, note: 'x' }, '2026-12-02': { mood: 2 } } });
  assert.deepEqual(loaded.days, { '2026-12-02': { mood: 2, note: '' } });
});

test('a file that is not a backup is refused', () => {
  assert.throws(() => normalize({ foo: 1 }), /not a Goal Tracker backup/);
  assert.throws(() => normalize(null), /not a Goal Tracker backup/);
});

// ---------- version 1.2: "times per week" goals ----------
// In these checks: Monday 30 November 2026 to Sunday 6 December 2026 is one week.

import { isWeekly, scheduleLabel, weekCount, weekMet, doneOn } from '../js/logic.js';
import { weekStart } from '../js/dates.js';

const weekly = (over = {}) => goal({ id: 'w', perWeek: 3, ...over });

test('weeks start on Monday', () => {
  assert.equal(weekStart('2026-12-03'), '2026-11-30'); // Thursday
  assert.equal(weekStart('2026-11-30'), '2026-11-30'); // Monday itself
  assert.equal(weekStart('2026-12-06'), '2026-11-30'); // Sunday
  assert.equal(weekStart('2027-01-01'), '2026-12-28'); // across a new year
});

test('weekly goal: shown every day, whatever its old weekdays were', () => {
  const g = weekly({ days: [1], createdAt: '2026-12-01' });
  assert.equal(isWeekly(g), true);
  assert.equal(isWeekly(goal()), false);
  assert.equal(isScheduled(g, '2026-12-03'), true);
  assert.equal(isScheduled(g, '2026-12-05'), true);
  assert.equal(isScheduled(g, '2026-11-30'), false); // before it existed
  assert.equal(scheduleLabel(g), '3 times a week');
  assert.equal(scheduleLabel(weekly({ perWeek: 1 })), 'Once a week');
  assert.equal(scheduleLabel(goal({ days: [1, 3] })), 'Mon, Wed');
});

test('weekly goal: progress counts from Monday, and it is done for the rest of the week once the number is reached', () => {
  const g = weekly();
  const state = { goals: [g], log: { '2026-11-30': { w: 1 }, '2026-12-01': { w: 1 }, '2026-12-03': { w: 1 } } };
  assert.equal(weekCount(state, g, '2026-12-02'), 2); // Wednesday: 2/3
  assert.equal(weekMet(state, g, '2026-12-02'), false);
  assert.equal(doneOn(state, g, '2026-12-02'), false);
  assert.equal(weekCount(state, g, '2026-12-03'), 3); // Thursday: 3/3
  assert.equal(doneOn(state, g, '2026-12-04'), true); // Friday, nothing ticked, still done
  assert.equal(doneOn(state, g, '2026-12-06'), true); // Sunday too
  assert.equal(weekCount(state, g, '2026-12-07'), 0); // next Monday starts again
  assert.equal(doneOn(state, g, '2026-12-07'), false);
});

test('weekly goal: a number goal counts a day only when its target is reached', () => {
  const g = weekly({ type: 'number', target: 5, perWeek: 2 });
  const state = { goals: [g], log: { '2026-11-30': { w: 5 }, '2026-12-01': { w: 3 }, '2026-12-02': { w: 6 } } };
  assert.equal(weekCount(state, g, '2026-12-01'), 1);
  assert.equal(weekCount(state, g, '2026-12-02'), 2);
});

test('daily score: a skipped day of a weekly goal does not count against the day', () => {
  const state = {
    goals: [goal(), weekly()],
    log: {
      '2026-11-30': { a: 1, w: 1 }, // Monday: both done
      '2026-12-01': { w: 1 },       // Tuesday: weekly done, daily goal missed
      '2026-12-02': { a: 1 },       // Wednesday: weekly skipped
      '2026-12-03': { w: 1 },       // Thursday: third time, week reached
      '2026-12-04': { a: 1 },       // Friday: weekly already reached
    },
  };
  assert.deepEqual(dayScore(state, '2026-11-30'), { done: 2, total: 2 });
  assert.deepEqual(dayScore(state, '2026-12-01'), { done: 1, total: 2 });
  assert.deepEqual(dayScore(state, '2026-12-02'), { done: 1, total: 1 }); // weekly goal left out
  assert.deepEqual(dayScore(state, '2026-12-03'), { done: 1, total: 2 });
  assert.deepEqual(dayScore(state, '2026-12-04'), { done: 2, total: 2 }); // counted as done
  assert.equal(goalsForDay(state, '2026-12-02').length, 2);               // but it is still on the screen
});

test('daily score: a day with only an untouched weekly goal has nothing to score', () => {
  const state = { goals: [weekly()], log: {} };
  assert.deepEqual(dayScore(state, '2026-12-03'), { done: 0, total: 0 });
});

test('perfect days: skipping a weekly goal for a day keeps the day perfect', () => {
  const state = {
    goals: [goal({ createdAt: '2026-11-30' }), weekly({ createdAt: '2026-11-30' })],
    log: { '2026-11-30': { a: 1, w: 1 }, '2026-12-01': { a: 1 }, '2026-12-02': { a: 1 } },
  };
  assert.deepEqual(perfectDays(state, '2026-12-02'), { count: 3, streak: 3 });
});

test('weekly streak: counts weeks in a row, missing a day never breaks it', () => {
  const g = weekly({ perWeek: 2, createdAt: '2026-11-09' });
  const state = {
    goals: [g],
    log: {
      '2026-11-10': { w: 1 }, '2026-11-14': { w: 1 }, // week of 9 Nov: 2 of 2
      '2026-11-18': { w: 1 },                         // week of 16 Nov: 1 of 2, missed
      '2026-11-23': { w: 1 }, '2026-11-29': { w: 1 }, // week of 23 Nov: 2 of 2
      '2026-12-01': { w: 1 },                         // this week so far: 1 of 2
    },
  };
  // Thursday: this week is still open, so last week's streak is kept.
  assert.deepEqual(streaks(state, g, '2026-12-03'), { current: 1, best: 1 });
  state.log['2026-12-03'] = { w: 1 };
  assert.deepEqual(streaks(state, g, '2026-12-03'), { current: 2, best: 2 });
});

test('weekly streak: a finished week below the number breaks it', () => {
  const g = weekly({ perWeek: 2, createdAt: '2026-11-23' });
  const state = { goals: [g], log: { '2026-11-23': { w: 1 }, '2026-11-24': { w: 1 }, '2026-12-01': { w: 1 } } };
  assert.equal(streaks(state, g, '2026-12-06').current, 1); // Sunday: the week is not over yet
  assert.deepEqual(streaks(state, g, '2026-12-07'), { current: 0, best: 1 }); // Monday: it is
});

test('weekly streak: starting in the middle of a week is not held against you', () => {
  const g = weekly({ perWeek: 4, createdAt: '2026-11-28' }); // a Saturday
  const state = { goals: [g], log: {} };
  for (const d of ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03']) state.log[d] = { w: 1 };
  assert.deepEqual(streaks(state, g, '2026-12-03'), { current: 1, best: 1 });
});

test('range stats: a weekly goal is measured in times, not in days', () => {
  const g = weekly({ perWeek: 4, createdAt: '2026-11-01' });
  const state = { goals: [g], log: { '2026-11-28': { w: 1 }, '2026-11-30': { w: 1 }, '2026-12-02': { w: 1 } } };
  let [row] = rangeStats(state, '2026-11-27', '2026-12-03');
  assert.deepEqual([row.done, row.total, row.count, row.rate], [3, 4, 3, 0.75]);
  state.log['2026-12-01'] = { w: 1 };
  state.log['2026-12-03'] = { w: 1 };
  [row] = rangeStats(state, '2026-11-27', '2026-12-03');
  assert.deepEqual([row.done, row.total, row.count, row.rate], [4, 4, 5, 1]); // never above 100%
  // over 30 days, 4 times a week is 17 times
  [row] = rangeStats(state, '2026-11-04', '2026-12-03');
  assert.equal(row.total, 17);
});

test('times per week is saved and loaded; a broken value becomes a normal goal', () => {
  const data = blank();
  const base = { name: 'A', emoji: '', category: '', type: 'check', target: 1, unit: '', days: [0, 1, 2, 3, 4, 5, 6], createdAt: '2026-12-01', archivedAt: null, isSteps: false, isCalories: false };
  data.goals.push({ id: 'g1', ...base, perWeek: 4 });
  assert.deepEqual(normalize(JSON.parse(JSON.stringify(data))), data);
  const odd = normalize({ goals: [{ id: 'x', ...base, perWeek: 9 }, { id: 'y', ...base, perWeek: '3' }, { id: 'z', ...base, perWeek: -1 }] });
  assert.deepEqual(odd.goals.map((g) => g.perWeek), [0, 0, 0]);
});

// ---------- version 1.3: food list and calories ----------

import { caloriesGoalOf, foodTotals, syncCalories, syncAllCalories, addFoodTo, updateFoodIn, removeFoodFrom } from '../js/logic.js';
import { cleanFood } from '../js/schema.js';

const calories = (over = {}) => goal({ id: 'c', type: 'number', target: 2500, unit: 'kcal', isCalories: true, ...over });
const food = (id, kcal, over = {}) => ({ id, name: id, portion: '', calories: kcal, protein: 0, carbs: 0, fat: 0, ...over });
const foodState = (over = {}) => ({ goals: [calories()], log: {}, food: {}, ...over });

test('food: totals add up calories, protein, carbs and fat', () => {
  const list = [food('a', 310, { protein: 20.5, carbs: 30, fat: 12.2 }), food('b', 420, { protein: 35, carbs: 10.4, fat: 20 })];
  assert.deepEqual(foodTotals(list), { calories: 730, protein: 55.5, carbs: 40.4, fat: 32.2 });
  assert.deepEqual(foodTotals(undefined), { calories: 0, protein: 0, carbs: 0, fat: 0 });
});

test('food: adding, changing and deleting food keeps the calories goal equal to the list', () => {
  const state = foodState();
  addFoodTo(state, '2026-12-04', food('eggs', 310));
  addFoodTo(state, '2026-12-04', food('salad', 420));
  assert.equal(state.log['2026-12-04'].c, 730);
  assert.deepEqual(dayScore(state, '2026-12-04'), { done: 0, total: 1 });

  updateFoodIn(state, '2026-12-04', 'salad', food('salad', 500));
  assert.equal(state.log['2026-12-04'].c, 810);

  const removed = removeFoodFrom(state, '2026-12-04', 'eggs');
  assert.equal(removed.index, 0);
  assert.equal(state.log['2026-12-04'].c, 500);

  // undo puts it back in the same place
  addFoodTo(state, '2026-12-04', removed.item, removed.index);
  assert.deepEqual(state.food['2026-12-04'].map((f) => f.id), ['eggs', 'salad']);
  assert.equal(state.log['2026-12-04'].c, 810);

  removeFoodFrom(state, '2026-12-04', 'eggs');
  removeFoodFrom(state, '2026-12-04', 'salad');
  assert.deepEqual(state.food, {});
  assert.deepEqual(state.log, {});
});

test('food: reaching the target marks the calories goal as done', () => {
  const state = foodState();
  addFoodTo(state, '2026-12-04', food('big day', 2500));
  assert.deepEqual(dayScore(state, '2026-12-04'), { done: 1, total: 1 });
});

test('food: a number typed before food lists existed is kept as its own entry', () => {
  const state = foodState({ log: { '2026-12-03': { c: 1800 } } });
  addFoodTo(state, '2026-12-03', food('snack', 200));
  assert.deepEqual(state.food['2026-12-03'].map((f) => [f.name, f.calories]), [['Typed earlier', 1800], ['snack', 200]]);
  assert.equal(state.log['2026-12-03'].c, 2000);
  // a second entry does not add "Typed earlier" again
  addFoodTo(state, '2026-12-03', food('tea', 5));
  assert.equal(state.food['2026-12-03'].length, 3);
  assert.equal(state.log['2026-12-03'].c, 2005);
});

test('food: other goals of the day are never touched', () => {
  const state = foodState({ goals: [goal(), calories()], log: { '2026-12-04': { a: 1 } } });
  addFoodTo(state, '2026-12-04', food('x', 100));
  removeFoodFrom(state, '2026-12-04', 'x');
  assert.deepEqual(state.log, { '2026-12-04': { a: 1 } });
});

test('food: without a calories goal the list is kept and nothing else changes', () => {
  const state = { goals: [goal()], log: {}, food: {} };
  assert.equal(caloriesGoalOf(state), null);
  addFoodTo(state, '2026-12-04', food('x', 100));
  assert.deepEqual(state.log, {});
  // when a goal becomes the calories goal later, the days with food get their totals
  state.goals.push(calories());
  syncAllCalories(state);
  assert.equal(state.log['2026-12-04'].c, 100);
  syncCalories(state, '2026-12-01'); // a day without food: nothing appears
  assert.equal(state.log['2026-12-01'], undefined);
});

test('food: an entry is cleaned before it is saved', () => {
  assert.deepEqual(cleanFood({ id: 'f1', name: '  Khachapuri  ', portion: '1 slice', calories: 349.6, protein: 12.34, carbs: '40', fat: -3 }),
    { id: 'f1', name: 'Khachapuri', portion: '1 slice', calories: 350, protein: 12.3, carbs: 40, fat: 0 });
  assert.equal(cleanFood({ calories: 'lots' }, 'x').calories, 0);
  assert.equal(cleanFood({ calories: 10 }, 'x').name, 'Food');
  assert.equal(cleanFood('nope'), null);
});

test('food entries and the calories goal are in the backup and load back the same', () => {
  const data = blank();
  data.goals.push({ id: 'c', name: 'Calories', emoji: '🍽️', category: '', type: 'number', target: 2500, unit: 'kcal', days: [0, 1, 2, 3, 4, 5, 6], perWeek: 0, createdAt: '2026-12-01', archivedAt: null, isSteps: false, isCalories: true });
  data.log['2026-12-04'] = { c: 730 };
  data.food['2026-12-04'] = [
    { id: 'f1', name: '2 კვერცხი და ტოსტი', portion: '2 eggs, 1 slice', calories: 310, protein: 20.5, carbs: 18, fat: 16 },
    { id: 'f2', name: 'Chicken salad', portion: '', calories: 420, protein: 35, carbs: 10, fat: 20 },
  ];
  assert.deepEqual(normalize(JSON.parse(JSON.stringify(data))), data);
});

test('broken food data is dropped, and only one goal can be the calories goal', () => {
  const g = (id, over = {}) => ({ id, name: id, type: 'number', target: 2000, createdAt: '2026-12-01', isCalories: true, ...over });
  const loaded = normalize({
    goals: [g('one'), g('two'), g('check', { type: 'check' }), g('both', { isCalories: false, isSteps: true })],
    food: { 'bad-day': [{ name: 'x', calories: 1 }], '2026-12-04': ['junk', { name: 'Soup', calories: 150 }], '2026-12-05': 'junk' },
  });
  assert.deepEqual(loaded.goals.map((x) => x.isCalories), [true, false, false, false]);
  assert.equal(loaded.goals[3].isSteps, true);
  assert.deepEqual(Object.keys(loaded.food), ['2026-12-04']);
  assert.deepEqual(loaded.food['2026-12-04'].map((f) => [f.name, f.calories]), [['Soup', 150]]);
  assert.ok(loaded.food['2026-12-04'][0].id);
});
