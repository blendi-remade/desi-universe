import * as THREE from "three";

type Caption = { t: number; text: string; hold: number };

const CAPTIONS: Caption[] = [
  { t: 0.3, text: "DESI · Data Release 1", hold: 2.2 },
  { t: 2.8, text: "1,434,115 galaxies and quasars", hold: 2.4 },
  { t: 5.4, text: "each point is a real spectroscopic redshift", hold: 2.4 },
  { t: 8.0, text: "up to 11 billion years of cosmic lookback", hold: 2.2 },
];

const DURATION = 11.0; // seconds

export type TourHandle = {
  active: () => boolean;
  stop: () => void;
};

export function runTour(
  camera: THREE.PerspectiveCamera,
  controls: { enabled: boolean; target: THREE.Vector3; update: () => void },
): TourHandle {
  let active = true;
  const start = performance.now();
  const captionEl = document.getElementById("caption")!;
  const skipEl = document.getElementById("skip-tour")!;

  controls.enabled = false;
  controls.target.set(0, 0, 0);
  skipEl.style.display = "block";

  const captionTimeouts: number[] = [];
  for (const c of CAPTIONS) {
    captionTimeouts.push(
      window.setTimeout(() => {
        if (!active) return;
        captionEl.textContent = c.text;
        captionEl.style.opacity = "1";
        window.setTimeout(() => {
          if (!active) return;
          captionEl.style.opacity = "0";
        }, c.hold * 1000);
      }, c.t * 1000),
    );
  }

  function frame() {
    if (!active) return;
    const t = (performance.now() - start) / 1000;
    const u = Math.min(t / DURATION, 1);
    // ease-out cubic
    const e = 1 - Math.pow(1 - u, 3);

    const angle = -Math.PI * 0.35 + e * Math.PI * 1.15; // sweep
    const radius = 9000 - e * 6600; // 9000 → 2400
    const elev = 2800 - e * 1950; // 2800 → 850

    camera.position.set(Math.cos(angle) * radius, elev, Math.sin(angle) * radius);
    camera.lookAt(0, 0, 0);

    if (u >= 1) {
      stop();
      return;
    }
    requestAnimationFrame(frame);
  }

  function stop() {
    if (!active) return;
    active = false;
    for (const id of captionTimeouts) clearTimeout(id);
    captionEl.style.opacity = "0";
    skipEl.style.display = "none";
    controls.enabled = true;
    controls.update();
  }

  skipEl.onclick = stop;
  requestAnimationFrame(frame);

  return { active: () => active, stop };
}
