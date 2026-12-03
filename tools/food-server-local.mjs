// A stand-in for the food server, for trying the app on this computer without spending money.
// It runs the real server code (worker/food-worker.js) but answers in place of the Claude API.
//
//   node tools/food-server-local.mjs
//
// Then in the app's Settings use:  server address http://localhost:4811
//                                  passcode       local-test-passcode

import http from 'node:http';
import worker from '../worker/food-worker.js';

const PORT = 4811;
const env = { ANTHROPIC_API_KEY: 'not-a-real-key', APP_PASSCODE: 'local-test-passcode' };

// Pretend to be Claude: a fixed answer for photos, a simple guess for typed food.
globalThis.fetch = async (url, options) => {
  const body = JSON.parse(options.body);
  const content = body.messages[0].content;
  const text = content.find((b) => b.type === 'text').text;
  const hasPhoto = content.some((b) => b.type === 'image');
  await new Promise((resolve) => setTimeout(resolve, 600));
  let answer;
  if (/nothing|keyboard/i.test(text)) {
    answer = { is_food: false, name: '', portion: '', calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };
  } else if (hasPhoto) {
    answer = { is_food: true, name: 'Chicken salad with rice', portion: '1 plate, about 350 g', calories: 520, protein_g: 38.4, carbs_g: 45, fat_g: 18.2 };
  } else {
    answer = { is_food: true, name: text.replace('What I ate: ', ''), portion: '1 serving', calories: 310, protein_g: 20, carbs_g: 18, fat_g: 16 };
  }
  return new Response(JSON.stringify({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(answer) }] }), { status: 200 });
};

http.createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const request = new Request(`http://localhost:${PORT}${req.url}`, {
    method: req.method,
    headers: req.headers,
    body: ['GET', 'HEAD', 'OPTIONS'].includes(req.method) ? undefined : Buffer.concat(chunks),
  });
  const response = await worker.fetch(request, env);
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}).listen(PORT, () => console.log(`Stand-in food server on http://localhost:${PORT}`));
