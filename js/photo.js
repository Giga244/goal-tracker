// Makes a photo small before it is sent to the AI, so each request is quick and cheap.
// A phone photo is about 4000 pixels wide; 1024 is plenty to recognise food.
// The photo is never saved: it only lives in memory until the answer comes back.

const MAX_SIDE = 1024;
const QUALITY = 0.8;

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('This file is not a photo the app can read.'));
    img.src = url;
  });
}

// The size a photo is shrunk to: the longer side becomes at most "maxSide", the shape stays.
export function shrunkSize(width, height, maxSide = MAX_SIDE) {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

// Returns { base64, preview, width, height }.
//   base64:  the small photo as text, ready to send
//   preview: the same small photo as an address an <img> can show
export async function shrinkPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const { width, height } = shrunkSize(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d').drawImage(img, 0, 0, width, height);
    const preview = canvas.toDataURL('image/jpeg', QUALITY);
    return { base64: preview.slice(preview.indexOf(',') + 1), preview, width, height };
  } finally {
    URL.revokeObjectURL(url);
  }
}
