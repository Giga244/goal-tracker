// Switching between the four screens. Kept in its own file so any screen can ask for another.

let handler = () => {};

export function onNavigate(fn) {
  handler = fn;
}

export function go(tab) {
  handler(tab);
}
