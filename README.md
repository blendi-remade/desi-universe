# DESI Universe

An interactive 3D viewer for the Dark Energy Spectroscopic Instrument Data Release 1. Every point on screen is a real galaxy or quasar, positioned by its spectroscopic redshift, rendered in your browser with three.js. Click any object to read its sky coordinates, redshift, comoving distance, and lookback time, then ask fal's FLUX.2 klein model to imagine what it might look like.

<p align="center">
  <img src="./docs/screenshot.png" alt="DESI Universe Explorer" width="900"/>
</p>

## What you are looking at

DESI is a robotic spectrograph on the Mayall 4m telescope at Kitt Peak. Over several years it has collected spectra from millions of galaxies and quasars across roughly a third of the sky. Every spectrum yields a precise redshift, which via a cosmological model maps to a comoving distance, which lets us place each object at a physical location in three dimensional space.

DR1 was released to the public in early 2025. This project focuses on the Large Scale Structure clustering catalogs, which are the quality cleaned subsets most useful for visualization. After quality cuts the viewer renders:

- 752,225 Bright Galaxies (BGS, z in 0.01 to 0.6)
- 280,031 Luminous Red Galaxies (LRG, z in 0.3 to 1.1)
- 190,261 Emission Line Galaxies (ELG, z in 0.6 to 1.6)
- 211,598 Quasars (QSO, z in 0.8 to 3.5)

That is 1,434,115 real spectroscopic redshifts covering up to around 11 billion years of lookback time.

## Features

- Full DR1 LSS catalogs rendered as a single scene at 100 plus FPS on modern hardware
- Color by target class or by redshift, with a continuous gradient palette
- Redshift slice mode to peel through cosmic time and watch structure appear and dissolve
- Click to inspect, which opens a tooltip with sky coordinates, redshift, comoving distance in Mpc and Gly, lookback time in Gyr, and the age of the universe at emission
- AI artist impressions per object via fal FLUX.2 klein, with prompts generated from the real class and redshift
- Cinematic intro tour on load, with captions and a skip control
- Earth marker at the coordinate origin so you always know where you are standing
- Idle auto rotation, smooth zoom buttons, and bloom post processing

## Quick start

### Prerequisites

- Node.js 20 or newer
- Python 3.9 or newer
- Around 3 GB of free disk space for the raw FITS catalogs
- Optional: a fal API key from https://fal.ai if you want the imagine feature

### 1. Clone

```bash
git clone https://github.com/blendi-remade/desi-universe.git
cd desi-universe
```

### 2. Install Node dependencies

```bash
npm install
```

### 3. Install Python dependencies

```bash
pip install -r scripts/requirements.txt
```

### 4. Download the DESI DR1 LSS catalogs

These are the four public FITS files that contain the redshifts and sky coordinates. Around 2.4 GB total.

```bash
mkdir -p data/raw
cd data/raw
BASE="https://data.desi.lbl.gov/public/dr1/vac/dr1/lss/guadalupe/v1.0/LSScats/full"
curl -O "$BASE/BGS_BRIGHT_full.dat.fits"
curl -O "$BASE/LRG_full.dat.fits"
curl -O "$BASE/ELG_LOPnotqso_full.dat.fits"
curl -O "$BASE/QSO_full.dat.fits"
cd ../..
```

Windows PowerShell equivalent:

```powershell
New-Item -ItemType Directory -Force data\raw | Out-Null
Set-Location data\raw
$base = "https://data.desi.lbl.gov/public/dr1/vac/dr1/lss/guadalupe/v1.0/LSScats/full"
curl.exe -O "$base/BGS_BRIGHT_full.dat.fits"
curl.exe -O "$base/LRG_full.dat.fits"
curl.exe -O "$base/ELG_LOPnotqso_full.dat.fits"
curl.exe -O "$base/QSO_full.dat.fits"
Set-Location ..\..
```

### 5. Preprocess the catalogs

This reads the FITS files, applies quality cuts (ZWARN equals zero, redshift in the target class range), converts sky coordinates and redshifts to comoving Cartesian positions using the Planck 2018 cosmology, and writes compact Float32 binary files plus a manifest that the browser can load directly. Output lives in `public/data/` and is around 22 MB total.

```bash
python scripts/preprocess.py
```

You should see output like this:

```
[BGS] reading BGS_BRIGHT_full.dat.fits (1094 MB)
  1,536,070 -> 752,225 after cuts
  wrote public/data/BGS.bin (12.0 MB)
...
DONE. 1,434,115 objects across 4 classes.
```

### 6. Optional: configure the imagine feature

If you want the AI artist impression feature, create a `.env` file in the project root with your fal API key:

```
FAL_KEY=your-fal-key-here
```

You can get a key at https://fal.ai after signing up. The key is loaded only on the Vite dev server side and is never sent to the browser. Without this step everything else still works, only the imagine button will return an error.

### 7. Run

```bash
npm run dev
```

Open http://localhost:5173 in a modern browser. The cinematic tour will play, then you are free to orbit, zoom, click, and explore.

## How it works

The preprocessing script reads the LSS FITS catalogs with astropy, pulls RA, Dec, and the Z_not4clus redshift column, and applies the class specific redshift cuts and ZWARN quality flag. Each surviving object is converted to comoving coordinates by taking the Planck 2018 comoving distance at z and then projecting through RA and Dec.

The browser loads each of the four `.bin` files as a single Float32 interleaved buffer with stride 4, which means the x, y, z, and redshift are all in one contiguous array that goes straight to the GPU with zero copies. Each target class is a `THREE.Points` object with a custom shader that supports two coloring modes and a redshift slice cull, plus a smooth radial alpha falloff. A bloom post pass gives the scene its cinematic feel.

Click picking uses a three.js Raycaster with a distance scaled threshold, so the pickable radius adjusts based on camera distance. On hit, we look up the point's redshift attribute, compute lookback time by linear interpolation through a precomputed table, and show the details.

The imagine feature sends the object class and redshift to a server side Vite middleware that proxies to the fal FLUX.2 klein endpoint. The client never sees your fal key.

## Tech stack

- three.js for rendering
- Vite and TypeScript for the frontend
- Python with astropy, numpy, and scipy for preprocessing
- fal FLUX.2 klein 9B for AI artist impressions
- Data from the DESI Data Release 1 public LSS catalogs

## Limitations and honest notes

- This is the LSS subset of DR1. The full `zall-pix-iron.fits` has around 18 million objects and would need a streaming level of detail approach to render interactively.
- The AI images are explicitly labeled as artistic impressions. They are not real observations. Do not use them as science.
- The redshift used is Z_not4clus from the LSS catalogs. This is the science quality redshift suitable for visualization.
- The coordinate origin is the observer. Comoving distance is the flat space distance used by cosmologists, not the light travel time distance.

## Credits and acknowledgments

### DESI

This work uses data from the Dark Energy Spectroscopic Instrument Data Release 1. If you build on this project scientifically, please follow the official DESI citation and acknowledgment policy at https://data.desi.lbl.gov and cite the DR1 paper (DESI Collaboration et al. 2025).

DESI is supported by the U.S. Department of Energy Office of Science, Office of High Energy Physics, and by the U.S. National Science Foundation. The DESI collaboration spans many institutions worldwide. The full list of member institutions and funding acknowledgments is maintained at https://www.desi.lbl.gov/collaborating-institutions. The data itself is hosted at the National Energy Research Scientific Computing Center and served through https://data.desi.lbl.gov.

### fal

The imagine this object feature uses the FLUX.2 klein 9B text to image model served through https://fal.ai. fal provides a fast hosted inference layer for open source generative models. The model itself is FLUX.2 klein by Black Forest Labs.

### Open source

Rendering is powered by three.js (https://threejs.org). The frontend is built with Vite (https://vitejs.dev). Preprocessing uses astropy (https://astropy.org), numpy, and scipy.

## License

This project's source code is released under the MIT License. The DESI data it depends on is released by the DESI collaboration under their own public data policy, and the DESI acknowledgment above applies to any derivative work that uses their catalogs.
