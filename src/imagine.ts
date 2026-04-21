export type ObjectInfo = {
  classKey: string;
  classLabel: string;
  z: number;
  lookbackGyr: number;
  ra: number;
  dec: number;
};

const BASE = "ultra-sharp astrophotography, deep space, dark background, high dynamic range, no text, no watermark, no overlay, no labels";

export function craftPrompt(o: ObjectInfo): string {
  const z = o.z.toFixed(2);
  const lb = o.lookbackGyr.toFixed(1);
  switch (o.classKey) {
    case "BGS":
      return `JWST-style photograph of a nearby galaxy, redshift ${z}, light traveled ${lb} billion years, visible spiral structure or warm elliptical core, dust lanes, mixed stellar populations, scattered foreground stars, ${BASE}`;
    case "LRG":
      return `Hubble Space Telescope photograph of a massive luminous red elliptical galaxy, redshift ${z}, old red stellar population, smooth diffuse glow, faint surrounding galaxies, ${lb} billion year old light, ${BASE}`;
    case "ELG":
      return `JWST photograph of a distant star-forming emission-line galaxy, redshift ${z}, bright blue knots of star formation, hydrogen alpha glow, irregular morphology, early universe, ${lb} billion year old light, ${BASE}`;
    case "QSO":
      return `cinematic artist's rendering of a distant quasar at redshift ${z}, supermassive black hole with glowing accretion disk, relativistic jets of plasma, bright blue-white core, faint host galaxy, early universe, ${lb} billion year old light, ${BASE}`;
    default:
      return `astronomical object, redshift ${z}, ${lb} billion year old light, ${BASE}`;
  }
}

export async function generateImpression(o: ObjectInfo): Promise<{ url: string; prompt: string }> {
  const prompt = craftPrompt(o);
  const res = await fetch("/api/fal/generate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ prompt, num_inference_steps: 4, image_size: "square_hd" }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error ?? `HTTP ${res.status}`);
  }
  return res.json();
}
