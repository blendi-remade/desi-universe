import * as THREE from "three";

const vert = /* glsl */ `
attribute float aZ;
uniform float uSize;
uniform float uPixelRatio;
uniform float uMode;      // 0 = class color, 1 = redshift gradient
uniform float uZMin;
uniform float uZMax;
uniform float uSliceActive;   // 0 or 1
uniform float uSliceLo;
uniform float uSliceHi;
uniform vec3  uColor;
varying float vDist;
varying vec3  vColor;
varying float vCull;

// blue -> cyan -> green -> yellow -> red gradient (redshift / lookback time)
vec3 turbo(float t) {
  t = clamp(t, 0.0, 1.0);
  vec3 a = vec3(0.13, 0.22, 0.55);
  vec3 b = vec3(0.20, 0.75, 0.95);
  vec3 c = vec3(0.40, 0.95, 0.55);
  vec3 d = vec3(0.98, 0.85, 0.25);
  vec3 e = vec3(0.95, 0.30, 0.22);
  vec3 f = vec3(0.55, 0.05, 0.35);
  if (t < 0.2)      return mix(a, b, t / 0.2);
  else if (t < 0.4) return mix(b, c, (t - 0.2) / 0.2);
  else if (t < 0.6) return mix(c, d, (t - 0.4) / 0.2);
  else if (t < 0.8) return mix(d, e, (t - 0.6) / 0.2);
  else              return mix(e, f, (t - 0.8) / 0.2);
}

void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vDist = -mv.z;
  gl_Position = projectionMatrix * mv;
  float s = uSize * uPixelRatio * (180.0 / vDist);
  gl_PointSize = clamp(s, 1.0, 4.5);

  if (uMode > 0.5) {
    float t = (aZ - uZMin) / max(uZMax - uZMin, 1e-4);
    vColor = turbo(t);
  } else {
    vColor = uColor;
  }

  // mark for culling if slice active and outside range
  vCull = 0.0;
  if (uSliceActive > 0.5 && (aZ < uSliceLo || aZ > uSliceHi)) {
    vCull = 1.0;
    gl_PointSize = 0.0;
  }
}
`;

const frag = /* glsl */ `
varying float vDist;
varying vec3  vColor;
varying float vCull;

void main() {
  if (vCull > 0.5) discard;
  vec2 c = gl_PointCoord - 0.5;
  float r = length(c);
  if (r > 0.5) discard;
  float core = smoothstep(0.5, 0.15, r);
  vec3 col = vColor * 0.9;
  float alpha = core * 0.55;
  float fade = clamp(1.0 - vDist / 22000.0, 0.15, 1.0);
  gl_FragColor = vec4(col * fade, alpha * fade);
}
`;

export function pointsMaterial(color: THREE.Color, size = 1.0) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: color },
      uSize: { value: size },
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
      uMode: { value: 0 },
      uZMin: { value: 0.0 },
      uZMax: { value: 3.5 },
      uSliceActive: { value: 0 },
      uSliceLo: { value: 0.0 },
      uSliceHi: { value: 3.5 },
    },
    vertexShader: vert,
    fragmentShader: frag,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}
