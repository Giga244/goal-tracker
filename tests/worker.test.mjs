// Checks for the food server (worker/food-worker.js). Run with:  node --test "tests/*.test.mjs"
// The Claude API is replaced by a stand-in here, so these checks cost nothing.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import worker, { readAnswer } from '../worker/food-worker.js';

const PASSCODE = 'correct horse battery';
const env = (over = {}) => ({ ANTHROPIC_API_KEY: 'test-key', APP_PASSCODE: PASSCODE, ...over });
const URL_BASE = 'https://food.example.workers.dev';
const PHOTO = 'aGVsbG8gZm9vZA==';

const realFetch = globalThis.fetch;
let calls;
let nextAnswer;

const claudeSays = (data, extra = {}) => new Response(JSON.stringify({
  model: 'claude-opus-5-5', stop_reason: 'end_turn',
  content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: JSON.stringify(data) }], ...extra,
}), { status: 200 });

const SALAD = { is_food: true, name: 'Chicken salad', portion: '1 bowl, about 300 g', calories: 420, protein_g: 35.26, carbs_g: 10, fat_g: 20 };

beforeEach(() => {
  calls = [];
  nextAnswer = () => claudeSays(SALAD);
  globalThis.fetch = async (url, options) => {
    calls.push({ url, headers: options.headers, body: JSON.parse(options.body) });
    return nextAnswer();
  };
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

function post(path, body, { passcode = PASSCODE, origin = 'https://giga244.github.io' } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (passcode) headers.Authorization = `Bearer ${passcode}`;
  if (origin) headers.Origin = origin;
  return new Request(URL_BASE + path, { method: 'POST', headers, body: JSON.stringify(body) });
}

test('server: a wrong or missing passcode is refused and the AI is never called', async () => {
  for (const passcode of ['wrong passcode here', '', 'correct horse batter']) {
    const res = await worker.fetch(post('/estimate', { text: '2 eggs' }, { passcode }), env());
    assert.equal(res.status, 401);
    assert.equal((await res.json()).error, 'wrong_passcode');
  }
  assert.equal(calls.length, 0);
});

test('server: it refuses to work until a passcode of 12 or more characters is set', async () => {
  for (const APP_PASSCODE of [undefined, '', 'short']) {
    const res = await worker.fetch(post('/estimate', { text: '2 eggs' }, { passcode: APP_PASSCODE || 'x' }), env({ APP_PASSCODE }));
    assert.equal(res.status, 503);
    assert.equal((await res.json()).error, 'not_set_up');
  }
  assert.equal(calls.length, 0);
});

test('server: the connection check passes with the right passcode and costs nothing', async () => {
  const res = await worker.fetch(post('/check', {}), env());
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true });
  assert.equal(calls.length, 0);
  const noKey = await worker.fetch(post('/check', {}), env({ ANTHROPIC_API_KEY: '' }));
  assert.equal((await noKey.json()).error, 'not_set_up');
});

test('server: a photo is sent to Claude with the secret key, and the answer comes back tidy', async () => {
  const res = await worker.fetch(post('/estimate', { image: PHOTO }), env());
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), {
    ok: true,
    food: { name: 'Chicken salad', portion: '1 bowl, about 300 g', calories: 420, protein: 35.3, carbs: 10, fat: 20 },
  });
  const [call] = calls;
  assert.equal(call.url, 'https://api.anthropic.com/v1/messages');
  assert.equal(call.headers['x-api-key'], 'test-key');
  assert.equal(call.headers['anthropic-version'], '2026-10-21');
  assert.equal(call.body.model, 'claude-opus-5-5');
  assert.equal(call.body.max_tokens, 4000);
  assert.equal(call.body.output_config.effort, 'low');
  assert.equal(call.body.output_config.format.type, 'json_schema');
  assert.equal(call.body.fallbacks, 'default');
  assert.deepEqual(call.body.messages[0].content[0], { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: PHOTO } });
});

test('server: a typed description works without a photo', async () => {
  const res = await worker.fetch(post('/estimate', { text: '  2 eggs and toast  ' }), env());
  assert.equal(res.status, 200);
  assert.deepEqual(calls[0].body.messages[0].content, [{ type: 'text', text: 'What I ate: 2 eggs and toast' }]);
});

test('server: the cheaper model can be chosen in the settings, an unknown one is ignored', async () => {
  await worker.fetch(post('/estimate', { text: 'apple' }), env({ CLAUDE_MODEL: 'claude-haiku-5-5' }));
  assert.equal(calls[0].body.model, 'claude-haiku-5-5');
  assert.equal(calls[0].body.fallbacks, undefined);
  assert.equal(calls[0].headers['anthropic-beta'], undefined);
  await worker.fetch(post('/estimate', { text: 'apple' }), env({ CLAUDE_MODEL: 'something-else' }));
  assert.equal(calls[1].body.model, 'claude-opus-5-5');
});

test('server: empty, oversized and unreadable requests are refused before the AI is called', async () => {
  const cases = [
    [{}, 400],
    [{ text: '   ' }, 400],
    [{ image: 'not base64 !!!' }, 400],
    [{ image: 'A'.repeat(1_800_001) }, 413],
  ];
  for (const [body, status] of cases) {
    const res = await worker.fetch(post('/estimate', body), env());
    assert.equal(res.status, status);
  }
  const broken = new Request(URL_BASE + '/estimate', { method: 'POST', headers: { Authorization: `Bearer ${PASSCODE}` }, body: '{oops' });
  assert.equal((await worker.fetch(broken, env())).status, 400);
  assert.equal(calls.length, 0);
});

test('server: a long description is cut to 300 characters', async () => {
  await worker.fetch(post('/estimate', { text: 'a'.repeat(1000) }), env());
  assert.equal(calls[0].body.messages[0].content[0].text.length, 'What I ate: '.length + 300);
});

test('server: a photo with no food gives a clear message', async () => {
  nextAnswer = () => claudeSays({ is_food: false, name: '', portion: '', calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 });
  const res = await worker.fetch(post('/estimate', { image: PHOTO }), env());
  assert.equal(res.status, 422);
  assert.equal((await res.json()).error, 'not_food');
});

test('server: problems at the AI are explained, and the key never appears in an answer', async () => {
  const problems = [
    [() => new Response(JSON.stringify({ error: { message: 'invalid x-api-key' } }), { status: 401 }), 'bad_key'],
    [() => new Response(JSON.stringify({ error: { message: 'Your credit balance is too low to access the Anthropic API.' } }), { status: 400 }), 'no_credit'],
    [() => new Response(JSON.stringify({ error: { message: 'rate limited' } }), { status: 429 }), 'busy'],
    [() => new Response('upstream down', { status: 529 }), 'busy'],
    [() => claudeSays(SALAD, { stop_reason: 'refusal', content: [] }), 'declined'],
    [() => claudeSays(SALAD, { stop_reason: 'max_tokens' }), 'ai_error'],
    [() => new Response(JSON.stringify({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'not json' }] }), { status: 200 }), 'ai_error'],
    [() => { throw new Error('network down'); }, 'busy'],
  ];
  for (const [answer, code] of problems) {
    nextAnswer = answer;
    const res = await worker.fetch(post('/estimate', { text: 'apple' }), env());
    const text = await res.text();
    assert.equal(JSON.parse(text).error, code);
    assert.ok(res.status >= 400);
    assert.ok(!text.includes('test-key'));
  }
});

test('server: only the app\'s own addresses get browser access', async () => {
  const ok = await worker.fetch(post('/check', {}), env());
  assert.equal(ok.headers.get('Access-Control-Allow-Origin'), 'https://giga244.github.io');
  const stranger = await worker.fetch(post('/check', {}, { origin: 'https://evil.example' }), env());
  assert.equal(stranger.headers.get('Access-Control-Allow-Origin'), null);
  const preflight = await worker.fetch(new Request(URL_BASE + '/estimate', { method: 'OPTIONS', headers: { Origin: 'http://localhost:4810' } }), env());
  assert.equal(preflight.status, 204);
  assert.match(preflight.headers.get('Access-Control-Allow-Headers'), /Authorization/);
});

test('server: other addresses and methods give nothing away', async () => {
  const home = await worker.fetch(new Request(URL_BASE + '/'), env());
  assert.equal(await home.text(), 'Goal Tracker food server is running.');
  assert.equal((await worker.fetch(new Request(URL_BASE + '/estimate'), env())).status, 404);
  assert.equal((await worker.fetch(post('/other', {}), env())).status, 404);
});

test('server: odd numbers from the AI are made safe', () => {
  const read = (data) => readAnswer({ content: [{ type: 'text', text: JSON.stringify(data) }] });
  assert.deepEqual(read({ is_food: true, name: ' Soup ', portion: '', calories: -5, protein_g: 'x', carbs_g: 12.345, fat_g: null }),
    { isFood: true, name: 'Soup', portion: '', calories: 0, protein: 0, carbs: 12.3, fat: 0 });
  assert.throws(() => readAnswer({ content: [] }));
});
