import * as THREE from 'three'

/** Uniforms shared by every material in the city. */
export const U = {
  uTime: { value: 0 }, uLamp: { value: 0 }, uWet: { value: 0 }, uGlow: { value: 0 },
  uMirror: { value: null as THREE.Texture | null }, uMirrorMat: { value: new THREE.Matrix4() }, uReflect: { value: 0 }, uRain: { value: 0 },
  /** Colour of every flame, tint of the air, z of the pulse racing down the lamps, and how flooded the avenue is. */
  uFire: { value: new THREE.Vector3(1, 0.55, 0.2) }, uTint: { value: new THREE.Vector3(1, 1, 1) }, uWave: { value: 1e4 }, uFlood: { value: 0 },
}

const LAMPS = /* glsl */`
uniform float uTime, uLamp, uWave; uniform vec3 uFire;
float lampFlicker(float i, float s){ float h = i * 1.7 + s * 3.1; float w = (i * 22.0 + 11.0 + uWave) / 20.0; return 0.9 * exp(-w * w) + 0.86 + 0.09 * sin(uTime * 7.3 + h * 5.0) + 0.05 * sin(uTime * 17.0 + h * 9.0); }
`

/** Adds an endless avenue of fire-bowl lamps to a standard material, fully specular, with no light objects. */
export function lampLit<T extends THREE.MeshStandardMaterial>(m: T, road = false): T {
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U)
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; uniform mat4 uMirrorMat; varying vec4 vMir;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wp_ = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp_ = instanceMatrix * wp_;
        #endif
        wp_ = modelMatrix * wp_; vWP = wp_.xyz; vMir = uMirrorMat * wp_;`)
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vWP; varying vec4 vMir; uniform float uWet, uReflect, uRain, uFlood; uniform sampler2D uMirror; ${LAMPS}
        float h21(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
        // Expanding ring from one raindrop per cell
        vec2 drops(vec2 p, float t){ vec2 g = floor(p), f = fract(p) - 0.5; float h = h21(g); float a = fract(t + h);
          vec2 o = (vec2(h21(g + 3.1), h21(g + 7.7)) - 0.5) * 0.5; vec2 d = f - o; float l = length(d);
          float w = sin((l - a * 0.4) * 32.0) * smoothstep(0.1, 0.0, abs(l - a * 0.4)) * (1.0 - a) * smoothstep(0.34, 0.26, max(abs(d.x), abs(d.y))); return d / max(l, 1e-3) * w; }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float puddle_ = 0.0;
        ${road ? 'puddle_ = texture2D(roughnessMap, vRoughnessMapUv).r * uWet; puddle_ = mix(puddle_, 1.0, uFlood); roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.55, uWet); roughnessFactor = mix(roughnessFactor, 0.07, puddle_);' : 'roughnessFactor *= mix(1.0, 0.62, uWet);'}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        ${road ? 'metalnessFactor *= 1.0 - puddle_ * 0.7; diffuseColor.rgb *= 1.0 - puddle_ * 0.45;' : ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        ${road ? `normal = normalize(mix(normal, normalize(vNormal), puddle_ * 0.93));
        if (uFlood > 0.01) { vec2 q = vWP.xz; vec2 sw = vec2(cos(q.x * 1.3 + q.y * 0.5 + uTime * 1.9) + 0.6 * cos(q.x * 2.9 - q.y * 1.7 - uTime * 2.7), sin(q.y * 1.1 - q.x * 0.4 + uTime * 2.3) + 0.6 * sin(q.y * 2.6 + q.x + uTime * 3.1));
          normal = normalize(normal + (viewMatrix * vec4(sw.x, 0.0, sw.y, 0.0)).xyz * 0.045 * uFlood); }
        if (uRain > 0.01) { vec2 r = (drops(vWP.xz * 2.1, uTime * 1.3) + drops(vWP.zx * 3.3 + 5.0, uTime * 1.7)) * uRain * 0.16 * smoothstep(45.0, 8.0, length(vViewPosition));
          normal = normalize(normal + (viewMatrix * vec4(r.x, 0.0, r.y, 0.0)).xyz); }` : ''}`)
      .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
        if (uLamp > 0.0) {
          float k0 = floor((-vWP.z - 11.0) / 22.0);
          IncidentLight ll; ll.visible = true;
          for (int i = -1; i < 3; i++) for (int s = 0; s < 2; s++) {
            float k = k0 + float(i), sd = s == 0 ? -1.0 : 1.0;
            vec3 L = vec3(sd * 9.6, 5.1, -(k * 22.0 + 11.0)) - vWP; float d2 = dot(L, L);
            float att = 1.0 / (d2 + 6.0) * smoothstep(1500.0, 300.0, d2);
            ll.color = uFire * uLamp * att * lampFlicker(k, sd);
            ll.direction = normalize((viewMatrix * vec4(L, 0.0)).xyz);
            RE_Direct(ll, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
          }
        }`)
      .replace('#include <opaque_fragment>', `${road ? `
        if (uReflect > 0.0) {
          vec3 wn = inverseTransformDirection(normal, viewMatrix);
          vec2 muv = vMir.xy / vMir.w + wn.xz * vec2(0.09, 0.16);
          float rl = roughnessFactor * 7.0;
          vec3 mr = textureLod(uMirror, muv, rl).rgb;
          // Rough stone smears reflections towards the viewer
          mr = mr * 0.4 + 0.3 * textureLod(uMirror, muv + vec2(0.0, 0.03 + 0.05 * roughnessFactor), rl + 0.6).rgb + 0.3 * textureLod(uMirror, muv - vec2(0.0, 0.03 + 0.05 * roughnessFactor), rl + 0.6).rgb;
          float fr = 0.05 + 0.95 * pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 5.0);
          float amt = uReflect * mix(fr * 0.75, min(1.0, fr * 1.5 + 0.12), puddle_) * (1.0 - roughnessFactor * 0.75);
          outgoingLight += min(mr, vec3(6.0)) * mix(vec3(1.0), diffuseColor.rgb * 2.0, metalnessFactor) * amt;
        }` : ''}
        #include <opaque_fragment>`)
  }
  m.customProgramCacheKey = () => (road ? 'antara-road' : 'antara-lit')
  return m
}

export const windowMaterial = () => new THREE.ShaderMaterial({
  uniforms: U, side: THREE.DoubleSide, vertexColors: true,
  vertexShader: `varying vec2 vUv; varying float vS; varying float vZ; void main(){ vUv = uv; vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vec3 o = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz; vS = fract(color.r * 7.13 + o.z * 0.0371 + step(0.0, o.x) * 0.37 + o.y); vZ = w.z; gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragmentShader: `varying vec2 vUv; varying float vS; uniform float uGlow, uTime; uniform vec3 uFire;
    void main(){ float lit = step(0.42, vS); float h = fract(vS * 19.7);
      vec3 warm = uFire * mix(vec3(1.0, 0.76, 0.6), vec3(1.0, 1.24, 1.7), h);
      float mull = smoothstep(0.03, 0.05, abs(vUv.x - 0.5)) * smoothstep(0.015, 0.03, abs(fract(vUv.y * 3.0) - 0.5) );
      float curtain = 0.65 + 0.35 * sin(vUv.x * 40.0 + h * 9.0);
      float grad = mix(1.25, 0.35, vUv.y) * curtain;
      vec3 dark = vec3(0.012, 0.016, 0.026);
      vec3 on = warm * (1.1 + 2.4 * h * h) * grad * (0.25 + 0.75 * mull) * (0.94 + 0.06 * sin(uTime * 3.0 + vS * 40.0));
      gl_FragColor = vec4(mix(dark, on, lit * uGlow), 1.0); }`,
})

export const skyMaterial = () => new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false,
  uniforms: { uTime: U.uTime, uFire: U.uFire, uTint: U.uTint, uNight: { value: 1 }, uMoon: { value: new THREE.Vector3(-0.34, 0.42, -0.84).normalize() }, uClay: { value: new THREE.Color('#6f82a6') } },
  vertexShader: `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }`,
  fragmentShader: `varying vec3 vD; uniform float uTime, uNight; uniform vec3 uMoon, uClay, uFire, uTint;
    float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
    float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 6; i++) { s += a * n(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; } return s; }
    void main(){ vec3 d = normalize(vD); float y = d.y;
      vec3 day = mix(uClay, uClay * vec3(0.32, 0.36, 0.48), smoothstep(0.0, 0.75, y));
      float m = dot(d, uMoon);
      vec3 c = mix(vec3(0.035, 0.062, 0.12), vec3(0.006, 0.011, 0.028), smoothstep(0.0, 0.6, y));
      c += uFire * 0.1 * exp(-max(y, 0.0) * 11.0);
      vec2 q = d.xz / (max(y, 0.0) + 0.16);
      float cl = fbm(q * 0.85 + vec2(uTime * 0.012, 0.0)); float c2 = fbm(q * 0.85 + uMoon.xz * 0.22 + vec2(uTime * 0.012, 0.0));
      float cov = smoothstep(0.4, 0.74, cl); float rim = clamp((cl - c2) * 3.2 + 0.32, 0.0, 1.2);
      float disc = smoothstep(0.99915, 0.99935, m);
      vec3 stars = vec3(step(0.9988, h(floor(d.xz / (abs(y) + 0.3) * 420.0)))) * 0.3 * smoothstep(0.1, 0.4, y);
      c += (stars + disc * vec3(1.5, 1.6, 1.75) * (0.7 + 0.3 * n(d.xy * 90.0))) * (1.0 - cov * 0.93);
      float halo = pow(max(m, 0.0), 400.0) * 0.4 + pow(max(m, 0.0), 26.0) * 0.08;
      c += halo * vec3(0.5, 0.62, 0.85);
      vec3 cc = mix(vec3(0.018, 0.028, 0.052), vec3(0.17, 0.23, 0.35), rim * (0.3 + 1.6 * pow(max(m, 0.0), 5.0)));
      c = mix(c, cc, cov * smoothstep(-0.02, 0.14, y) * 0.88);
      gl_FragColor = vec4(mix(day, c * uTint, uNight), 1.0); }`,
})

/** `lean` bends the flame back along the avenue, for the fire the figure carries. */
export const flameMaterial = (lean = 0) => new THREE.ShaderMaterial({
  uniforms: { ...U, uLean: { value: lean } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  vertexShader: `varying vec2 vUv; varying float vH; uniform float uLean; void main(){ vUv = uv; vec4 c = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0); float s = length(instanceMatrix[0].xyz);
    vH = uLean > 0.0 ? 0.37 : fract(c.z * 0.137 + c.x * 0.31); vec3 r = normalize(vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0])); vec3 w = c.xyz + r * position.x * s + vec3(0.0, position.y * s, position.y * s * uLean); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
  fragmentShader: `varying vec2 vUv; varying float vH; uniform float uTime, uGlow; uniform vec3 uFire;
    float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
    void main(){ vec2 p = vec2(vUv.x - 0.5, vUv.y); float t = uTime * 1.9 + vH * 50.0;
      p.x += (n(vec2(p.x * 4.0, p.y * 3.0 - t * 1.6)) - 0.5) * 0.42 * p.y;
      float w = 0.24 * sqrt(max(p.y, 0.0)) * (1.0 - p.y) * 2.1; float b = n(vec2(p.x * 7.0, p.y * 4.0 - t * 2.3));
      float f = smoothstep(w, w * 0.25, abs(p.x) + b * 0.09 * p.y) * smoothstep(1.0, 0.55, p.y + b * 0.35);
      vec3 c = uFire * mix(vec3(1.0, 0.44, 0.2), vec3(1.0, 1.42, 1.8), smoothstep(0.25, 0.95, f * (1.15 - p.y)));
      gl_FragColor = vec4(c * f * 6.0 * uGlow, 1.0); }`,
})

/** Shafts of firelight and moonlight that climb from the acropolis. */
export const beamMaterial = () => new THREE.ShaderMaterial({
  uniforms: { uTime: U.uTime, uFire: U.uFire, uAmt: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  vertexShader: `varying vec2 vUv; varying vec3 vN, vV; void main(){ vUv = uv; vec4 m = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-m.xyz); gl_Position = projectionMatrix * m; }`,
  fragmentShader: `varying vec2 vUv; varying vec3 vN, vV; uniform float uAmt; uniform vec3 uFire; void main(){ float e = pow(abs(dot(normalize(vN), normalize(vV))), 3.4); float y = vUv.y;
    gl_FragColor = vec4(mix(uFire, vec3(0.9), 0.45) * e * pow(1.0 - y, 1.5) * smoothstep(0.0, 0.03, y) * 0.17 * uAmt, 1.0); }`,
})

export const rainMaterial = () => new THREE.ShaderMaterial({
  uniforms: { uTime: U.uTime, uLamp: U.uLamp, uFire: U.uFire, uAmt: { value: 1 }, uVel: { value: new THREE.Vector3() }, uOff: { value: new THREE.Vector3() } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  vertexShader: `attribute vec4 seed; uniform vec3 uVel, uOff; uniform float uLamp; uniform vec3 uFire; varying float vA; varying float vX; varying vec3 vC;
    void main(){ vec3 box = vec3(34.0, 24.0, 46.0); vec3 p = mod(seed.xyz * box + uOff * (0.85 + 0.3 * seed.w) - cameraPosition, box) - box * 0.5 + vec3(0.0, 0.0, -12.0) + cameraPosition;
      vec3 rel = vec3(0.6, -17.0, 0.0) - uVel * 0.75; vec3 dir = normalize(rel); vec3 v = normalize(p - cameraPosition); vec3 side = normalize(cross(dir, v));
      float d = distance(p, cameraPosition); float len = clamp(length(rel) * 0.024, 0.3, 0.9);
      vec3 w = p + dir * (position.y * len) + side * position.x * (0.0045 + d * 0.0007);
      float k = floor(-w.z / 22.0); vec3 L = vec3(sign(w.x) * 9.6, 5.1, -(k * 22.0 + 11.0)) - w;
      vC = vec3(0.32, 0.42, 0.6) * 0.45 + uFire * min(uLamp * 0.03 / (dot(L, L) * 0.06 + 1.0), 2.5);
      vA = smoothstep(1.2, 4.0, d) * smoothstep(34.0, 16.0, d) * step(0.0, w.y); vX = position.y; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
  fragmentShader: `varying float vA, vX; varying vec3 vC; uniform float uAmt; void main(){ gl_FragColor = vec4(vC * vA * uAmt * (1.0 - abs(vX * 2.0)) * 0.75, 1.0); }`,
})

/** Swirling veil inside a god's door. Instance colour is the god's fire; `glyph` picks the mark. */
export const portalMaterial = (marks: THREE.Texture) => new THREE.ShaderMaterial({
  uniforms: { uTime: U.uTime, tMarks: { value: marks } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  vertexShader: `attribute float glyph; varying vec2 vUv; varying vec3 vC; varying float vG; void main(){ vUv = uv; vC = pow(instanceColor, vec3(1.9)); vG = glyph; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
  fragmentShader: `varying vec2 vUv; varying vec3 vC; varying float vG; uniform float uTime; uniform sampler2D tMarks;
    float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
    void main(){ vec2 p = (vUv - vec2(0.5, 0.55)) * vec2(1.0, 2.0); float r = length(p), a = atan(p.y, p.x) + 2.4 / (r + 0.35) - uTime * 0.7;
      float s = n(vec2(cos(a), sin(a)) * 2.6 + r * 4.0 - uTime * 0.8); float edge = smoothstep(0.36, 0.5, abs(vUv.x - 0.5)) + smoothstep(0.88, 1.0, vUv.y);
      vec2 q = vec2(vUv.x, (vUv.y - 0.5) * 2.0 + 0.4); float m = q.y > 0.0 && q.y < 1.0 ? texture2D(tMarks, vec2((q.x + vG) / 5.0, q.y)).r : 0.0;
      gl_FragColor = vec4(vC * (0.05 + 0.42 * s * s + edge * 0.8) + (vC + 0.35) * m * 1.7, 0.72 + 0.28 * m); }`,
})

/** A lightning strike. Instance colour red runs from a faint warning (0) to a full strike (1). */
export const boltMaterial = () => new THREE.ShaderMaterial({
  uniforms: { uTime: U.uTime }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  vertexShader: `varying vec2 vUv; varying float vP, vS; void main(){ vUv = uv; vP = instanceColor.r; vec4 c = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0); vS = c.x * 3.1 + c.z; vec3 r = normalize(cross(vec3(0.0, 1.0, 0.0), cameraPosition - c.xyz)); gl_Position = projectionMatrix * viewMatrix * vec4(c.xyz + r * position.x + vec3(0.0, position.y, 0.0), 1.0); }`,
  fragmentShader: `varying vec2 vUv; varying float vP, vS; uniform float uTime;
    float h(float p){ return fract(sin(p * 127.1) * 43758.5); } float n(float p){ float i = floor(p); return mix(h(i), h(i + 1.0), smoothstep(0.0, 1.0, fract(p))) - 0.5; }
    void main(){ float t = floor(uTime * 16.0) * 7.0 + floor(vS), y = vUv.y * 46.0; float x = (vUv.x - 0.5) * 5.0;
      float o = (n(y * 0.45 + t) * 1.1 + n(y * 1.6 + t) * 0.45 + n(y * 5.0 + t) * 0.16) * smoothstep(0.0, 0.03, vUv.y);
      float b = x - (n(y * 0.6 + t * 1.7) * 3.4 + n(y * 2.2 + t) * 0.8); float d = abs(x - o);
      float on = 0.05 / (d + 0.015) + 0.02 / (abs(b) + 0.03) * step(0.45, h(floor(y * 0.12) + t)); float fence = smoothstep(2.5, 1.2, abs(x));
      float warn = 0.012 / (abs(x) + 0.02) * (0.6 + 0.4 * sin(uTime * 30.0)) + exp(-vUv.y * 60.0) * 0.5 * fence;
      gl_FragColor = vec4(vec3(0.55, 0.75, 1.2) * mix(warn, on * 2.2 + exp(-vUv.y * 40.0) * 2.0, vP) * fence, 1.0); }`,
})

/** Shades of the dead: marble figures seen as light. */
export const soulMaterial = () => new THREE.ShaderMaterial({
  uniforms: { uTime: U.uTime, uFire: U.uFire }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: `uniform float uTime; varying vec3 vN, vV; varying float vY; void main(){ vec3 p = position; vY = p.y; float k = 1.0 - smoothstep(0.0, 1.1, p.y); p.x += sin(p.y * 5.0 + uTime * 3.0) * 0.16 * k; p.z += cos(p.y * 4.0 + uTime * 2.4) * 0.22 * k;
    mat4 m = modelViewMatrix * instanceMatrix; vec4 v = m * vec4(p, 1.0); vN = normalize(mat3(m) * normal); vV = normalize(-v.xyz); gl_Position = projectionMatrix * v; }`,
  fragmentShader: `uniform float uTime; uniform vec3 uFire; varying vec3 vN, vV; varying float vY; void main(){ float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.6);
    gl_FragColor = vec4((uFire + 0.12) * (f * 2.4 + 0.16) * smoothstep(-0.05, 0.9, vY) * (0.85 + 0.15 * sin(uTime * 5.0 + vY * 9.0)), 1.0); }`,
})

/** The Aegis: a shell of light around the figure. */
export const aegisMaterial = () => new THREE.ShaderMaterial({
  uniforms: { uTime: U.uTime, uAmt: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: `varying vec3 vN, vV, vP; void main(){ vP = position; vec4 v = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-v.xyz); gl_Position = projectionMatrix * v; }`,
  fragmentShader: `uniform float uTime, uAmt; varying vec3 vN, vV, vP; void main(){ float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 3.2);
    float ring = smoothstep(0.94, 1.0, sin(length(vP.xy) * 20.0 - uTime * 7.0)) * 0.16 * step(0.0, vP.z);
    gl_FragColor = vec4(vec3(1.0, 0.78, 0.36) * (f * 1.5 + ring) * uAmt * (0.9 + 0.1 * sin(uTime * 14.0)), 1.0); }`,
})

/** A wall of light with a soft edge: a gorgon's gaze, or the sweep of a scythe. */
export const gazeMaterial = () => new THREE.ShaderMaterial({
  uniforms: { uTime: U.uTime }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  vertexShader: `varying vec3 vP, vC; void main(){ vP = position; vC = instanceColor; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform float uTime; varying vec3 vP, vC; void main(){ float n = 0.72 + 0.28 * sin(vP.z * 60.0 + uTime * 30.0) * sin(vP.y * 9.0 + vP.x * 9.0 - uTime * 9.0); float rim = 1.0 + 7.0 * step(vC.r, vC.g) * smoothstep(0.485, 0.5, abs(vP.y)) * step(0.45, abs(vP.y)); gl_FragColor = vec4(vC * n * rim * smoothstep(-0.5, -0.4, vP.z) * smoothstep(0.42, 0.12, vP.z), 1.0); }`,
})

const FS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`
const pass = (frag: string, uniforms: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({ vertexShader: FS, fragmentShader: 'varying vec2 vUv;\n' + frag, uniforms, depthTest: false, depthWrite: false })

/** Post chain: volumetric air, bloom, then film grade. */
export class Post {
  private scene = new THREE.Scene(); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private quad: THREE.Mesh
  hdr!: THREE.WebGLRenderTarget; private air!: THREE.WebGLRenderTarget; private chain: THREE.WebGLRenderTarget[] = []
  private out: THREE.WebGLRenderTarget[] = []
  readonly fog; private down; private up; private grade; private wipeM
  constructor(private r: THREE.WebGLRenderer, private samples: number) {
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.scene.add(this.quad)
    this.fog = pass(`
      uniform sampler2D tCol, tDepth; uniform mat4 uInvP, uCamW; uniform vec3 uCam, uClay, uTint; uniform float uVol, uClayAmt, uBase, uFar; ${LAMPS}
      float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main(){ vec3 c = min(texture2D(tCol, vUv).rgb, vec3(60.0)); float z = texture2D(tDepth, vUv).r;
        // Antialiased edges against the sky take the depth of the building, so they fog correctly
        if (z > 0.99999) { vec2 px = 1.0 / vec2(textureSize(tDepth, 0)); z = min(min(texture2D(tDepth, vUv + vec2(px.x, 0.0)).r, texture2D(tDepth, vUv - vec2(px.x, 0.0)).r), min(texture2D(tDepth, vUv + vec2(0.0, px.y)).r, texture2D(tDepth, vUv - vec2(0.0, px.y)).r)); }
        vec4 v = uInvP * vec4(vUv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0); v /= v.w;
        vec3 ray = (uCamW * vec4(v.xyz, 0.0)).xyz; float d = length(ray); ray /= d; bool sky = z > 0.99999; if (sky) d = uFar;
        if (uClayAmt > 0.5) { if (!sky) c = mix(c, uClay, 1.0 - exp(-pow(d / 190.0, 1.5))); gl_FragColor = vec4(c, 1.0); return; }
        // Height fog, integrated along the ray
        float b = 0.05, dy = abs(ray.y) < 1e-3 ? 1e-3 : ray.y;
        vec2 hp = (uCam + ray * min(d, 60.0)).xz * 0.045; float nn = 0.55 + 0.9 * n(hp + vec2(uTime * 0.16, uTime * 0.05)) * mix(1.0, n(hp * 2.7 - uTime * 0.1) * 1.6, 0.5);
        float a = mix(0.001, 0.0044 * nn, uVol) * uBase; float od = a * exp(-b * max(uCam.y, 0.0)) * (1.0 - exp(-b * dy * d)) / (b * dy); od = clamp(od, 0.0, sky ? 1.6 : 6.0);
        float fo = 1.0 - exp(-od); vec3 fc = mix(vec3(0.026, 0.045, 0.085), uFire * vec3(0.062, 0.065, 0.09) * min(uLamp / 60.0, 1.0) + vec3(0.018, 0.028, 0.05), exp(-max(ray.y + 0.06, 0.0) * 5.5) * 0.75);
        fc += vec3(0.09, 0.13, 0.21) * pow(max(dot(ray, normalize(vec3(-0.34, 0.42, -0.84))), 0.0), 6.0) * 0.5;
        c = mix(c, fc * uTint, fo);
        // Glow of each lamp through the air: closed-form in-scatter
        if (uLamp > 0.0) { float k0 = floor((-uCam.z - 11.0) / 22.0); vec3 g = vec3(0.0);
          for (int i = -1; i < 9; i++) for (int s = 0; s < 2; s++) { float k = k0 + float(i), sd = s == 0 ? -1.0 : 1.0;
            vec3 q = uCam - vec3(sd * 9.6, 5.1, -(k * 22.0 + 11.0)); float bb = dot(ray, q), cc = dot(q, q), s_ = 1.0 / sqrt(max(cc - bb * bb, 0.02));
            float l = s_ * (atan((d + bb) * s_) - atan(bb * s_)); g += uFire * vec3(1.0, 0.91, 0.85) * l * lampFlicker(k, sd) * exp(-sqrt(cc) * 0.012); }
          c += g * uLamp * mix(0.0001, 0.00062 * (0.45 + 0.6 * nn), uVol); }
        gl_FragColor = vec4(c, 1.0); }`, {
      tCol: { value: null }, tDepth: { value: null }, uInvP: { value: new THREE.Matrix4() }, uCamW: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() },
      uClay: { value: new THREE.Color('#6f82a6') }, uVol: { value: 1 }, uClayAmt: { value: 0 }, uBase: { value: 1 }, uFar: { value: 900 }, uTime: U.uTime, uLamp: U.uLamp, uFire: U.uFire, uTint: U.uTint, uWave: U.uWave,
    })
    this.down = pass(`uniform sampler2D t; uniform vec2 px; uniform float first; void main(){ vec3 s = texture2D(t, vUv).rgb * 4.0;
      for (int i = 0; i < 4; i++) { vec2 o = vec2(i < 2 ? -1.0 : 1.0, i == 0 || i == 2 ? -1.0 : 1.0); s += texture2D(t, vUv + o * px).rgb * 2.0; s += texture2D(t, vUv + vec2(o.x + o.y, o.y - o.x) * px).rgb; }
      s /= 16.0; if (first > 0.5) { float l = max(s.r, max(s.g, s.b)); s *= smoothstep(0.55, 1.5, l); s = min(s, vec3(14.0)); } gl_FragColor = vec4(s, 1.0); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } })
    this.up = pass(`uniform sampler2D t, b; uniform vec2 px; void main(){ vec3 s = texture2D(t, vUv).rgb * 4.0; for (int i = -1; i < 2; i++) for (int j = -1; j < 2; j++) { if (i == 0 && j == 0) continue; s += texture2D(t, vUv + vec2(i, j) * px).rgb * (i == 0 || j == 0 ? 2.0 : 1.0); } gl_FragColor = vec4(texture2D(b, vUv).rgb + s / 16.0, 1.0); }`, { t: { value: null }, b: { value: null }, px: { value: new THREE.Vector2() } })
    this.grade = pass(`uniform sampler2D t, b; uniform float uBloom, uTime, uSpeed, uHurt, uFade, uAsp, uNight, uStill; uniform vec3 uFlash; float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
      void main(){ vec2 o = vUv - vec2(0.5, 0.56); float r2 = dot(o * vec2(uAsp, 1.0), o * vec2(uAsp, 1.0)); vec3 c = vec3(0.0); float sp = uSpeed * smoothstep(0.03, 0.5, r2) * 0.045;
        float j = h(gl_FragCoord.xy + fract(uTime) * 61.0); for (int i = 0; i < 8; i++) { vec2 q = vUv - o * sp * (float(i) + j) * 0.125; vec2 ca = o * r2 * 0.006; c += vec3(texture2D(t, q + ca).r, texture2D(t, q).g, texture2D(t, q - ca).b); } c /= 8.0;
        c += texture2D(b, vUv).rgb * uBloom; c *= mix(1.0, 1.75, uNight);
        c = aces(max(c - 0.012 * uNight, 0.0) * mix(1.0, 1.06, uNight)); c = mix(c, c * c * (3.0 - 2.0 * c), 0.35 * uNight); float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = mix(c, mix(vec3(l), c, 1.08) * mix(vec3(0.93, 0.98, 1.07), vec3(1.05, 1.0, 0.93), smoothstep(0.05, 0.6, l)), uNight);
        c *= 1.0 - 0.5 * smoothstep(0.12, 0.62, r2) * mix(0.4, 1.0, uNight); c = mix(c, mix(vec3(l), vec3(1.0, 0.86, 0.6) * l * 1.25, 0.8), uStill * smoothstep(0.02, 0.4, r2) * 0.9); c = mix(c, vec3(0.5, 0.03, 0.02), uHurt * (0.2 + r2)); c += uFlash;
        c = pow(max(c, 0.0), vec3(1.0 / 2.2)); c += (h(vUv * 917.0 + fract(uTime) * 13.0) - 0.5) * 0.028; gl_FragColor = vec4(c * uFade, 1.0); }`,
      { t: { value: null }, b: { value: null }, uBloom: { value: 0 }, uTime: U.uTime, uSpeed: { value: 0 }, uHurt: { value: 0 }, uFade: { value: 1 }, uAsp: { value: 1 }, uNight: { value: 1 }, uStill: { value: 0 }, uFlash: { value: new THREE.Vector3() } })
    this.wipeM = pass(`uniform sampler2D a, b; uniform float w; void main(){ float e = vUv.x + (vUv.y - 0.5) * 0.24; float p = mix(-0.2, 1.2, w); vec3 c = e < p ? texture2D(b, vUv).rgb : texture2D(a, vUv).rgb; float g = exp(-abs(e - p) * 70.0) * 0.8 + exp(-abs(e - p) * 14.0) * 0.16; gl_FragColor = vec4(c + vec3(1.0, 0.86, 0.6) * g, 1.0); }`, { a: { value: null }, b: { value: null }, w: { value: 0 } })
  }
  size(w: number, h: number) {
    this.dispose()
    const o = { type: THREE.HalfFloatType, depthBuffer: false }
    this.hdr = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.samples, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) })
    this.air = new THREE.WebGLRenderTarget(w, h, o)
    this.chain = []
    let a = w, b = h
    for (let i = 0; i < 6; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.chain.push(new THREE.WebGLRenderTarget(a, b, o), new THREE.WebGLRenderTarget(a, b, o)) }
    this.out = [0, 1].map(() => new THREE.WebGLRenderTarget(w, h, { depthBuffer: false }))
    this.grade.uniforms.uAsp.value = Math.min(1.4, w / h)
  }
  dispose() { this.hdr?.depthTexture?.dispose(); this.hdr?.dispose(); this.air?.dispose(); [...this.chain, ...this.out].forEach(t => t.dispose()) }
  private run(m: THREE.ShaderMaterial, t: THREE.WebGLRenderTarget | null) { this.quad.material = m; this.r.setRenderTarget(t); this.r.render(this.scene, this.cam) }
  /** slot: null draws to screen, 0 or 1 draws to a buffer used by the wipe. */
  finish(cam: THREE.PerspectiveCamera, o: { bloom: number; speed: number; hurt: number; fade: number; night: number; still: number; flash: THREE.Vector3 }, slot: number | null) {
    const f = this.fog.uniforms
    f.tCol.value = this.hdr.texture; f.tDepth.value = this.hdr.depthTexture; f.uInvP.value.copy(cam.projectionMatrixInverse); f.uCamW.value.copy(cam.matrixWorld); f.uCam.value.copy(cam.position)
    this.run(this.fog, this.air)
    if (o.bloom > 0) {
      let src: THREE.WebGLRenderTarget = this.air
      for (let i = 0; i < 6; i++) { const d = this.down.uniforms; d.t.value = src.texture; d.px.value.set(1 / src.width, 1 / src.height); d.first.value = i ? 0 : 1; this.run(this.down, this.chain[i * 2]); src = this.chain[i * 2] }
      for (let i = 4; i >= 0; i--) { const u = this.up.uniforms; u.t.value = src.texture; u.b.value = this.chain[i * 2].texture; u.px.value.set(1 / src.width, 1 / src.height); this.run(this.up, this.chain[i * 2 + 1]); src = this.chain[i * 2 + 1] }
    }
    const g = this.grade.uniforms
    g.t.value = this.air.texture; g.b.value = this.chain[1].texture; g.uBloom.value = o.bloom; g.uSpeed.value = o.speed; g.uHurt.value = o.hurt; g.uFade.value = o.fade; g.uNight.value = o.night; g.uStill.value = o.still; g.uFlash.value.copy(o.flash)
    this.run(this.grade, slot === null ? null : this.out[slot])
  }
  wipe(w: number) { const u = this.wipeM.uniforms; u.a.value = this.out[0].texture; u.b.value = this.out[1].texture; u.w.value = w; this.run(this.wipeM, null) }
}
