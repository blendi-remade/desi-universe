"""
DESI DR1 LSS catalogs -> browser-ready packed Float32 point clouds.

Reads the four *_full.dat.fits files in data/raw/, applies quality cuts,
converts (RA, Dec, z) -> comoving Cartesian (Mpc) using Planck18 LCDM,
writes public/data/<key>.bin and public/data/manifest.json.
"""

from __future__ import annotations
import json
import os
import sys
from pathlib import Path

import numpy as np
from astropy.io import fits
from astropy.cosmology import Planck18

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
OUT = ROOT / "public" / "data"
OUT.mkdir(parents=True, exist_ok=True)

# key, label, filename, z_min, z_max, color (RGB 0..1), point size
CLASSES = [
    ("BGS", "Bright Galaxies", "BGS_BRIGHT_full.dat.fits", 0.01, 0.6, (1.00, 0.85, 0.55), 1.0),
    ("LRG", "Luminous Red Galaxies", "LRG_full.dat.fits", 0.3, 1.1, (1.00, 0.35, 0.35), 1.0),
    ("ELG", "Emission Line Galaxies", "ELG_LOPnotqso_full.dat.fits", 0.6, 1.6, (0.45, 0.95, 1.00), 0.9),
    ("QSO", "Quasars", "QSO_full.dat.fits", 0.8, 3.5, (0.85, 0.55, 1.00), 1.3),
]


def radec_z_to_xyzw(ra_deg: np.ndarray, dec_deg: np.ndarray, z: np.ndarray) -> np.ndarray:
    """RA/Dec/z -> (x, y, z_cart, redshift) packed Float32, shape (N, 4)."""
    d = Planck18.comoving_distance(z).value.astype(np.float32)  # Mpc
    ra = np.deg2rad(ra_deg).astype(np.float32)
    dec = np.deg2rad(dec_deg).astype(np.float32)
    cd = np.cos(dec)
    x = d * cd * np.cos(ra)
    y = d * cd * np.sin(ra)
    zc = d * np.sin(dec)
    return np.column_stack([x, y, zc, z.astype(np.float32)]).astype(np.float32)


def process_one(key, label, fname, zmin, zmax, color, size):
    path = RAW / fname
    if not path.exists():
        print(f"  MISSING: {path}", file=sys.stderr)
        return None
    print(f"[{key}] reading {fname} ({path.stat().st_size / 1e6:.0f} MB)")
    with fits.open(path, memmap=True) as hdul:
        t = hdul[1].data
        cols = {c.upper() for c in t.columns.names}
        ra_col = "RA" if "RA" in cols else "TARGET_RA"
        dec_col = "DEC" if "DEC" in cols else "TARGET_DEC"
        z_col = "Z" if "Z" in cols else ("Z_NOT4CLUS" if "Z_NOT4CLUS" in cols else "Z_RR")
        ra = np.asarray(t[ra_col], dtype=np.float64)
        dec = np.asarray(t[dec_col], dtype=np.float64)
        z = np.asarray(t[z_col], dtype=np.float64)
        zwarn = np.asarray(t["ZWARN"], dtype=np.int64) if "ZWARN" in cols else np.zeros_like(z, dtype=np.int64)

    mask = np.isfinite(ra) & np.isfinite(dec) & np.isfinite(z)
    mask &= (z > zmin) & (z < zmax)
    mask &= zwarn == 0
    n_in = len(z)
    ra, dec, z = ra[mask], dec[mask], z[mask]
    n_out = len(z)
    print(f"  {n_in:,} -> {n_out:,} after cuts (z in [{zmin}, {zmax}], ZWARN==0)")

    xyzw = radec_z_to_xyzw(ra, dec, z)
    out_file = OUT / f"{key}.bin"
    xyzw.tofile(out_file)
    print(f"  wrote {out_file.relative_to(ROOT)} ({out_file.stat().st_size / 1e6:.1f} MB)")

    return {
        "key": key,
        "label": label,
        "file": f"{key}.bin",
        "count": int(n_out),
        "color": list(color),
        "size": size,
    }


def lookback_table():
    """Precompute lookback time (Gyr) on a fine redshift grid for JS-side lookup."""
    zs = np.linspace(0.0, 4.0, 401)
    gyr = Planck18.lookback_time(zs).value.astype(float).tolist()
    return {"z": zs.round(4).tolist(), "lookback_gyr": [round(v, 4) for v in gyr]}


def main():
    entries = []
    for args in CLASSES:
        entry = process_one(*args)
        if entry is not None:
            entries.append(entry)

    manifest = {
        "units": "Mpc (comoving)",
        "cosmology": "Planck18 LCDM",
        "format": "packed Float32 [x, y, z, redshift] per point",
        "stride": 4,
        "age_gyr": float(Planck18.age(0).value),
        "lookback_table": lookback_table(),
        "classes": entries,
    }
    with open(OUT / "manifest.json", "w") as f:
        json.dump(manifest, f, indent=2)
    total = sum(e["count"] for e in entries)
    print(f"\nDONE. {total:,} objects across {len(entries)} classes.")
    print(f"Wrote {OUT / 'manifest.json'}")


if __name__ == "__main__":
    main()
