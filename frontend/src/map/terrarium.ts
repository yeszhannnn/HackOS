import { CustomHeightmapTerrainProvider, WebMercatorTilingScheme, Credit } from 'cesium'

// No-key terrain: AWS Terrain Tiles (Terrarium PNG, 256px, WebMercator). h = R*256 + G + B/256 - 32768
const SIZE = 65
const canvas = document.createElement('canvas')
canvas.width = canvas.height = 256
const ctx = canvas.getContext('2d', { willReadFrequently: true })!

export function terrariumTerrain() {
  return new CustomHeightmapTerrainProvider({
    width: SIZE, height: SIZE,
    tilingScheme: new WebMercatorTilingScheme(),
    credit: new Credit('Terrain: Mapzen/AWS Terrain Tiles'),
    callback: async (x, y, level) => {
      if (level > 14) return new Float32Array(SIZE * SIZE)
      const res = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${level}/${x}/${y}.png`)
      const img = await createImageBitmap(await res.blob())
      ctx.drawImage(img, 0, 0)
      const d = ctx.getImageData(0, 0, 256, 256).data
      const out = new Float32Array(SIZE * SIZE)
      for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
        const px = Math.min(255, Math.round((i / (SIZE - 1)) * 255))
        const py = Math.min(255, Math.round((j / (SIZE - 1)) * 255))
        const k = (py * 256 + px) * 4
        out[j * SIZE + i] = d[k] * 256 + d[k + 1] + d[k + 2] / 256 - 32768
      }
      return out
    },
  })
}
