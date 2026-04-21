import * as THREE from "three";

const vert = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const frag = /* glsl */ `
uniform float uTime;
varying vec2 vUv;
void main() {
  vec2 p = vUv - 0.5;
  float r = length(p) * 2.0;
  float core = smoothstep(0.12, 0.0, r);
  float glow = smoothstep(1.0, 0.0, r) * 0.55;
  float pulse = 0.75 + 0.25 * sin(uTime * 1.6);
  float a = core + glow * pulse * 0.55;
  vec3 col = mix(vec3(0.55, 0.85, 1.0), vec3(1.0), core);
  gl_FragColor = vec4(col, a);
}
`;

export function makeEarthMarker(): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: vert,
    fragmentShader: frag,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  mesh.renderOrder = 1000;
  return mesh;
}
