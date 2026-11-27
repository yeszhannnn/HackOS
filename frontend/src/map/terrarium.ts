import { CustomHeightmapTerrainProvider, WebMercatorTilingScheme, Credit } from 'cesium'

// No-key terrain: AWS Terrain Tiles (Terrarium PNG, 256px, WebMercator). h = R*256 + G + B/256 - 32768
// Levels above MAX are up-sampled from the MAX-level tile (otherwise Cesium would get flat 0 m tiles → "pits").
const SIZE = 65
const MAX = 14
const canvas = document.createElement('canvas')
canvas.width = canvas.height = 256
const ctx = canvas.getContext('2d', { willReadFrequently: true })!

const cache = new Map<string, Promise<Float32Array>>()
function decoded(level: number, x: number, y: number): Promise<Float32Array> {
  const k = `${level}/${x}/${y}`
  let p = cache.get(k)
  if (!p) {
    p = (async () => {
      const res = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${level}/${x}/${y}.png`)
      if (!res.ok) throw new Error(`terrarium ${k}: ${res.status}`)
      const img = await createImageBitmap(await res.blob())
      ctx.drawImage(img, 0, 0)
      img.close()
      const d = ctx.getImageData(0, 0, 256, 256).data
      const out = new Float32Array(256 * 256)
      for (let i = 0; i < 256 * 256; i++) out[i] = d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768
      return out
    })()
    cache.set(k, p)
    p.catch(() => cache.delete(k))
    if (cache.size > 96) cache.delete(cache.keys().next().value as string)
  }
  return p
}

export function terrariumTerrain() {
  return new CustomHeightmapTerrainProvider({
    width: SIZE,
    height: SIZE,
    tilingScheme: new WebMercatorTilingScheme(),
    credit: new Credit('Terrain: Mapzen/AWS Terrain Tiles'),
    callback: async (x, y, level) => {
      const L = Math.min(level, MAX)
      const k = level - L
      const px = x >> k
      const py = y >> k
      const span = 256 / (1 << k) // source pixels covered by this tile
      const ox = (x - (px << k)) * span
      const oy = (y - (py << k)) * span
      const src = await decoded(L, px, py)
      const out = new Float32Array(SIZE * SIZE)
      for (let j = 0; j < SIZE; j++)
        for (let i = 0; i < SIZE; i++) {
          const fx = Math.min(255, ox + (i / (SIZE - 1)) * span)
          const fy = Math.min(255, oy + (j / (SIZE - 1)) * span)
          const x0 = Math.floor(fx)
          const y0 = Math.floor(fy)
          const x1 = Math.min(255, x0 + 1)
          const y1 = Math.min(255, y0 + 1)
          const tx = fx - x0
          const ty = fy - y0
          out[j * SIZE + i] =
            src[y0 * 256 + x0] * (1 - tx) * (1 - ty) + src[y0 * 256 + x1] * tx * (1 - ty) + src[y1 * 256 + x0] * (1 - tx) * ty + src[y1 * 256 + x1] * tx * ty
        }
      return out
    },
  })
}
