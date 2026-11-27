/** Owner: 3D/VFX. Problem markers: calm white discs on a hairline stem; label pill only for the hovered / selected one. */
import {
  BillboardCollection,
  Cartesian2,
  Cartesian3,
  Color,
  DistanceDisplayCondition,
  Material,
  NearFarScalar,
  PolylineCollection,
  type Billboard,
} from 'cesium'
import type { ProblemCard } from '@/types/contracts'
import { C } from '@/ui/tokens'
import { core } from '../core'
import { groundHeight } from '../ground'
import { DOMAIN_ICON, MARKER_PX, markerIcon, type MarkerState } from '../icons'
import { addOverlay, removeOverlay } from '../overlay'

interface M {
  p: ProblemCard
  bb: Billboard
  top: Cartesian3
  state: MarkerState
  lift: number
}
const st: {
  markers: M[]
  bbs: BillboardCollection | null
  lines: PolylineCollection | null
  selected: string | null
  hover: string | null
  visible: boolean
} = { markers: [], bbs: null, lines: null, selected: null, hover: null, visible: true }

const FAR = 140000
const LIFT = 2 // px hover lift
/** gap between the anchor (disc centre) and the label pill: half the disc + 8px */
const LABEL_GAP = 18 + 8

export function clearMarkers() {
  for (const c of [st.bbs, st.lines]) if (c) core.scene.primitives.remove(c)
  st.bbs = st.lines = null
  st.markers = []
  removeOverlay('mk-selected')
  removeOverlay('mk-hover')
}

export function setMarkers(problems: ProblemCard[]) {
  clearMarkers()
  if (!core.alive || !problems.length) return
  const bbs = core.scene.primitives.add(new BillboardCollection({ scene: core.scene }))
  const lines = core.scene.primitives.add(new PolylineCollection())
  st.bbs = bbs
  st.lines = lines
  const far = new DistanceDisplayCondition(0, FAR)
  const stemColor = Color.fromCssColorString(C.card).withAlpha(0.85)
  problems.forEach((p, i) => {
    const { lon, lat } = p.location
    const g = groundHeight(lon, lat)
    const top = Cartesian3.fromDegrees(lon, lat, g + 140 + (i % 3) * 40)
    const bb = bbs.add({
      position: top,
      image: markerIcon(DOMAIN_ICON[p.domain] ?? DOMAIN_ICON.ecology, 'rest', p.domain),
      width: MARKER_PX,
      height: MARKER_PX,
      // the disc is drawn 2px above the image centre (room for the shadow): keep its centre on the anchor
      pixelOffset: new Cartesian2(0, 2),
      id: { kind: 'problem', slug: p.slug },
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
      distanceDisplayCondition: far,
      scaleByDistance: new NearFarScalar(3000, 1, 80000, 0.78),
    })
    lines.add({
      positions: [Cartesian3.fromDegrees(lon, lat, g), top],
      width: 1.5,
      // one material per polyline: the collection destroys each line's material on removal
      material: Material.fromType('Color', { color: stemColor }),
      distanceDisplayCondition: far,
      id: { kind: 'problem', slug: p.slug },
    })
    st.markers.push({ p, bb, top, state: 'rest', lift: 0 })
  })
  applyVisible()
  refresh()
}

/** Bring images, lift and label pills in line with hover / selection. */
function refresh() {
  const moving: M[] = []
  for (const m of st.markers) {
    const sel = m.p.slug === st.selected
    const hov = m.p.slug === st.hover
    const state: MarkerState = sel ? 'selected' : hov ? 'hover' : 'rest'
    if (state !== m.state) {
      m.state = state
      m.bb.image = markerIcon(DOMAIN_ICON[m.p.domain] ?? DOMAIN_ICON.ecology, state, m.p.domain)
      // selected / hovered disc renders in front of its neighbours
      m.bb.eyeOffset = new Cartesian3(0, 0, sel ? -80 : hov ? -40 : 0)
    }
    const want = hov || sel ? LIFT : 0
    if (want !== m.lift) moving.push(m)
  }
  if (moving.length) {
    const from = moving.map((m) => m.lift)
    core.tween(0.15, (k) => {
      const e = 1 - Math.pow(1 - k, 3)
      moving.forEach((m, i) => {
        const to = m.p.slug === st.hover || m.p.slug === st.selected ? LIFT : 0
        m.lift = from[i] + (to - from[i]) * e
        m.bb.pixelOffset = new Cartesian2(0, 2 - m.lift)
      })
    })
  }
  label('mk-selected', st.selected)
  label('mk-hover', st.hover && st.hover !== st.selected ? st.hover : null)
  core.request()
}

function label(id: string, slug: string | null) {
  const m = slug ? st.markers.find((x) => x.p.slug === slug) : undefined
  if (!m || !st.visible) return removeOverlay(id)
  addOverlay({ id, kind: 'label', pos: m.top, title: m.p.title, tone: 'danger', group: 'markers', gap: LABEL_GAP, strong: true, maxDist: FAR })
}

export function setSelected(slug: string | null) {
  if (st.selected === slug) return
  st.selected = slug
  refresh()
}
export function setHover(slug: string | null) {
  if (st.hover === slug) return
  st.hover = slug
  refresh()
}
function applyVisible() {
  for (const c of [st.bbs, st.lines]) if (c) c.show = st.visible
}
export function setMarkersVisible(v: boolean) {
  st.visible = v
  applyVisible()
  label('mk-selected', st.selected)
  label('mk-hover', st.hover && st.hover !== st.selected ? st.hover : null)
}
