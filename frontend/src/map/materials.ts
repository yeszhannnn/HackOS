/** Owner: 3D/VFX. Custom animated Cesium materials (all driven by a `time` uniform the engine updates each frame). */
import { Color, Material, buildModuleUrl } from 'cesium'

const NOISE = /* glsl */ `
float qh(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float qnoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(qh(i), qh(i + vec3(1,0,0)), f.x), mix(qh(i + vec3(0,1,0)), qh(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(qh(i + vec3(0,0,1)), qh(i + vec3(1,0,1)), f.x), mix(qh(i + vec3(0,1,1)), qh(i + vec3(1,1,1)), f.x), f.y), f.z) * 2.0 - 1.0;
}`

/** Glowing polyline with flowing pulses and a draw-on `progress`. Use on (Ground)Polyline primitives. */
export function flowLineMaterial(c1: Color, c2: Color = c1, opts: { dash?: number; speed?: number } = {}) {
  return new Material({
    translucent: true,
    fabric: {
      uniforms: { color: c1, color2: c2, time: 0, speed: opts.speed ?? 0.35, dash: opts.dash ?? 6, progress: 0 },
      source: /* glsl */ `
        czm_material czm_getMaterial(czm_materialInput materialInput) {
          czm_material m = czm_getDefaultMaterial(materialInput);
          vec2 st = materialInput.st;
          if (st.s > progress) discard;
          float core = 1.0 - abs(st.t - 0.5) * 2.0;
          float glow = pow(clamp(core, 0.0, 1.0), 1.6);
          float flow = fract(st.s * dash - time * speed);
          float pulse = smoothstep(0.0, 0.2, flow) * (1.0 - smoothstep(0.25, 0.7, flow));
          float head = smoothstep(progress - 0.04, progress, st.s) * step(progress, 0.995);
          vec4 c = mix(color, color2, st.s);
          float hot = pow(clamp(core, 0.0, 1.0), 6.0);
          m.diffuse = c.rgb;
          m.emission = c.rgb * (0.55 + 0.8 * pulse + 2.0 * head) + vec3(hot * 0.35);
          m.alpha = c.a * clamp(glow * (0.45 + 0.55 * pulse) + hot * 0.7 + head, 0.0, 1.0);
          return m;
        }`,
    },
  })
}

/** Expanding concentric rings on a disc (EllipseGeometry st). */
export function pulseRingMaterial(color: Color, speed = 0.45) {
  return new Material({
    translucent: true,
    fabric: {
      uniforms: { color, time: 0, speed, boost: 1 },
      source: /* glsl */ `
        czm_material czm_getMaterial(czm_materialInput materialInput) {
          czm_material m = czm_getDefaultMaterial(materialInput);
          float d = distance(materialInput.st, vec2(0.5)) * 2.0;
          float a = 0.0;
          for (int i = 0; i < 3; i++) {
            float ph = fract(time * speed + float(i) / 3.0);
            a += smoothstep(0.07, 0.0, abs(d - ph)) * (1.0 - ph) * 1.3;
          }
          a += smoothstep(0.22, 0.0, d) * 0.55;
          a += smoothstep(0.03, 0.0, abs(d - 0.98)) * 0.35;
          a *= step(d, 1.0) * boost;
          m.diffuse = color.rgb;
          m.emission = color.rgb * a;
          m.alpha = color.a * clamp(a, 0.0, 1.0);
          return m;
        }`,
    },
  })
}

/** Soft filled zone with pulsing edge (for highlight polygons, GroundPrimitive). */
export function zoneFillMaterial(color: Color) {
  return new Material({
    translucent: true,
    fabric: {
      uniforms: { color, time: 0, fade: 1 },
      source: /* glsl */ `
        czm_material czm_getMaterial(czm_materialInput materialInput) {
          czm_material m = czm_getDefaultMaterial(materialInput);
          vec2 st = materialInput.st;
          float hatch = smoothstep(0.35, 0.5, abs(fract((st.s + st.t) * 40.0 - time * 0.4) - 0.5) * 2.0);
          float breathe = 0.75 + 0.25 * sin(time * 2.4);
          m.diffuse = color.rgb;
          m.emission = color.rgb * 0.25;
          m.alpha = color.a * fade * (0.09 + 0.07 * hatch) * breathe;
          return m;
        }`,
    },
  })
}

/** Shimmering translucent lid (temperature inversion). */
export function shimmerMaterial(c1: Color, c2: Color) {
  return new Material({
    translucent: true,
    fabric: {
      uniforms: { color: c1, color2: c2, time: 0, fade: 0 },
      source: NOISE + /* glsl */ `
        czm_material czm_getMaterial(czm_materialInput materialInput) {
          czm_material m = czm_getDefaultMaterial(materialInput);
          vec2 st = materialInput.st;
          float d = distance(st, vec2(0.5)) * 2.0;
          float n1 = qnoise(vec3(st * 6.0, time * 0.12)) * 0.5 + 0.5;
          float n2 = qnoise(vec3(st * 22.0 + 3.1, time * 0.35)) * 0.5 + 0.5;
          float bands = 0.5 + 0.5 * sin((st.s * 30.0 + n1 * 6.0) - time * 1.2);
          float body = (0.08 + 0.22 * n1 * n2 + 0.06 * bands) * (1.0 - smoothstep(0.75, 1.0, d));
          float rim = smoothstep(0.05, 0.0, abs(d - 0.93)) * 0.45;
          vec3 c = mix(color.rgb, color2.rgb, n1);
          m.diffuse = c;
          m.emission = c * (0.35 + rim * 0.8 + n2 * 0.25);
          m.alpha = clamp((body + rim) * fade, 0.0, 1.0);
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
        baseWaterColor: new Color(0.06, 0.28, 0.36, 0.82),
        blendColor: new Color(0.24, 0.78, 0.94, 0.9),
        normalMap: buildModuleUrl('Assets/Textures/waterNormals.jpg'),
        frequency: 1800.0,
        animationSpeed: 0.012,
        amplitude: 6.0,
        specularIntensity: 0.9,
        fadeFactor: 1.0,
      },
    },
  })
}
