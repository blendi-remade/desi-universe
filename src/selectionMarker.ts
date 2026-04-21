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
  float r = length(p) * 2.0; // 0 at center, 1 at edge
  // ring between 0.78 and 0.94, with soft edges
  float inner = smoothstep(0.78, 0.82, r);
  float outer = 1.0 - smoothstep(0.92, 0.96, r);
  float ring = inner * outer;
  // subtle pulse
  float pulse = 0.85 + 0.15 * sin(uTime * 2.2);
  // soft outer halo, very faint
  float halo = smoothstep(1.0, 0.85, r) * (1.0 - smoothstep(0.96, 1.0, r)) * 0.18;
  float a = ring * pulse + halo;
  vec3 col = vec3(1.0, 0.98, 0.9);
  gl_FragColor = vec4(col, a);
}
`;

export function makeSelectionMarker(): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: vert,
    fragmentShader: frag,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
  });
  const geom = new THREE.PlaneGeometry(1, 1);
  const mesh = new THREE.Mesh(geom, mat);
  mesh.renderOrder = 999;
  mesh.visible = false;
  return mesh;
}
