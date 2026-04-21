import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { pointsMaterial } from "./pointsMaterial";
import { Picker, LookbackTable } from "./picker";
import { makeSelectionMarker } from "./selectionMarker";
import { makeEarthMarker } from "./earthMarker";
import { runTour } from "./tour";
import { generateImpression, ObjectInfo } from "./imagine";

type ClassKey = "BGS" | "LRG" | "ELG" | "QSO";

type ManifestEntry = {
  key: ClassKey;
  label: string;
  file: string;
  count: number;
  color: [number, number, number];
  size: number;
};

type Manifest = {
  units: string;
  cosmology: string;
  stride: number;
  age_gyr: number;
  lookback_table: LookbackTable;
  classes: ManifestEntry[];
};

const app = document.getElementById("app")!;
const hudStats = document.getElementById("hud-stats")!;
const legend = document.getElementById("legend")!;
const loading = document.getElementById("loading")!;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000005);
scene.fog = new THREE.FogExp2(0x000008, 0.00008);

const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 1, 50000);
camera.position.set(1800, 900, 1400);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.85;
app.appendChild(renderer.domElement);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.35, 0.4, 0.85);
composer.addPass(bloom);
composer.addPass(new OutputPass());

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.rotateSpeed = 0.4;
controls.zoomSpeed = 1.2;
controls.panSpeed = 0.8;
controls.maxDistance = 30000;
controls.minDistance = 5;

const pointClouds = new Map<ClassKey, THREE.Points>();
const classLabels = new Map<string, string>();
let colorMode: 0 | 1 = 0;

const selectionMarker = makeSelectionMarker();
scene.add(selectionMarker);

const earthMarker = makeEarthMarker();
earthMarker.position.set(0, 0, 0);
scene.add(earthMarker);
const earthLabel = document.getElementById("earth-label")!;

async function loadManifest(): Promise<Manifest> {
  const res = await fetch("/data/manifest.json");
  if (!res.ok) throw new Error("No manifest — run `python scripts/preprocess.py` first");
  return res.json();
}

async function loadPoints(entry: ManifestEntry): Promise<THREE.Points> {
  const res = await fetch(`/data/${entry.file}`);
  const buf = await res.arrayBuffer();
  const raw = new Float32Array(buf); // packed [x,y,z,redshift] * N, stride 4

  // Use an InterleavedBuffer so we don't copy 1.4M floats on load.
  const interleaved = new THREE.InterleavedBuffer(raw, 4);
  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.InterleavedBufferAttribute(interleaved, 3, 0));
  geom.setAttribute("aZ",       new THREE.InterleavedBufferAttribute(interleaved, 1, 3));
  geom.computeBoundingSphere();

  const mat = pointsMaterial(new THREE.Color(...entry.color), entry.size);
  const pts = new THREE.Points(geom, mat);
  pts.frustumCulled = true;
  pts.name = entry.key;
  return pts;
}

function buildLegend(manifest: Manifest) {
  legend.innerHTML = "";

  for (const c of manifest.classes) {
    const css = `rgb(${Math.round(c.color[0] * 255)},${Math.round(c.color[1] * 255)},${Math.round(c.color[2] * 255)})`;
    const row = document.createElement("label");
    row.innerHTML = `<input type="checkbox" checked data-key="${c.key}"/><span class="sw" style="background:${css};color:${css}"></span>${c.label} <span style="color:#888">(${c.count.toLocaleString()})</span>`;
    row.querySelector("input")!.addEventListener("change", (e) => {
      const k = (e.target as HTMLInputElement).dataset.key as ClassKey;
      const p = pointClouds.get(k);
      if (p) p.visible = (e.target as HTMLInputElement).checked;
    });
    legend.appendChild(row);
  }

  const divider1 = document.createElement("div");
  divider1.className = "divider";
  legend.appendChild(divider1);

  const modeRow = document.createElement("label");
  modeRow.innerHTML = `<input type="checkbox" id="mode-z"/><span class="sw" style="background:linear-gradient(90deg,#2238a0,#35c0f0,#6ff28c,#fad642,#f24b38,#8c0f59);box-shadow:none;width:28px;border-radius:2px"></span>color by redshift`;
  modeRow.querySelector("input")!.addEventListener("change", (e) => {
    colorMode = (e.target as HTMLInputElement).checked ? 1 : 0;
    for (const p of pointClouds.values()) {
      const m = p.material as THREE.ShaderMaterial;
      m.uniforms.uMode.value = colorMode;
    }
  });
  legend.appendChild(modeRow);

  const divider2 = document.createElement("div");
  divider2.className = "divider";
  legend.appendChild(divider2);

  const sliceSection = document.createElement("div");
  sliceSection.innerHTML = `
    <label style="justify-content:space-between"><span class="section-title" style="margin:0">redshift slice</span><input type="checkbox" id="slice-on"/></label>
    <div class="row-between"><span>center z</span><span id="slice-center">0.50</span></div>
    <input type="range" id="slice-z" min="0" max="350" value="50" step="1"/>
    <div class="row-between"><span>width ±</span><span id="slice-width">0.05</span></div>
    <input type="range" id="slice-w" min="1" max="100" value="5" step="1"/>
  `;
  legend.appendChild(sliceSection);

  wireSliceUI();
}

let totalPoints = 0;
async function boot() {
  try {
    const manifest = await loadManifest();
    buildLegend(manifest);
    loading.textContent = "loading galaxies…";

    const loaded = await Promise.all(
      manifest.classes.map(async (entry) => ({ entry, pts: await loadPoints(entry) })),
    );
    for (const { entry, pts } of loaded) {
      scene.add(pts);
      pointClouds.set(entry.key, pts);
      classLabels.set(entry.key, entry.label);
      totalPoints += entry.count;
    }

    installPicker(manifest);
    loading.style.display = "none";
    runTour(camera, controls);
  } catch (err) {
    loading.innerHTML = `<div style="max-width:600px;text-align:center"><b>No data yet.</b><br/><br/>Waiting for <code>public/data/manifest.json</code>.<br/>Run <code>python scripts/preprocess.py</code> once the FITS downloads finish.<br/><br/><small style="color:#666">${(err as Error).message}</small></div>`;
  }
}

function installPicker(manifest: Manifest) {
  const picker = new Picker(camera, pointClouds as Map<string, THREE.Points>, classLabels, manifest.lookback_table);
  const ageGyr = manifest.age_gyr;
  const tip = document.getElementById("tooltip")!;

  let downX = 0, downY = 0;
  renderer.domElement.addEventListener("pointerdown", (e) => {
    downX = e.clientX;
    downY = e.clientY;
  });
  renderer.domElement.addEventListener("pointerup", (e) => {
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > 4) return; // drag, not click
    const hit = picker.pick(e.clientX, e.clientY, window.innerWidth, window.innerHeight);
    if (!hit) {
      tip.style.display = "none";
      selectionMarker.visible = false;
      return;
    }
    const lyrPerMpc = 3.262e6; // 1 Mpc ≈ 3.262 Mly
    const comovingGly = (hit.comovingMpc * lyrPerMpc) / 1e9;
    const ageAtEmission = ageGyr - hit.lookbackGyr;

    tip.innerHTML = `
      <button id="tooltip-close" title="close">&times;</button>
      <div class="tt-header"><b>${hit.classLabel}</b></div>
      <div class="tt-row"><span>redshift</span><span>z = ${hit.z.toFixed(4)}</span></div>
      <div class="tt-row"><span>RA / Dec</span><span>${hit.ra.toFixed(3)}°, ${hit.dec.toFixed(3)}°</span></div>
      <div class="tt-row"><span>comoving dist.</span><span>${hit.comovingMpc.toFixed(0)} Mpc &middot; ${comovingGly.toFixed(2)} Gly</span></div>
      <div class="tt-row"><span>lookback time</span><span>${hit.lookbackGyr.toFixed(2)} Gyr</span></div>
      <div class="tt-row"><span>emitted when</span><span>universe was ${ageAtEmission.toFixed(2)} Gyr old</span></div>
      <button id="imagine-btn" class="imagine-btn">imagine this object</button>
    `;
    document.getElementById("tooltip-close")!.onclick = (ev) => {
      ev.stopPropagation();
      tip.style.display = "none";
      selectionMarker.visible = false;
    };
    const btn = document.getElementById("imagine-btn")!;
    btn.onclick = (ev) => {
      ev.stopPropagation();
      showImagine({
        classKey: hit.classKey,
        classLabel: hit.classLabel,
        z: hit.z,
        lookbackGyr: hit.lookbackGyr,
        ra: hit.ra,
        dec: hit.dec,
      });
    };
    tip.style.display = "block";
    tip.style.left = `${Math.min(e.clientX + 14, window.innerWidth - 340)}px`;
    tip.style.top = `${Math.min(e.clientY + 14, window.innerHeight - 220)}px`;

    selectionMarker.position.copy(hit.position);
    selectionMarker.userData.baseScale = Math.max(camera.position.distanceTo(hit.position) * 0.05, 12);
    selectionMarker.visible = true;
  });

  addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      tip.style.display = "none";
      selectionMarker.visible = false;
    }
  });
}

// === Redshift slice UI (wired after legend builds these nodes) ===
function wireSliceUI() {
  const sliceOn = document.getElementById("slice-on") as HTMLInputElement;
  const sliceZ = document.getElementById("slice-z") as HTMLInputElement;
  const sliceW = document.getElementById("slice-w") as HTMLInputElement;
  const sliceCenterEl = document.getElementById("slice-center")!;
  const sliceWidthEl = document.getElementById("slice-width")!;
  if (!sliceOn || !sliceZ || !sliceW) return;

  function apply() {
    const center = parseInt(sliceZ.value, 10) / 100;
    const width = parseInt(sliceW.value, 10) / 100;
    sliceCenterEl.textContent = center.toFixed(2);
    sliceWidthEl.textContent = width.toFixed(2);
    const active = sliceOn.checked ? 1 : 0;
    for (const p of pointClouds.values()) {
      const m = p.material as THREE.ShaderMaterial;
      m.uniforms.uSliceActive.value = active;
      m.uniforms.uSliceLo.value = center - width;
      m.uniforms.uSliceHi.value = center + width;
    }
  }
  sliceOn.addEventListener("input", apply);
  sliceZ.addEventListener("input", apply);
  sliceW.addEventListener("input", apply);
}

// === Smooth zoom buttons (click = step, hold = continuous) ===
let zoomTargetRatio = 1.0; // multiplies current distance
let holdDir = 0; // -1 = zoom in, +1 = zoom out
const zoomInBtn = document.getElementById("zoom-in")!;
const zoomOutBtn = document.getElementById("zoom-out")!;
const CLICK_STEP_IN = 0.72;
const CLICK_STEP_OUT = 1.38;

function stepZoom(factor: number) {
  zoomTargetRatio *= factor;
  lastInteraction = performance.now();
  controls.autoRotate = false;
}

function startHold(dir: -1 | 1) {
  holdDir = dir;
  lastInteraction = performance.now();
  controls.autoRotate = false;
}
function endHold() { holdDir = 0; }

zoomInBtn.addEventListener("click", () => stepZoom(CLICK_STEP_IN));
zoomOutBtn.addEventListener("click", () => stepZoom(CLICK_STEP_OUT));
// hold-to-zoom: ignore if click already fired (pointer events are independent)
let holdTimer: number | null = null;
function installHold(btn: HTMLElement, dir: -1 | 1) {
  btn.addEventListener("pointerdown", () => {
    holdTimer = window.setTimeout(() => startHold(dir), 220);
  });
  const stop = () => {
    if (holdTimer !== null) { clearTimeout(holdTimer); holdTimer = null; }
    endHold();
  };
  btn.addEventListener("pointerup", stop);
  btn.addEventListener("pointerleave", stop);
  btn.addEventListener("pointercancel", stop);
}
installHold(zoomInBtn, -1);
installHold(zoomOutBtn, +1);

// === Idle auto-rotate (uses OrbitControls built-in) ===
let lastInteraction = performance.now();
const idleDelayMs = 5000;
controls.autoRotate = false;
controls.autoRotateSpeed = 0.35;
controls.addEventListener("start", () => { lastInteraction = performance.now(); controls.autoRotate = false; });

// === Imagine panel ===
const imaginePanel = document.getElementById("imagine")!;
const imagineImg = document.getElementById("imagine-img") as HTMLImageElement;
const imagineCaption = document.getElementById("imagine-caption")!;
const imagineClose = document.getElementById("imagine-close")!;
const imagineShimmer = document.getElementById("imagine-shimmer")!;
imagineClose.addEventListener("click", () => { imaginePanel.classList.remove("open"); });
addEventListener("keydown", (e) => { if (e.key === "Escape") imaginePanel.classList.remove("open"); });

const imagineCache = new Map<string, { url: string; prompt: string }>();

async function showImagine(o: ObjectInfo) {
  imaginePanel.classList.add("open");
  imagineImg.style.opacity = "0";
  imagineCaption.textContent = `imagining a ${o.classLabel.toLowerCase()} at z=${o.z.toFixed(3)}…`;
  imagineShimmer.style.display = "block";

  const key = `${o.classKey}:${o.z.toFixed(3)}:${o.ra.toFixed(2)}:${o.dec.toFixed(2)}`;
  try {
    let result = imagineCache.get(key);
    if (!result) {
      result = await generateImpression(o);
      imagineCache.set(key, result);
    }
    imagineImg.onload = () => {
      imagineShimmer.style.display = "none";
      imagineImg.style.opacity = "1";
    };
    imagineImg.src = result.url;
    imagineCaption.innerHTML = `<b>${o.classLabel}</b> &middot; z = ${o.z.toFixed(3)} &middot; ${o.lookbackGyr.toFixed(1)} Gyr lookback<br/><em style="color:#888">AI artistic impression &middot; FLUX.2 klein</em>`;
  } catch (e: any) {
    imagineShimmer.style.display = "none";
    imagineCaption.innerHTML = `<span style="color:#f88">generation failed: ${e.message}</span>`;
  }
}

boot();

let frames = 0;
let lastFPS = performance.now();
let fps = 0;

const clock = new THREE.Clock();
const projVec = new THREE.Vector3();

const zoomVec = new THREE.Vector3();

function tick() {
  // continuous hold-zoom accrues into targetRatio
  if (holdDir !== 0) {
    const ratePerSec = holdDir < 0 ? 0.35 : 1 / 0.35; // compound per second
    const dt = 1 / 60;
    zoomTargetRatio *= Math.pow(ratePerSec, dt);
  }
  // ease toward target ratio
  if (Math.abs(zoomTargetRatio - 1) > 1e-4 && controls.enabled) {
    const smoothing = 0.18;
    const stepRatio = 1 + (zoomTargetRatio - 1) * smoothing;
    zoomVec.copy(camera.position).sub(controls.target);
    const newDist = THREE.MathUtils.clamp(zoomVec.length() * stepRatio, controls.minDistance, controls.maxDistance);
    zoomVec.setLength(newDist);
    camera.position.copy(controls.target).add(zoomVec);
    zoomTargetRatio = 1 + (zoomTargetRatio - 1) * (1 - smoothing);
  }

  // flip autoRotate on once idle threshold passed
  if (controls.enabled && !controls.autoRotate && performance.now() - lastInteraction > idleDelayMs) {
    controls.autoRotate = true;
  }
  controls.update();

  const t = clock.getElapsedTime();

  // Earth marker billboard + scale + label
  const dCam = camera.position.distanceTo(earthMarker.position);
  earthMarker.lookAt(camera.position);
  earthMarker.scale.setScalar(Math.max(dCam * 0.025, 6));
  (earthMarker.material as THREE.ShaderMaterial).uniforms.uTime.value = t;
  projVec.copy(earthMarker.position).project(camera);
  if (projVec.z < 1) {
    const sx = (projVec.x * 0.5 + 0.5) * window.innerWidth;
    const sy = (-projVec.y * 0.5 + 0.5) * window.innerHeight;
    earthLabel.style.display = "block";
    earthLabel.style.left = `${sx}px`;
    earthLabel.style.top = `${sy}px`;
  } else {
    earthLabel.style.display = "none";
  }

  if (selectionMarker.visible) {
    selectionMarker.lookAt(camera.position);
    const d = camera.position.distanceTo(selectionMarker.position);
    const s = Math.max(d * 0.045, 10);
    selectionMarker.scale.setScalar(s);
    (selectionMarker.material as THREE.ShaderMaterial).uniforms.uTime.value = t;
  }
  composer.render();

  frames++;
  const now = performance.now();
  if (now - lastFPS > 500) {
    fps = Math.round((frames * 1000) / (now - lastFPS));
    frames = 0;
    lastFPS = now;
    const dist = camera.position.length();
    hudStats.innerHTML = `${totalPoints.toLocaleString()} objects &middot; ${fps} fps<br/>camera: ${(dist / 1000).toFixed(2)} Gpc from origin`;
  }

  requestAnimationFrame(tick);
}
tick();

addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
});
