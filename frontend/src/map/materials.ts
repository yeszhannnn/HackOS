/** Owner: 3D/VFX. Custom Cesium materials. Calm by design: static unless the physics itself moves (water, haze, tornado). */
import { Color, Material, buildModuleUrl } from 'cesium'
import { SCENE } from '@/ui/tokens'

const NOISE = /* glsl */ `
float qh(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float qnoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(qh(i), qh(i + vec3(1,0,0)), f.x), mix(qh(i + vec3(0,1,0)), qh(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(qh(i + vec3(0,0,1)), qh(i + vec3(1,0,1)), f.x), mix(qh(i + vec3(0,1,1)), qh(i + vec3(1,1,1)), f.x), f.y), f.z) * 2.0 - 1.0;
}`

/**
 * Clean cartographic line: solid core with a thin white casing, optional dashes, and a draw-on `progress`.
 * No glow, no flowing pulses. Use on Polyline primitives (st.s runs along the line, st.t across it).
 */
export function lineMaterial(color: Color, opts: { casing?: Color; casingWidth?: number; dashes?: number } = {}) {
  return new Material({
    translucent: true,
    fabric: {
      uniforms: {
        color,
        casing: opts.casing ?? Color.WHITE.withAlpha(0.9),
        casingWidth: opts.casingWidth ?? 0.22,
        dashes: opts.dashes ?? 0,
        progress: 0,
      },
      source: /* glsl */ `
        czm_material czm_getMaterial(czm_materialInput materialInput) {
          czm_material m = czm_getDefaultMaterial(materialInput);
          vec2 st = materialInput.st;
          if (st.s > progress) discard;
          if (dashes > 0.0 && fract(st.s * dashes) > 0.55) discard;
          float across = abs(st.t - 0.5) * 2.0;
          float inner = 1.0 - smoothstep(1.0 - casingWidth - 0.08, 1.0 - casingWidth, across);
          float edge = 1.0 - smoothstep(0.86, 1.0, across);
          vec4 c = mix(casing, color, inner);
          m.diffuse = c.rgb;
          m.alpha = c.a * edge;
          return m;
        }`,
    },
  })
}

/** Soft-edged flat disc (EllipseGeometry st): heatmap blobs, construction plots. Static. */
export function discMaterial(color: Color, softness = 0.45) {
  return new Material({
    translucent: true,
    fabric: {
      uniforms: { color, softness, fade: 1 },
      source: /* glsl */ `
        czm_material czm_getMaterial(czm_materialInput materialInput) {
          czm_material m = czm_getDefaultMaterial(materialInput);
          float d = distance(materialInput.st, vec2(0.5)) * 2.0;
          float a = 1.0 - smoothstep(1.0 - softness, 1.0, d);
          m.diffuse = color.rgb;
          m.alpha = color.a * a * fade;
          return m;
        }`,
    },
  })
}

/** Faint translucent lid (temperature inversion): a quiet sheet that fades out toward its rim. */
export function lidMaterial(color: Color) {
  return new Material({
    translucent: true,
    fabric: {
      uniforms: { color, time: 0, fade: 0 },
      source: NOISE + /* glsl */ `
        czm_material czm_getMaterial(czm_materialInput materialInput) {
          czm_material m = czm_getDefaultMaterial(materialInput);
          vec2 st = materialInput.st;
          float d = distance(st, vec2(0.5)) * 2.0;
          float n = qnoise(vec3(st * 5.0, time * 0.03)) * 0.5 + 0.5;
          float body = (1.0 - smoothstep(0.55, 1.0, d)) * (0.75 + 0.25 * n);
          float rim = smoothstep(0.03, 0.0, abs(d - 0.97)) * 0.35;
          m.diffuse = color.rgb;
          m.alpha = clamp(color.a * body + rim * color.a, 0.0, 1.0) * fade;
          return m;
        }`,
    },
  })
}

/** Swirling funnel stripes (tornado cone, CylinderGeometry st). */
export function swirlMaterial(color: Color) {
  return new Material({
    translucent: true,
    fabric: {
      uniforms: { color, time: 0, fade: 0 },
      source: NOISE + /* glsl */ `
        czm_material czm_getMaterial(czm_materialInput materialInput) {
          czm_material m = czm_getDefaultMaterial(materialInput);
          vec2 st = materialInput.st;
          float stripes = 0.5 + 0.5 * sin((st.s * 6.2831 * 5.0) + st.t * 9.0 - time * 7.0);
          float n = qnoise(vec3(st.s * 12.0, st.t * 4.0 - time * 0.8, time * 0.3)) * 0.5 + 0.5;
          float a = (0.12 + 0.28 * stripes * n);
          m.diffuse = color.rgb * (0.6 + 0.6 * n);
          m.alpha = clamp(a * fade, 0.0, 1.0);
          return m;
        }`,
    },
  })
}

export function waterMaterial() {
  return new Material({
    fabric: {
      type: 'Water',
      uniforms: {
        // natural, desaturated slate-blue river water (no cyan)
        baseWaterColor: Color.fromCssColorString(SCENE.water).withAlpha(0.88),
        blendColor: Color.fromCssColorString(SCENE.waterLight).withAlpha(0.9),
        normalMap: buildModuleUrl('Assets/Textures/waterNormals.jpg'),
        frequency: 1600.0,
        animationSpeed: 0.008,
        amplitude: 4.0,
        specularIntensity: 0.35,
        fadeFactor: 1.0,
      },
    },
  })
}
