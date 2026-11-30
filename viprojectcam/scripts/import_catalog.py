#!/usr/bin/env python3
"""
Genera src/data/catalog.local.json (NO se sube al repo) a partir de CATALOG.xlsx (maestro de Visiotech).

    python3 scripts/import_catalog.py /ruta/CATALOG.xlsx

- Solo lee columnas de producto: Visiotech model, Supplier model, Category (descripción),
  Supplier, odoo status y WEB. **Nunca** copia costes, márgenes, stock ni precios.
- Filtro: WEB = Si, sin "Fin del ciclo de vida" ni "Obsoleto", marcas CCTV del brief,
  solo cámaras IP / PTZ / térmicas / LPR (fuera analógico HD, grabadores y accesorios).
- Los datos técnicos que da la descripción (MP, focal, IR, forma) se extraen; el resto se
  estima y el producto queda con `specsPending: true` hasta completarlo con Atlas o la
  ficha del fabricante. Las fichas verificadas de src/data/specs-verified.json mandan.
- Escribe también docs/catalog-import-report.local.md con el resumen y lo que falta.

Requiere: pandas, openpyxl.
"""
from __future__ import annotations

import json
import math
import re
import sys
from collections import Counter
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
OUT_JSON = ROOT / "src" / "data" / "catalog.local.json"
VERIFIED_JSON = ROOT / "src" / "data" / "specs-verified.json"
REPORT_MD = ROOT / "docs" / "catalog-import-report.local.md"

COLS = ["Visiotech model", "Supplier model", "Category", "Supplier", "odoo status", "WEB"]

# Prefijo de la referencia Visiotech + proveedor esperado (regex) → (marca, familia).
# La marca "oficial" de Visiotech está en Atlas; esto es una aproximación hasta conectarlo.
BRAND_PREFIXES: list[tuple[str, str, str, str | None]] = [
    ("THERMTEC-", r"SUNCTI", "ThermTec", None),
    ("IDS-", r"HIKVISION", "Hikvision", None),
    ("DS-", r"HIKVISION", "Hikvision", None),
    ("AE-", r"HIKVISION", "Hikvision", None),
    ("IPC-", r"HIKVISION-HILOOK", "Hikvision", "HiLook"),
    ("SF-", r"TVT|SAFIRE", "Safire Smart", None),
    ("UV-", r"UNIVIEW", "Uniview", None),
    ("MS-", r"MILESIGHT", "Milesight", None),
    ("XS-", r"DAHUA", "X-Security", None),
    ("SN-", r"SUNELL", "Sunell", None),
    ("AJ-", r"AJAX", "AJAX", None),
    ("AVI-", r"AVIGILON", "Avigilon", None),
    ("PL-", r"PELCO", "Pelco", None),
    ("VCA-", r"VCA", "VCA", None),
]

DEAD_STATUS = {"Fin del ciclo de vida", "Obsoleto"}

NOT_CAMERA = re.compile(
    r"\b(nvr|dvr|xvr|bracket|mount|soporte|accesor|accessor|junction|box\s*\d|smart box|license|licen|monitor|keyboard|"
    r"ups|cable|lens ?cover|bag|neckstrap|eyepiece|charger|batter|switch|hdd|disk|kit|monocular|binocular|visor|scope|"
    r"clip-on|recorder|server|decoder|encoder|joystick|power ?supply|housing|enclosure|illuminator|adapter|pole|"
    r"display|intercom|doorbell|alarm|sensor only|blackbody|spare|module card|parking|marketing|clip|sport camera|"
    r"body ?cam|dash ?cam|mobile)",
    re.I,
)
IS_CAMERA = re.compile(r"\b(dome|bullet|turret|ptz|pt|fisheye|thermal|camera|cam|indoorcam|outdoorcam|anpr|lpr|box camera|minidome|speed ?dome|cube|eyeball|multisensor|panoramic|panovu|traffic\w*|bispec|pinhole|tcm|positioning system|people count\w*)\b|360\s*[º°]", re.I)
ANALOG = re.compile(r"\b(hd|tvi|cvi|ahd|analog)\b", re.I)

# Resoluciones típicas por MP (estimadas: se marca specsPending)
RES_BY_MP = {1: (1280, 720), 2: (1920, 1080), 3: (2304, 1296), 4: (2688, 1520), 5: (2592, 1944), 6: (3200, 1800),
             8: (3840, 2160), 12: (4000, 3000)}
THERMAL_RES = {640: 512, 400: 300, 384: 288, 256: 192, 160: 120, 1280: 1024}


def brand_of(model: str, supplier: str):
    up = model.upper()
    for prefix, sup, brand, family in BRAND_PREFIXES:
        if up.startswith(prefix) and re.search(sup, supplier, re.I):
            return brand, family
    return None, None


def classify(desc: str, model: str):
    d = f" {desc} "
    if ANALOG.search(desc) and not re.search(r"\bip\b", desc, re.I):
        return "analogico"
    if NOT_CAMERA.search(desc) and not re.search(r"\b(bullet|dome|turret)\b.*\b\d+(\.\d+)?\s*mp\b", desc, re.I):
        return None
    if not IS_CAMERA.search(d):
        return None
    if re.search(r"thermal|térmic|termic|bispec", desc, re.I) or model.upper().startswith("THERMTEC-"):
        return "termica"
    if re.search(r"\b(anpr|lpr|traffic\w*|tcm)\b", desc, re.I):
        return "lpr"
    if re.search(r"\b(ptz|speed ?dome|positioning system)\b", desc, re.I):
        return "ptz"
    return "ip"


def form_of(desc: str, cat: str):
    for k, f in [("fisheye", "fisheye"), ("positioning", "ptz"), ("ptz", "ptz"), ("speed", "ptz"), ("turret", "turret"), ("eyeball", "turret"),
                 ("bullet", "bullet"), ("dome", "domo")]:
        if re.search(k, desc, re.I):
            return f
    return "ptz" if cat == "ptz" else "otra"


def mp_of(desc: str):
    m = re.search(r"(?:(\d)\s*x\s*)?(\d+(?:[.,]\d+)?)\s*MP", desc, re.I)
    if m:
        return float(m.group(2).replace(",", "."))
    m = re.search(r"\b(\d+(?:\.\d+)?)\s*K\b", desc)  # 4K
    if m and m.group(1) == "4":
        return 8.0
    return None


def lens_of(model: str, desc: str, brand: str, supplier_model: str):
    """Regla de lentes Visiotech (sección 6.2 del brief)."""
    for text in (model, desc):
        m = re.search(r"(\d+(?:[.,]\d+)?)\s*(?:-\s*(\d+(?:[.,]\d+)?))?\s*mm", text, re.I)
        if m:
            a = float(m.group(1).replace(",", "."))
            b = float(m.group(2).replace(",", ".")) if m.group(2) else a
            return ("varifocal" if b > a else "fija", a, b, "ficha" if text is model else "regla")
    z = re.search(r"\b(\d{1,2})\s*x\b", desc, re.I)
    if z and int(z.group(1)) >= 2 and not re.search(r"\d\s*x\s*\d+(?:\.\d+)?\s*MP", desc, re.I):
        n = int(z.group(1))
        base = 2.8 if n <= 4 else 4.8
        return ("motorizada", base, round(base * n, 1), "regla")
    if brand == "Safire Smart" and re.search(r"(^|\D)386", f"{model} {supplier_model}"):
        return ("fija", 3.6, 3.6, "regla")
    if re.search(r"\bZ\b|varifocal|motoriz", desc, re.I) or re.search(r"-I?ZS|-IZ\b|-Z\b|IZHS", model, re.I):
        return ("motorizada", 2.8, 12.0, "regla")
    return ("fija", 2.8, 2.8, "regla")


def ir_of(desc: str):
    m = re.search(r"\b(?:IR|DL|laser|láser|SL)\s*(\d+)\s*m\b", desc, re.I)
    return int(m.group(1)) if m else None


def hfov_from(sensor_w_mm: float, f_mm: float):
    return round(math.degrees(2 * math.atan(sensor_w_mm / (2 * f_mm))), 1)


def thermal_of(desc: str):
    m = re.search(r"\b(1280|640|400|384|256|160)(?:x\d+)?\b", desc, re.I)
    if not m:
        return None
    w = int(m.group(1))
    p = re.search(r"(\d+)\s*[μu]m", desc)
    pitch = int(p.group(1)) if p else 12
    return w, THERMAL_RES[w], pitch


def johnson(f_mm: float, pitch_um: float):
    """Criterio Johnson: 1,5 / 6 / 12 px sobre dimensión crítica (persona 0,75 m, vehículo 2,3 m)."""
    ifov = pitch_um * 1e-6 / (f_mm * 1e-3)
    calc = lambda size, n: int(round(size / (ifov * n)))
    return {"det": [calc(0.75, 1.5), calc(2.3, 1.5)], "rec": [calc(0.75, 6), calc(2.3, 6)], "ide": [calc(0.75, 12), calc(2.3, 12)]}


def clean(s) -> str:
    return re.sub(r"\s+", " ", str(s)).strip() if isinstance(s, str) else ""


def main(path: str):
    df = pd.read_excel(path, sheet_name="Catalog", usecols=COLS, dtype=str)
    total = len(df)
    df = df.fillna("")
    stats = Counter()
    products: dict[str, dict] = {}
    analog_by_brand = Counter()

    for _, r in df.iterrows():
        model = clean(r["Visiotech model"])
        if not model:
            continue
        if r["WEB"].strip() != "Si":
            stats["fuera: WEB = No"] += 1
            continue
        if r["odoo status"].strip() in DEAD_STATUS:
            stats["fuera: fin de ciclo / obsoleto"] += 1
            continue
        brand, family = brand_of(model, clean(r["Supplier"]))
        if not brand:
            stats["fuera: marca no CCTV del brief"] += 1
            continue
        desc = clean(r["Category"])
        cat = classify(desc, model)
        if cat == "analogico":
            analog_by_brand[brand] += 1
            stats["fuera: analógico HD"] += 1
            continue
        if cat is None:
            stats["fuera: no es cámara (grabadores, accesorios…)"] += 1
            continue

        supplier_model = clean(r["Supplier model"])
        pending = []
        lt, lmin, lmax, lsrc = lens_of(model, desc, brand, supplier_model)
        th = thermal_of(desc) if cat == "termica" else None
        mp = mp_of(desc)

        p: dict = {
            "id": model,
            "manufacturerRef": supplier_model or None,
            "brand": brand,
            "family": family,
            "description": desc,
            "category": cat,
            "form": form_of(desc, cat),
            "lens": {"type": lt, "minMm": lmin, "maxMm": lmax},
            "sources": {"lens": lsrc},
            "active": True,
            "status": clean(r["odoo status"]) or None,
        }
        if th:
            w, h, pitch = th
            sensor_w = w * pitch / 1000
            p["thermal"] = {"w": w, "h": h, "pitchUm": pitch, "johnson": johnson(lmin, pitch)}
            p["sensor"] = f"{pitch} µm"
            p["hfovDeg"] = {"atMin": hfov_from(sensor_w, lmin)}
            if lmax > lmin:
                p["hfovDeg"]["atMax"] = hfov_from(sensor_w, lmax)
            p["sources"].update({"hfov": "calculado", "resolution": "ficha"})
            vis_mp = mp or 4
            vw, vh = RES_BY_MP.get(round(vis_mp), RES_BY_MP[4])
            p["resolution"] = {"mp": vis_mp, "w": vw, "h": vh}
            pending.append("johnson de ficha")
        else:
            if cat == "termica":
                pending.append("resolución térmica")
            if mp is None:
                pending.append("resolución")
                mp = 2.0
            w, h = RES_BY_MP.get(round(mp), (round(math.sqrt(mp * 1e6 * 16 / 9)), round(math.sqrt(mp * 1e6 * 9 / 16))))
            p["resolution"] = {"mp": mp, "w": w, "h": h}
            p["sensor"] = '1/3"'
            # HFOV estimado: gran angular real ~103° a 2,8 mm (sensor 1/3" con distorsión); resto por fórmula
            eff_w = 2 * 2.8 * math.tan(math.radians(103 / 2)) if lmin <= 2.8 else 5.1 if cat == "ptz" else 4.8
            p["hfovDeg"] = {"atMin": hfov_from(eff_w, lmin)}
            if lmax > lmin:
                p["hfovDeg"]["atMax"] = hfov_from(5.1 if cat == "ptz" else 4.8, lmax)
            p["sources"].update({"hfov": "calculado", "resolution": "calculado", "sensor": "regla"})
            pending += ["sensor", "ángulo", "DORI"]
        ir = ir_of(desc)
        if ir:
            p["irM"] = ir
            p["sources"]["ir"] = "ficha"
        p["specsPending"] = pending
        products[model.upper()] = {k: v for k, v in p.items() if v is not None}
        stats[f"dentro: {cat}"] += 1

    # Fichas verificadas a mano mandan sobre lo estimado
    verified = json.loads(VERIFIED_JSON.read_text(encoding="utf-8"))
    merged = 0
    for v in verified:
        key = v["id"].upper()
        if key in products:
            base = products[key]
            products[key] = {**base, **v, "id": base["id"], "brand": base["brand"], "description": base.get("description"), "specsPending": [], "active": True}
            merged += 1
        else:
            products[key] = {**v, "specsPending": [], "notInCatalog": True, "active": False}

    out = sorted(products.values(), key=lambda p: (p["brand"], p["category"], p["id"]))
    OUT_JSON.write_text(json.dumps(out, ensure_ascii=False, indent=0) + "\n", encoding="utf-8")

    by_brand = Counter(p["brand"] for p in out)
    by_cat = Counter(p["category"] for p in out)
    pending_n = sum(1 for p in out if p.get("specsPending"))
    lines = [
        "# Importación del catálogo",
        "",
        f"Origen: `CATALOG.xlsx` ({total} filas). Generado por `scripts/import_catalog.py`.",
        "Solo se leen columnas de producto (referencia, ref. fabricante, descripción, proveedor, estado, WEB): ni costes ni precios.",
        "",
        f"**{len(out)} cámaras** en `src/data/catalog.json` · {merged} con ficha verificada · **{pending_n} con datos técnicos pendientes**.",
        "",
        "## Por marca",
        "",
        "| Marca | Cámaras | Analógicas HD descartadas |",
        "|---|---:|---:|",
        *[f"| {b} | {n} | {analog_by_brand.get(b, 0)} |" for b, n in sorted(by_brand.items())],
        "",
        "## Por categoría",
        "",
        *[f"- {c}: {n}" for c, n in sorted(by_cat.items())],
        "",
        "## Filtrado",
        "",
        *[f"- {k}: {n}" for k, n in sorted(stats.items())],
        "",
        "## Qué se ha estimado (specsPending)",
        "",
        "- **Resolución** a partir de los MP de la descripción (resolución típica por MP).",
        "- **Lente** de la referencia o la descripción; si no, regla Visiotech (2,8 mm / 2,8–12 mm / serie 386 → 3,6 mm).",
        "- **Ángulo horizontal**: 103° a 2,8 mm y fórmula de sensor 1/3\" para el resto. **DORI** calculado (EN 62676-4).",
        "- **Térmicas**: HFOV y alcances Johnson calculados con resolución, pitch y focal de la descripción.",
        "",
        "Todo esto debe sustituirse por datos de Atlas o de la ficha del fabricante (por referencia del fabricante).",
    ]
    REPORT_MD.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"{len(out)} cámaras → {OUT_JSON.relative_to(ROOT)} · informe → {REPORT_MD.relative_to(ROOT)}")
    for k, n in sorted(stats.items()):
        print(f"  {k}: {n}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
