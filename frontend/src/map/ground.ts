/** Owner: 3D/VFX. Cached terrain height grid over the city, so primitives can sit on the ground without per-frame clamping. */
import { Cartographic, CustomHeightmapTerrainProvider, GeographicTilingScheme, Math as CesiumMath, Rectangle, sampleTerrain, type TerrainProvider } from 'cesium'
import { CITY_BBOX, GRID_WIDTH as NX, GRID_HEIGHT as NY } from './cityAssets'

const FALLBACK = 300 // m, Oskemen basin floor (approx.)

let grid: Float32Array | null = null

/** Build terrain tiles from the same bundled heights used to place the buildings. */
export function cityTerrain(elevation: Float32Array): TerrainProvider {
  grid = elevation
  const size = 33
  const flat = new Float32Array(size * size)
  const tilingScheme = new GeographicTilingScheme()
  const coverage = Rectangle.fromDegrees(...CITY_BBOX)
  const [west, south, east, north] = CITY_BBOX
  return new CustomHeightmapTerrainProvider({
    width: size,
    height: size,
    tilingScheme,
    credit: 'Terrain: Mapzen/AWS Terrain Tiles',
    callback(x, y, level) {
      const tile = tilingScheme.tileXYToRectangle(x, y, level)
      if (!Rectangle.simpleIntersection(tile, coverage)) return flat
      const heights = new Float32Array(size * size)
      const minLon = CesiumMath.toDegrees(tile.west)
      const maxLat = CesiumMath.toDegrees(tile.north)
      const dx = CesiumMath.toDegrees(tile.width) / (size - 1)
      const dy = CesiumMath.toDegrees(tile.height) / (size - 1)
      for (let row = 0; row < size; row++) {
        const lat = maxLat - row * dy
        for (let col = 0; col < size; col++) {
          const lon = minLon + col * dx
          const edge = Math.min(lon - west, east - lon, lat - south, north - lat)
          // Blend the edge into the surrounding ellipsoid rather than creating a cliff.
          if (edge > 0) heights[row * size + col] = groundHeight(lon, lat) * Math.min(1, edge / .012)
        }
      }
      return heights
    },
  })
}
export async function sampleGround(provider: TerrainProvider, level = 12) {
  const [w, s, e, n] = CITY_BBOX
  const pts: Cartographic[] = []
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NX; i++) pts.push(Cartographic.fromDegrees(w + ((e - w) * i) / (NX - 1), s + ((n - s) * j) / (NY - 1)))
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const res = await Promise.race([
      sampleTerrain(provider, level, pts),
      new Promise<null>((r) => { timer = setTimeout(() => r(null), 4000) }),
    ])
    if (!res) return false
    const g = new Float32Array(NX * NY)
    let valid = 0
    for (let k = 0; k < res.length; k++) {
      const h = res[k].height
      const hasHeight = Number.isFinite(h) && h > -500
      g[k] = hasHeight ? h : FALLBACK
      if (hasHeight) valid++
    }
    if (valid === 0) return false
    grid = g
    return true
  } catch (err) {
    console.warn('[map] terrain sampling failed, using flat ground', err)
    return false
  } finally {
    clearTimeout(timer)
  }
}

/** Bilinear terrain height (m above ellipsoid as the active terrain reports it). */
export function groundHeight(lon: number, lat: number): number {
  if (!grid) return FALLBACK
  const [w, s, e, n] = CITY_BBOX
  const fx = ((lon - w) / (e - w)) * (NX - 1)
  const fy = ((lat - s) / (n - s)) * (NY - 1)
  if (fx < 0 || fy < 0 || fx > NX - 1 || fy > NY - 1) return grid[Math.round(NY / 2) * NX + Math.round(NX / 2)]
  const i = Math.min(NX - 2, Math.floor(fx))
  const j = Math.min(NY - 2, Math.floor(fy))
  const tx = fx - i
  const ty = fy - j
  const a = grid[j * NX + i]
  const b = grid[j * NX + i + 1]
  const c = grid[(j + 1) * NX + i]
  const d = grid[(j + 1) * NX + i + 1]
  return a * (1 - tx) * (1 - ty) + b * tx * (1 - ty) + c * (1 - tx) * ty + d * tx * ty
}

/** Lowest height along a set of points (e.g. river level). */
export function minGround(points: [number, number][]) {
  let m = Infinity
  for (const p of points) m = Math.min(m, groundHeight(p[0], p[1]))
  return Number.isFinite(m) ? m : FALLBACK
}
