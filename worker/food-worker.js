// Goal Tracker food server (a Cloudflare Worker).
//
// The app sends a food photo or a short description here. This server adds the secret
// Anthropic API key and asks Claude for the food name, calories, protein, carbs and fat.
// The key never reaches the app or GitHub: it lives only in this Worker's settings.
//
// Set these in the Worker's Settings -> Variables and Secrets (never in this file):
//   ANTHROPIC_API_KEY   Secret. The key from platform.claude.com.
//   APP_PASSCODE        Secret. A passcode you make up, 12 characters or more. The app
//                       must send the same one, so nobody else can spend your money.
//   CLAUDE_MODEL        Optional, type Text. Leave it out to use claude-opus-5-5.
//                       Set it to claude-haiku-5-5 for much cheaper, less careful answers.
//
// It talks to the Claude API with plain "fetch" on purpose: this one file can be pasted
// into the Cloudflare dashboard as it is, with nothing to install or build.

const DEFAULT_MODEL = 'claude-opus-5-5';
const ALLOWED_MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'];
// Models where Anthropic can re-run a declined request on another model by itself.
const MODELS_WITH_FALLBACK = ['claude-opus-5-5', 'claude-sonnet-5-5'];

// Only pages opened from these addresses may call this server from a browser.
const ALLOWED_ORIGINS = ['https://giga244.github.io', 'http://localhost:4810'];

const MIN_PASSCODE_LENGTH = 12;
const MAX_BODY_CHARS = 2_000_000;   // the whole request
const MAX_IMAGE_CHARS = 1_800_000;  // the photo as text (about 1.3 MB as a file)
const MAX_TEXT_CHARS = 300;         // the typed description
const MAX_OUTPUT_TOKENS = 4000;     // keeps one request cheap

const INSTRUCTIONS = `You estimate the nutrition of food for a personal calorie tracker.

The user sends either a photo of food or drink, or a short description of what they ate. A photo may come with a short note from the user. Reply with one entry for everything shown or described, added together.

- name: a short everyday name, at most 60 characters, for example "Chicken salad with rice". For several separate foods, list them briefly, for example "2 fried eggs and toast". When the user wrote a description, write the name in the language they used. For a photo with no note, write it in English.
- portion: the amount you assumed, in a few words, for example "1 plate, about 350 g" or "2 eggs, 1 slice of bread".
- calories: your best single estimate in kcal for that whole amount, as a whole number.
- protein_g, carbs_g, fat_g: grams for that whole amount.
- is_food: false only when there is no food or drink to estimate. Then use an empty name and portion and 0 for every number.

Judge portion sizes from what is visible: the plate, cutlery, a hand, packaging. If the amount is unclear, assume one normal serving for one adult. Give a best estimate even when you are unsure, because the user checks and corrects it before saving. Read numbers from a visible nutrition label when there is one, and use the amount actually shown.`;

const ANSWER_SHAPE = {
  type: 'object',
  properties: {
    is_food: { type: 'boolean' },
    name: { type: 'string' },
    portion: { type: 'string' },
    calories: { type: 'integer' },
    protein_g: { type: 'number' },
    carbs_g: { type: 'number' },
    fat_g: { type: 'number' },
  },
  required: ['is_food', 'name', 'portion', 'calories', 'protein_g', 'carbs_g', 'fat_g'],
  additionalProperties: false,
};

function corsHeaders(request) {
  const origin = request.headers.get('Origin');
  if (!origin || !ALLOWED_ORIGINS.includes(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function reply(request, status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...corsHeaders(request) },
  });
}

const fail = (request, status, error, message) => reply(request, status, { error, message });

// Compares two texts without giving away, through timing, how much of a guess was right.
async function sameText(a, b) {
  const encoder = new TextEncoder();
  const [x, y] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(a)),
    crypto.subtle.digest('SHA-256', encoder.encode(b)),
  ]);
  const p = new Uint8Array(x);
  const q = new Uint8Array(y);
  let diff = 0;
  for (let i = 0; i < p.length; i += 1) diff |= p[i] ^ q[i];
  return diff === 0;
}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function round1(n) {
  const value = Number(n);
  return Number.isFinite(value) && value > 0 ? Math.round(value * 10) / 10 : 0;
}

// Turns Claude's answer into the small object the app expects. Throws if it is not usable.
export function readAnswer(message) {
  const block = (message.content || []).find((b) => b.type === 'text');
  const data = JSON.parse(block.text);
  return {
    isFood: data.is_food !== false,
    name: String(data.name || '').trim().slice(0, 80),
    portion: String(data.portion || '').trim().slice(0, 60),
    calories: Math.max(0, Math.round(Number(data.calories) || 0)),
    protein: round1(data.protein_g),
    carbs: round1(data.carbs_g),
    fat: round1(data.fat_g),
  };
}

async function askClaude(env, content) {
  const model = ALLOWED_MODELS.includes(env.CLAUDE_MODEL) ? env.CLAUDE_MODEL : DEFAULT_MODEL;
  const headers = {
    'Content-Type': 'application/json',
    'x-api-key': env.ANTHROPIC_API_KEY,
    'anthropic-version': '2026-10-21',
  };
  const body = {
    model,
    max_tokens: MAX_OUTPUT_TOKENS,
    system: INSTRUCTIONS,
    messages: [{ role: 'user', content }],
    output_config: { effort: 'low', format: { type: 'json_schema', schema: ANSWER_SHAPE } },
  };
  if (MODELS_WITH_FALLBACK.includes(model)) {
    headers['anthropic-beta'] = 'server-side-fallback-2026-07-01';
    body.fallbacks = 'default';
  }
  return fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers, body: JSON.stringify(body) });
}

// Explains a failed Claude API call in words the app can show.
async function claudeProblem(request, response) {
  let detail = '';
  try {
    detail = String((await response.json()).error.message || '');
  } catch (err) {
    // no readable explanation
  }
  if (response.status === 401 || response.status === 403) {
    return fail(request, 502, 'bad_key', 'The Anthropic API key in the server is missing a letter, wrong or switched off. Make a new key and save it in Cloudflare as ANTHROPIC_API_KEY.');
  }
  if (/credit balance|billing/i.test(detail)) {
    return fail(request, 502, 'no_credit', 'Your Anthropic account has no credit left. Buy credit at platform.claude.com, in Settings, Billing.');
  }
  if (response.status === 429 || response.status >= 500) {
    return fail(request, 503, 'busy', 'The AI is busy right now. Wait a moment and try again.');
  }
  if (response.status === 413) {
    return fail(request, 413, 'too_big', 'The photo is too big.');
  }
  return fail(request, 502, 'ai_error', 'The AI could not answer this request.');
}

async function estimate(request, env) {
  const raw = await request.text();
  if (raw.length > MAX_BODY_CHARS) return fail(request, 413, 'too_big', 'The photo is too big.');

  let input;
  try {
    input = JSON.parse(raw);
  } catch (err) {
    return fail(request, 400, 'bad_request', 'The request could not be read.');
  }
  const image = typeof input.image === 'string' ? input.image : '';
  const text = typeof input.text === 'string' ? input.text.trim().slice(0, MAX_TEXT_CHARS) : '';

  const content = [];
  if (image) {
    if (image.length > MAX_IMAGE_CHARS) return fail(request, 413, 'too_big', 'The photo is too big.');
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(image)) return fail(request, 400, 'bad_request', 'The photo could not be read.');
    content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: image } });
    content.push({ type: 'text', text: text ? `A photo of what I ate. My note: ${text}` : 'A photo of what I ate.' });
  } else if (text) {
    content.push({ type: 'text', text: `What I ate: ${text}` });
  } else {
    return fail(request, 400, 'bad_request', 'Send a photo or a description of the food.');
  }

  let response;
  try {
    response = await askClaude(env, content);
  } catch (err) {
    return fail(request, 503, 'busy', 'The server could not reach the AI. Try again in a moment.');
  }
  if (!response.ok) return claudeProblem(request, response);

  const message = await response.json();
  if (message.stop_reason === 'refusal') {
    return fail(request, 422, 'declined', 'The AI would not look at this one. Try another photo, or type the food.');
  }
  let answer;
  try {
    if (message.stop_reason === 'max_tokens') throw new Error('cut off');
    answer = readAnswer(message);
  } catch (err) {
    return fail(request, 502, 'ai_error', 'The AI gave an answer that could not be read. Please try again.');
  }
  if (!answer.isFood || !answer.name) {
    return fail(request, 422, 'not_food', image
      ? 'I could not see any food in this photo. Try another photo, or type the food.'
      : 'I could not tell what food that is. Try describing it another way.');
  }
  const { isFood, ...food } = answer;
  return reply(request, 200, { ok: true, food });
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(request) });
    if (request.method === 'GET' && path === '/') {
      return new Response('Goal Tracker food server is running.', { headers: { 'Content-Type': 'text/plain' } });
    }
    if (request.method !== 'POST' || (path !== '/estimate' && path !== '/check')) {
      return fail(request, 404, 'not_found', 'Nothing here.');
    }

    // The server refuses to work until its owner has set a proper passcode.
    const passcode = typeof env.APP_PASSCODE === 'string' ? env.APP_PASSCODE.trim() : '';
    if (passcode.length < MIN_PASSCODE_LENGTH) {
      return fail(request, 503, 'not_set_up', `The server has no passcode yet. In Cloudflare, add a secret named APP_PASSCODE with ${MIN_PASSCODE_LENGTH} characters or more.`);
    }

    const sent = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
    if (!sent || !(await sameText(sent, passcode))) {
      await pause(1000); // slows down anyone guessing passcodes
      return fail(request, 401, 'wrong_passcode', 'Wrong passcode. Check the passcode in the app’s Settings.');
    }

    if (!env.ANTHROPIC_API_KEY) {
      return fail(request, 503, 'not_set_up', 'The server has no Anthropic API key yet. In Cloudflare, add a secret named ANTHROPIC_API_KEY.');
    }

    if (path === '/check') return reply(request, 200, { ok: true });
    return estimate(request, env);
  },
};
