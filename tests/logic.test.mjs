// Checks for the rules of the app. Run with:  node --test tests/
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
