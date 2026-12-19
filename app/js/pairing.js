// The code one connected device shows so another can join: which repository, and the key to it.

const PREFIX = 'mahalati';

export const writePairing = ({ owner, repo, token }) => `${PREFIX}:${owner}/${repo}:${token}`;

export function readPairing(text) {
  const found = String(text ?? '').trim().match(/^mahalati:([\w.-]+)\/([\w.-]+):(\S+)$/);
  return found && { owner: found[1], repo: found[2], token: found[3] };
}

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
