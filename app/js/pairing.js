// What activates a device: where its data is kept, and the key to it. It travels as a link, which
// activates the device it is opened on, and as the same link in a QR code.

export const JOIN = '#/join/';

const pack = (text) => btoa(text).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const unpack = (text) => { try { return atob(text.replaceAll('-', '+').replaceAll('_', '/')); } catch { return ''; } };

/** The app's own address with the code packed into it. What follows the # is never sent to any server. */
export const inviteLink = ({ owner, repo, token }, app = new URL('./', location.href).href) => `${app}${JOIN}${pack(`${owner}/${repo}:${token}`)}`;

/**
 * Reads whatever was pasted or photographed: the link, alone or inside a whole message, or a bare key.
 * A key alone opens `usual`, the place this copy of the app keeps its data.
 */
export function readCode(text, usual) {
  const typed = String(text ?? '').trim();
  const packed = typed.match(/#\/join\/([\w-]+)/)?.[1];
  const found = (packed ? unpack(packed) : typed).match(/^(?:mahalati:)?([\w.-]+)\/([\w.-]+)[:\s]\s*([\w-]+)$/);
  if (found) return { owner: found[1], repo: found[2], token: found[3] };
  return usual && !packed && /^[\w-]+$/.test(typed) ? { owner: usual.owner, repo: usual.repo, token: typed } : null;
}

export const samePlace = (a, b) => `${a.owner}/${a.repo}`.toLowerCase() === `${b.owner}/${b.repo}`.toLowerCase();

export async function qrSvg(text) {
  const { default: qrcode } = await import('../vendor/qr.js');
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 16, scalable: true });
}

/** Reads a photographed code. Phones take huge pictures, so a few sizes are tried. */
export async function readQrPhoto(file) {
  const { default: jsQR } = await import('../vendor/jsqr.js');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    for (const longest of [900, 1400, 600, 2000]) {
      const scale = Math.min(1, longest / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(image.naturalWidth * scale);
      canvas.height = Math.round(image.naturalHeight * scale);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(pixels.data, canvas.width, canvas.height);
      if (code?.data) return code.data;
    }
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}
