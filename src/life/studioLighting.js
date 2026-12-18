/**
 * TreeGen Studio mesh lighting (editor/studio.js).
 * Daylight / Sunset / Dark keep the tree readable — Dark only darkens the
 * backdrop; it does not kill key / sky / rim the way a naive night dim does.
 *
 * Defaults from Studio: power 3.55, sky 1.88, bounce 0.86, rim 1.05, angle -48°.
 */

export const STUDIO_DAYLIGHT = {
  id: 'daylight',
  label: '日光',
  warm: false,
  angle: -48,
  elevation: 48,
  power: 3.55,
  sky: 1.88,
  bounce: 0.86,
  rimPower: 1.05,
  sunColor: '#fff0d7',
  hemiSky: '#e1efff',
  hemiGround: '#ffdeb0',
  rimColor: '#c5e2ff',
  exposure: 0.94,
}

export const STUDIO_SUNSET = {
  id: 'sunset',
  label: '日落',
  warm: true,
  angle: -28,
  elevation: 14,
  power: 3.2,
  sky: 1.65,
  bounce: 0.95,
  rimPower: 1.1,
  sunColor: '#ffbb79',
  hemiSky: '#ffe2dc',
  hemiGround: '#fcb788',
  rimColor: '#ffdbad',
  exposure: 0.98,
}

/** Studio「暗处」: dark stage, full sculpting light still on the tree. */
export const STUDIO_DARK = {
  id: 'dark',
  label: '暗处',
  warm: false,
  angle: -48,
  elevation: 42,
  power: 3.35,
  sky: 1.9,
  bounce: 0.86,
  rimPower: 1.05,
  sunColor: '#e8eef8',
  hemiSky: '#d5e4f5',
  hemiGround: '#e8d4b4',
  rimColor: '#c5e2ff',
  exposure: 0.92,
}

function lerp(a, b, t) {
  return a + (b - a) * t
}

function lerpHex(a, b, t) {
  const ca = parseInt(String(a).replace('#', ''), 16)
  const cb = parseInt(String(b).replace('#', ''), 16)
  const ar = (ca >> 16) & 255
  const ag = (ca >> 8) & 255
  const ab = ca & 255
  const br = (cb >> 16) & 255
  const bg = (cb >> 8) & 255
  const bb = cb & 255
  const r = Math.round(lerp(ar, br, t))
  const g = Math.round(lerp(ag, bg, t))
  const bl = Math.round(lerp(ab, bb, t))
  return `#${((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1)}`
}

const NUM = ['angle', 'elevation', 'power', 'sky', 'bounce', 'rimPower', 'exposure']
const COL = ['sunColor', 'hemiSky', 'hemiGround', 'rimColor']

export function mixStudio(a, b, t) {
  const out = { ...a, id: t < 0.5 ? a.id : b.id, warm: t < 0.5 ? a.warm : b.warm }
  for (const k of NUM) out[k] = lerp(a[k], b[k], t)
  for (const k of COL) out[k] = lerpHex(a[k], b[k], t)
  return out
}

/**
 * Map a day-phase 0→1 onto Studio Daylight → Sunset → Dark,
 * matching 白天 / 黄昏 / 黑夜.
 */
export function studioForDayPhase(phase) {
  const p = ((phase % 1) + 1) % 1
  if (p < 0.18) {
    // Dawn rises out of Dark toward Daylight.
    const u = p / 0.18
    return { studio: mixStudio(STUDIO_DARK, STUDIO_DAYLIGHT, u), night: 1 - u, label: '清晨' }
  }
  if (p < 0.36) {
    return { studio: { ...STUDIO_DAYLIGHT }, night: 0, label: '正午' }
  }
  if (p < 0.48) {
    return { studio: { ...STUDIO_DAYLIGHT }, night: 0, label: '下午' }
  }
  if (p < 0.68) {
    const u = (p - 0.48) / 0.2
    return { studio: mixStudio(STUDIO_DAYLIGHT, STUDIO_SUNSET, u), night: u * 0.25, label: '黄昏' }
  }
  const u = (p - 0.68) / 0.32
  return {
    studio: mixStudio(STUDIO_SUNSET, STUDIO_DARK, Math.min(1, u * 1.15)),
    night: Math.min(1, 0.35 + u * 0.9),
    label: '夜晚',
  }
}
