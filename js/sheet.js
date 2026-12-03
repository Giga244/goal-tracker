// A panel that slides up from the bottom of the screen (used for forms and guides).

let onCloseCallback = null;

export function isSheetOpen() {
  return document.getElementById('sheet-root').classList.contains('open');
}

// Shows the panel and returns its element so the caller can wire up buttons.
export function openSheet(html, { onClose } = {}) {
  const root = document.getElementById('sheet-root');
  root.innerHTML = `<div class="backdrop" data-close></div><div class="sheet" role="dialog" aria-modal="true">${html}</div>`;
  root.classList.add('open');
  document.body.classList.add('sheet-open');
  onCloseCallback = onClose || null;
  root.querySelectorAll('[data-close]').forEach((el) => el.addEventListener('click', closeSheet));
  return root.querySelector('.sheet');
}

export function closeSheet() {
  const root = document.getElementById('sheet-root');
  if (!root.classList.contains('open')) return;
  root.classList.remove('open');
  root.innerHTML = '';
  document.body.classList.remove('sheet-open');
  const cb = onCloseCallback;
  onCloseCallback = null;
  if (cb) cb();
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeSheet();
});
