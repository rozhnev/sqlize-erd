// Text width for layout. Browser: canvas measureText (cached). Node / no canvas: per-character
// estimate, good enough for tests and the future CLI.

export const FONT_FAMILY = 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

/** @returns {(text: string, size: number, bold?: boolean) => number} */
export function createMeasure() {
  const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  const ctx = canvas && canvas.getContext ? canvas.getContext('2d') : null;
  const cache = new Map();
  return (text, size, bold = false) => {
    const key = `${bold ? 'b' : ''}${size}|${text}`;
    let w = cache.get(key);
    if (w === undefined) {
      if (ctx) {
        ctx.font = `${bold ? 'bold ' : ''}${size}px ${FONT_FAMILY}`;
        w = ctx.measureText(text).width;
      } else {
        w = estimate(text, size, bold);
      }
      cache.set(key, w);
    }
    return w;
  };
}

/** Rough width: narrow / normal / wide / CJK classes, in em. */
export function estimate(text, size, bold = false) {
  let em = 0;
  for (const ch of text) {
    if (/[iljtf.,:;'|!() ]/.test(ch)) em += 0.3;
    else if (/[mwMW@]/.test(ch)) em += 0.85;
    else if (/[A-Z0-9_]/.test(ch)) em += 0.65;
    else if (ch.codePointAt(0) > 0x2e80) em += 1;
    else em += 0.55;
  }
  return em * size * (bold ? 1.06 : 1);
}
