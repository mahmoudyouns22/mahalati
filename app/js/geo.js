// Map positions are { lat, lng }, rounded to about a metre.

import { latinDigits } from './format.js';

const round = (n) => Math.round(n * 1e5) / 1e5;

export function place(lat, lng) {
  lat = Number(lat);
  lng = Number(lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 85 || Math.abs(lng) > 180) return null;
  if (lat === 0 && lng === 0) return null;
  return { lat: round(lat), lng: round(lng) };
}

/**
 * Finds a position in pasted text: "33.31, 44.36" or a full Google Maps link.
 * In a link, !3d…!4d… is the place itself and @… is only where the map was looking.
 */
export function readPlace(text) {
  let t = latinDigits(text).trim();
  try { t = decodeURIComponent(t); } catch { /* a stray % is fine, use the text as it is */ }
  const n = '(-?\\d{1,3}(?:\\.\\d+)?)';
  const patterns = [
    new RegExp(`!3d${n}!4d${n}`),
    new RegExp(`[?&](?:q|query|ll|destination|daddr)=(?:loc:)?${n},\\s*${n}`),
    new RegExp(`@${n},${n}`),
    new RegExp(`^${n}\\s*[,،\\s]\\s*${n}$`),
  ];
  for (const pattern of patterns) {
    const found = t.match(pattern);
    if (found) return place(found[1], found[2]);
  }
  return null;
}

export const directionsLink = ({ lat, lng }) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
