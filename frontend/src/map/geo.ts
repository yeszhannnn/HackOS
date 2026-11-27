/** Owner: 3D/VFX. Geographic constants, presets and small geo helpers for the Oskemen twin. */
import { Cartesian3, Color, Math as CMath, Transforms, Matrix4 } from 'cesium'
import type { LonLat, Tone } from '@/types/contracts'
import { TONE } from '@/ui/tokens'

export const OSKEMEN = { lon: 82.615, lat: 49.952 }
/** Bounding box of the city layer [w, s, e, n] (also the terrain height grid extent). */
export const CITY_BBOX: [number, number, number, number] = [82.44, 49.86, 82.86, 50.06]

/** Camera presets: target point + heading/pitch (deg) + range (m). */
export interface Shot {
  lon: number
  lat: number
  h?: number
  heading: number
  pitch: number
  range: number
}
export const SHOTS: Record<string, Shot> = {
  globe: { lon: 70, lat: 42, heading: 0, pitch: -90, range: 2.2e7 },
  kazakhstan: { lon: 67.2, lat: 46.2, heading: 0, pitch: -72, range: 4.6e6 },
  oskemen: { lon: 82.615, lat: 49.952, heading: -28, pitch: -36, range: 15500 },
  center: { lon: 82.612, lat: 49.955, heading: -20, pitch: -40, range: 5200 },
  industrial: { lon: 82.625, lat: 49.987, heading: 200, pitch: -38, range: 6200 },
  rivers: { lon: 82.62, lat: 49.945, heading: -60, pitch: -42, range: 9000 },
}

/** Named zones (rough polygons, used for build placement / highlight by name). */
export const ZONES: Record<string, { center: LonLat; polygon: LonLat[] }> = {
  industrial: {
    center: [82.625, 49.988],
    polygon: [[82.592, 49.98], [82.645, 49.978], [82.66, 49.992], [82.63, 50.002], [82.595, 49.996]],
  },
  center: {
    center: [82.608, 49.955],
    polygon: [[82.585, 49.945], [82.625, 49.944], [82.632, 49.965], [82.595, 49.972], [82.578, 49.958]],
  },
  left_bank: {
    center: [82.615, 49.915],
    polygon: [[82.59, 49.9], [82.64, 49.9], [82.645, 49.93], [82.6, 49.935]],
  },
  sogra: {
    center: [82.765, 50.035],
    polygon: [[82.74, 50.028], [82.79, 50.028], [82.79, 50.042], [82.74, 50.042]],
  },
}

/** River centrelines traced from satellite imagery (approximate, for visual flood fallback / framing). */
export const RIVERS: Record<'irtysh' | 'ulba', LonLat[]> = {
  irtysh: [
    [82.84, 49.872], [82.8, 49.884], [82.76, 49.897], [82.735, 49.903], [82.72, 49.905],
    [82.704, 49.893], [82.687, 49.897], [82.677, 49.901], [82.67, 49.917], [82.666, 49.93],
    [82.659, 49.938], [82.649, 49.945], [82.639, 49.947], [82.629, 49.943], [82.622, 49.941],
    [82.611, 49.941], [82.598, 49.943], [82.587, 49.948], [82.577, 49.954], [82.567, 49.963],
    [82.556, 49.972], [82.55, 49.98], [82.538, 49.989], [82.524, 49.998], [82.514, 50.004],
    [82.498, 50.009], [82.47, 50.023], [82.457, 50.036],
  ],
  ulba: [
    [82.711, 50.016], [82.69, 50.0], [82.67, 49.99], [82.649, 49.982], [82.635, 49.978],
    [82.629, 49.969], [82.632, 49.958], [82.629, 49.947], [82.623, 49.941],
  ],
}

/** Approximate locations of the main stationary emission sources (industrial sites / CHP). */
export const EMITTERS: { name: string; lon: number; lat: number; stackH: number }[] = [
  { name: 'Металлургический комплекс', lon: 82.612, lat: 49.99, stackH: 120 },
  { name: 'Промзона (север)', lon: 82.632, lat: 49.986, stackH: 90 },
  { name: 'ТЭЦ', lon: 82.598, lat: 49.982, stackH: 150 },
  { name: 'Согринская ТЭЦ', lon: 82.762, lat: 50.034, stackH: 110 },
]

/** Contract tones on the map follow the UI: problems/data = ink, solutions/system = green. */
export const TONE_HEX: Record<Tone, string> = TONE
export const toneColor = (t: Tone | undefined, alpha = 1) => Color.fromCssColorString(TONE_HEX[t ?? 'data']).withAlpha(alpha)
/** Is this tone a "solution / made by the system" tone (green) rather than a problem/data tone (ink)? */
export const isGreenTone = (t: Tone | undefined) => t === 'success' || t === 'ai'
export const severityTone = (s: number): Tone => (s >= 70 ? 'danger' : s >= 40 ? 'warning' : 'data')

const R = 6378137
/** Offset a lon/lat by metres east/north. */
export function offset(lon: number, lat: number, east: number, north: number): LonLat {
  return [lon + CMath.toDegrees(east / (R * Math.cos(CMath.toRadians(lat)))), lat + CMath.toDegrees(north / R)]
}
/** Local metres (east, north) of b relative to a. */
export function localMeters(a: LonLat, b: LonLat): [number, number] {
  const e = CMath.toRadians(b[0] - a[0]) * R * Math.cos(CMath.toRadians(a[1]))
  const n = CMath.toRadians(b[1] - a[1]) * R
  return [e, n]
}
export function distanceM(a: LonLat, b: LonLat) {
  const [e, n] = localMeters(a, b)
  return Math.hypot(e, n)
}
export function enu(lon: number, lat: number, h: number, result?: Matrix4) {
  return Transforms.eastNorthUpToFixedFrame(Cartesian3.fromDegrees(lon, lat, h), undefined, result)
}
export function centroid(poly: LonLat[]): LonLat {
  let x = 0
  let y = 0
  for (const p of poly) {
    x += p[0]
    y += p[1]
  }
  return [x / poly.length, y / poly.length]
}
export function pointInPolygon(p: LonLat, poly: LonLat[]) {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]
    const [xj, yj] = poly[j]
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}
/** Distance (m) from p to a polyline. */
export function distToPolyline(p: LonLat, line: LonLat[]) {
  let best = Infinity
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, ay] = localMeters(p, line[i])
    const [bx, by] = localMeters(p, line[i + 1])
    const dx = bx - ax
    const dy = by - ay
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)))
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy))
  }
  return best
}
/** Insert points so that no segment is longer than `step` metres. */
export function densify(line: LonLat[], step = 80): LonLat[] {
  const out: LonLat[] = []
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i]
    const b = line[i + 1]
    const n = Math.max(1, Math.ceil(distanceM(a, b) / step))
    for (let k = 0; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n])
  }
  if (line.length) out.push(line[line.length - 1])
  return out
}
export function lineLength(line: LonLat[]) {
  let l = 0
  for (let i = 0; i < line.length - 1; i++) l += distanceM(line[i], line[i + 1])
  return l
}
/** Buffer a polyline into a closed polygon of half-width w metres (simple offset, good for gentle curves). */
export function bufferLine(line: LonLat[], w: number): LonLat[] {
  const left: LonLat[] = []
  const right: LonLat[] = []
  for (let i = 0; i < line.length; i++) {
    const a = line[Math.max(0, i - 1)]
    const b = line[Math.min(line.length - 1, i + 1)]
    const [dx, dy] = localMeters(a, b)
    const len = Math.hypot(dx, dy) || 1
    const nx = -dy / len
    const ny = dx / len
    left.push(offset(line[i][0], line[i][1], nx * w, ny * w))
    right.push(offset(line[i][0], line[i][1], -nx * w, -ny * w))
  }
  return [...left, ...right.reverse()]
}
/** Douglas–Peucker-free cheap ring simplification: keeps at most `max` points. */
export function thinRing(ring: LonLat[], max = 300): LonLat[] {
  if (ring.length <= max) return ring
  const step = ring.length / max
  const out: LonLat[] = []
  for (let i = 0; i < ring.length; i += step) out.push(ring[Math.floor(i)])
  return out
}
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
export const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3)
export const easeOutBack = (t: number) => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2)
export const clamp01 = (t: number) => Math.max(0, Math.min(1, t))
