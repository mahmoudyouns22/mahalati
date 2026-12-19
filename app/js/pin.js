// The four-digit lock. Only a scrambled form of the code is kept. It keeps curious people out of
// an unlocked phone. It is not a vault, so the real protection stays the phone's own lock.

const hex = (buffer) => Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');
const bytes = (text) => new TextEncoder().encode(text);

async function scramble(code, salt) {
  const key = await crypto.subtle.importKey('raw', bytes(code), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(salt), iterations: 250000 }, key, 256));
}

export async function makePin(code) {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)).buffer);
  return { salt, hash: await scramble(code, salt) };
}

export const pinMatches = async (code, pin) => (await scramble(code, pin.salt)) === pin.hash;

/** Seconds to wait after this many wrong codes in a row. */
export const waitAfter = (wrong) => (wrong < 5 ? 0 : Math.min(600, 30 * 2 ** (wrong - 5)));
