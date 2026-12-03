// Short lines shown with the celebration when every goal of the day is done.

export const LINES = [
  'Never give up',
  'One more day stronger',
  'Small steps, big results',
  'Discipline beats motivation',
  'You kept your word today',
  'Consistency wins',
  'Same again tomorrow',
  'This is how it gets done',
];

export function randomLine(random = Math.random) {
  return LINES[Math.floor(random() * LINES.length) % LINES.length];
}
