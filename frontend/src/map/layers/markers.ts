/** Owner: 3D/VFX. Problem markers: pulsing ground rings + floating glass icon nodes on thin glowing data lines. */
import {
  BillboardCollection,
  Cartesian2,
  Cartesian3,
  Color,
  DistanceDisplayCondition,
  EllipseGeometry,
  GeometryInstance,
  GroundPrimitive,
  LabelCollection,
  LabelStyle,
  Material,
  MaterialAppearance,
  NearFarScalar,
  PolylineCollection,
  VerticalOrigin,
  type Billboard,
} from 'cesium'
import type { ProblemCard } from '@/types/contracts'
import { core } from '../core'
import { TONE_HEX, severityTone, toneColor } from '../geo'
import { groundHeight } from '../ground'
import { DOMAIN_ICON, nodeIcon } from '../icons'
import { pulseRingMaterial } from '../materials'

interface M {
  slug: string
  bb: Billboard
  ringMat: Material
  ring: GroundPrimitive
  stop: () => void
  phase: number
}
const st: { markers: M[]; bbs: BillboardCollection | null; lines: PolylineCollection | null; labels: LabelCollection | null; tick?: () => void; selected: string | null; hover: string | null; visible: boolean } = {
  markers: [],
  bbs: null,
  lines: null,
  labels: null,
  selected: null,
  hover: null,
  visible: true,
}

export function clearMarkers() {
  for (const m of st.markers) {
    m.stop()
    core.scene.groundPrimitives.remove(m.ring)
  }
  st.markers = []
  for (const c of [st.bbs, st.lines, st.labels]) if (c) core.scene.primitives.remove(c)
  st.bbs = st.lines = st.labels = null
  st.tick?.()
}

export function setMarkers(problems: ProblemCard[]) {
  clearMarkers()
  if (!core.alive || !problems.length) return
  const bbs = core.scene.primitives.add(new BillboardCollection({ scene: core.scene }))
  const lines = core.scene.primitives.add(new PolylineCollection())
  const labels = core.scene.primitives.add(new LabelCollection({ scene: core.scene }))
  st.bbs = bbs
  st.lines = lines
  st.labels = labels
  const far = new DistanceDisplayCondition(0, 140000)
  problems.forEach((p, i) => {
    const tone = severityTone(p.severity)
    const hex = TONE_HEX[tone]
    const { lon, lat } = p.location
    const g = groundHeight(lon, lat)
    const nodeH = 260 + (i % 3) * 70
    const top = Cartesian3.fromDegrees(lon, lat, g + nodeH)
    const bb = bbs.add({
      position: top,
      image: nodeIcon(DOMAIN_ICON[p.domain] ?? DOMAIN_ICON.ecology, hex, { key: p.domain }),
      width: 64,
      height: 64,
      id: { kind: 'problem', slug: p.slug },
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
      distanceDisplayCondition: far,
      scaleByDistance: new NearFarScalar(2000, 1.15, 60000, 0.6),
    })
    labels.add({
      position: top,
      text: p.title,
      font: '600 15px "Inter Variable", Inter, sans-serif',
      fillColor: Color.fromCssColorString('#e3edf0'),
      outlineColor: Color.fromCssColorString('#03070a'),
      outlineWidth: 3,
      style: LabelStyle.FILL_AND_OUTLINE,
      showBackground: true,
      backgroundColor: Color.fromCssColorString('#060d12').withAlpha(0.72),
      backgroundPadding: new Cartesian2(10, 6),
      pixelOffset: new Cartesian2(0, 44),
      verticalOrigin: VerticalOrigin.TOP,
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
      distanceDisplayCondition: new DistanceDisplayCondition(0, 30000),
      scaleByDistance: new NearFarScalar(2000, 1, 30000, 0.75),
      id: { kind: 'problem', slug: p.slug },
    })
    lines.add({
      positions: [Cartesian3.fromDegrees(lon, lat, g), top],
      width: 3,
      material: Material.fromType('PolylineGlow', { color: toneColor(tone, 0.9), glowPower: 0.3, taperPower: 0.6 }),
      distanceDisplayCondition: far,
      id: { kind: 'problem', slug: p.slug },
    })
    const ringMat = pulseRingMaterial(toneColor(tone, 0.85), 0.35 + (i % 4) * 0.04)
    const r = 350 + p.severity * 5
    const ring = new GroundPrimitive({
      geometryInstances: new GeometryInstance({
        geometry: new EllipseGeometry({ center: Cartesian3.fromDegrees(lon, lat), semiMajorAxis: r, semiMinorAxis: r, vertexFormat: MaterialAppearance.MaterialSupport.TEXTURED.vertexFormat }),
        id: { kind: 'problem', slug: p.slug },
      }),
      appearance: new MaterialAppearance({ material: ringMat }),
    })
    core.scene.groundPrimitives.add(ring)
    st.markers.push({ slug: p.slug, bb, ringMat, ring, stop: core.animate(ringMat), phase: i * 1.3 })
  })
  applyVisible()
  st.tick = core.tick((_dt, t) => {
    for (const m of st.markers) {
      const sel = m.slug === st.selected
      const hov = m.slug === st.hover
      const target = sel ? 1.35 : hov ? 1.18 : 1
      m.bb.scale += (target - m.bb.scale) * 0.15
      m.bb.pixelOffset = new Cartesian2(0, Math.sin(t * 1.4 + m.phase) * 4)
      m.ringMat.uniforms.boost = sel ? 1.7 : 1
    }
  })
}

export function setSelected(slug: string | null) {
  st.selected = slug
  core.request()
}
export function setHover(slug: string | null) {
  st.hover = slug
}
function applyVisible() {
  for (const c of [st.bbs, st.lines, st.labels]) if (c) c.show = st.visible
  for (const m of st.markers) m.ring.show = st.visible
}
export function setMarkersVisible(v: boolean) {
  st.visible = v
  applyVisible()
}
