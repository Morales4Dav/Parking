#!/usr/bin/env python3
"""
Fotos pequeñas de producto (THUMB de Atlas) para la app.

    python3 -I scripts/thumbs.py <excel|csv|carpeta|zip> src/data/catalog.local.json

- Excel/CSV con una columna de referencia y otra con la URL de la foto: se descargan.
- Carpeta o zip con imágenes cuyo nombre es la referencia (p. ej. «DS-2CD2143G2-I(2.8mm).jpg»).
Cada foto se deja en 240 px máx., JPEG, en src/data/thumbs.local/ (no se sube al repositorio) y se apunta en
src/data/thumbs.local/index.json; web_extras.py la vuelve a poner en el catálogo al regenerarlo.
"""
from __future__ import annotations

import io
import json
import re
import ssl
import sys
import urllib.request
import zipfile
from pathlib import Path

from PIL import Image

OUT = Path("src/data/thumbs.local")
CA = "/root/.ccr/ca-bundle.crt"
MAX = 240


def norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]", "", str(s).lower())


def slug(ref: str) -> str:
    return re.sub(r"[^A-Za-z0-9.-]+", "_", ref).strip("_")[:120] + ".jpg"


def save(img_bytes: bytes, ref: str) -> str:
    im = Image.open(io.BytesIO(img_bytes))
    if im.mode in ("RGBA", "LA", "P"):
        im = im.convert("RGBA")
        bg = Image.new("RGB", im.size, "white")
        bg.paste(im, mask=im.split()[-1])
        im = bg
    else:
        im = im.convert("RGB")
    im.thumbnail((MAX, MAX))
    name = slug(ref)
    im.save(OUT / name, "JPEG", quality=82, optimize=True)
    return name


def rows_from_table(path: Path):
    if path.suffix.lower() in (".xlsx", ".xlsm"):
        from openpyxl import load_workbook
        ws = load_workbook(path, read_only=True, data_only=True).active
        rows = [[c for c in r] for r in ws.iter_rows(values_only=True)]
    else:
        import csv
        rows = list(csv.reader(path.read_text(encoding="utf-8-sig").splitlines(), delimiter=";" if ";" in path.read_text(encoding="utf-8-sig")[:500] else ","))
    head = [str(h or "").lower() for h in rows[0]]
    ri = next(i for i, h in enumerate(head) if re.search(r"ref|producto|c[óo]digo|sku", h))
    ui = next(i for i, h in enumerate(head) if re.search(r"thumb|url|imagen|foto|image", h))
    for r in rows[1:]:
        if r and r[ri] and r[ui]:
            yield str(r[ri]).strip(), str(r[ui]).strip()


def main(src: str, catalog_path: str):
    OUT.mkdir(parents=True, exist_ok=True)
    cat = json.loads(Path(catalog_path).read_text(encoding="utf-8"))
    by_norm = {}
    for p in cat:
        for k in (p["id"], p.get("displayRef"), p.get("manufacturerRef")):
            if k:
                by_norm.setdefault(norm(k), p["id"])
    index_path = OUT / "index.json"
    index = json.loads(index_path.read_text(encoding="utf-8")) if index_path.exists() else {}
    ok = miss = fail = 0
    path = Path(src)
    if path.suffix.lower() in (".xlsx", ".xlsm", ".csv"):
        ctx = ssl.create_default_context(cafile=CA) if Path(CA).exists() else ssl.create_default_context()
        for ref, url in rows_from_table(path):
            pid = by_norm.get(norm(ref))
            if not pid:
                miss += 1
                continue
            try:
                req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (Viprojectcam)"})
                with urllib.request.urlopen(req, context=ctx, timeout=30) as r:
                    index[pid] = {"file": save(r.read(), pid), "src": url}
                ok += 1
            except Exception as e:  # noqa: BLE001
                fail += 1
                print("  no se pudo:", ref, e)
    else:
        files = []
        if path.suffix.lower() == ".zip":
            z = zipfile.ZipFile(path)
            files = [(Path(n).stem, z.read(n)) for n in z.namelist() if re.search(r"\.(jpe?g|png|webp|gif)$", n, re.I)]
        else:
            files = [(f.stem, f.read_bytes()) for f in path.rglob("*") if re.search(r"\.(jpe?g|png|webp|gif)$", f.name, re.I)]
        for stem, data in files:
            pid = by_norm.get(norm(re.sub(r"(_thumb|-thumb|_small)$", "", stem, flags=re.I)))
            if not pid:
                miss += 1
                continue
            try:
                index[pid] = {"file": save(data, pid)}
                ok += 1
            except Exception as e:  # noqa: BLE001
                fail += 1
                print("  no se pudo:", stem, e)
    index_path.write_text(json.dumps(index, ensure_ascii=False, indent=0), encoding="utf-8")
    apply_index(cat, index)
    Path(catalog_path).write_text(json.dumps(cat, ensure_ascii=False, indent=0) + "\n", encoding="utf-8")
    size = sum(f.stat().st_size for f in OUT.glob("*.jpg"))
    print(json.dumps({"fotos": ok, "sin_referencia_en_catalogo": miss, "fallidas": fail, "con_foto": len(index), "MB": round(size / 1e6, 1)}))


def apply_index(cat: list, index: dict):
    for p in cat:
        t = index.get(p["id"])
        if t:
            p["thumb"] = t["file"]
            if t.get("src"):
                p["thumbSrc"] = t["src"]


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(*sys.argv[1:])
