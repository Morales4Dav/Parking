#!/usr/bin/env python3
"""
Saca el consumo eléctrico de cada cámara de su ficha web (la tabla que descarga scrape_visiotech.py)
y lo guarda en el catálogo como `power`.

    python3 scripts/power_from_web.py specs.json src/data/catalog.local.json

Formatos que se ven en las fichas:
  "DC 12 V / 500 mA / 5.9 W máx. · PoE IEEE802.3af"          → máx. 5,9 W
  "12 V ± 20%, 1 A · PoE 802.3at/af"                          → máx. 12 W (V × A, a revisar si es mucho)
  "Típico: 2.5W (IR off, 12VDC) · Max: 6.0W (IR on, 12VDC)"   → día 2,5 W · máx. 6 W
  "Max. 12.95 W/9 W (IR on/off)"                              → máx. 12,95 W · día 9 W
  "<5W (sin IR ni calefactor)"                                → día 5 W
  "DC12V max. 13.2W · PoE max. 15.6W"                         → máx. 13,2 W (el de 12 V: es como va desde un kit solar)
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

NUM = r"(\d+(?:[.,]\d+)?)"
KEYS = re.compile(r"consum|alimentaci|potencia", re.I)
SKIP = re.compile(r"salida|conector|redundante|panel solar", re.I)


def f(s: str) -> float:
    return float(s.replace(",", "."))


def power_text(specs: dict[str, str]) -> str:
    """Los campos de consumo; primero «Consumo», luego «Alimentación»."""
    ks = [k for k in specs if KEYS.search(k) and not SKIP.search(k)]
    ks.sort(key=lambda k: 0 if re.search(r"consum|potencia", k, re.I) else 1)
    return " · ".join(specs[k] for k in ks)


def dc_part(text: str) -> str:
    """Quita lo que se refiere a PoE si hay dato a 12 V antes (desde un kit solar va a 12 V)."""
    m = re.search(r"(?:^|[·,;/]|\s-)\s*PoE\b", text, re.I)
    if m and re.search(NUM + r"\s*W", text[: m.start()], re.I):
        return text[: m.start()]
    return text


def parse(text: str) -> dict | None:
    if not text:
        return None
    text = text.replace("А", "A")  # a veces viene la A cirílica
    t = dc_part(text)
    out: dict = {}
    # «12.95 W/9 W (IR on/off)»
    m = re.search(NUM + r"\s*W?\s*/\s*" + NUM + r"\s*W\s*\(\s*IR\s*on\s*/\s*off", t, re.I)
    if m:
        out["maxW"], out["dayW"] = f(m.group(1)), f(m.group(2))
    else:
        for m in re.finditer(r"(?:(típic\w*|typical|max\w*|máx\w*|<|≤)\s*[.:]?\s*)?" + NUM + r"\s*W\b\s*(\([^)]*\)|máx\w*\.?|max\w*\.?)?", t, re.I):
            pre, val, post = (m.group(1) or "").lower(), f(m.group(2)), (m.group(3) or "").lower()
            ctx = pre + " " + post
            before = t[max(0, m.start() - 45): m.start()].lower()
            if val <= 0 or val > 400 or "poe" in post or re.search(r"reposo|standby|espera|sleep|hibern", before[-25:]):
                continue
            if re.search(r"medi[oa]|average|promedio", before) and not re.search(r"máx|max", pre):
                out.setdefault("avgW", val)
            elif re.search(r"ir\s*off|sin\s*ir|típic|typical", ctx):
                out.setdefault("dayW", val)
            elif re.search(r"ir\s*on|máx|max", ctx):
                out.setdefault("maxW", val)
            elif pre in ("<", "≤"):
                out.setdefault("maxW", val)
            else:
                out.setdefault("maxW", val)
    if out:
        out["src"] = "ficha"
    else:
        # V × A
        a = re.search(NUM + r"\s*(mA|A)\b", t)
        if not a:
            return None
        amps = f(a.group(1)) / (1000 if a.group(2) == "mA" else 1)
        v = re.search(NUM + r"\s*V", t)
        volts = f(v.group(1)) if v else 12.0
        if volts > 60:  # 230 V AC u otra cosa rara
            return None
        out = {"maxW": round(volts * amps, 1), "src": "va"}
    if "avgW" in out and "maxW" in out and out["maxW"] == out["avgW"]:
        del out["maxW"]
    if "dayW" in out and "maxW" in out and out["dayW"] > out["maxW"]:
        out["dayW"], out["maxW"] = out["maxW"], out["dayW"]
    # Tensión: ¿admite 12 V DC (lo que dan los kits solares)? ¿solo PoE?
    if re.search(r"(?<!\d)12\s*V|DC\s*12|(?<!\d)(9|10|11)\s*[~-]\s*\d+\s*V", text, re.I):
        out["dc12"] = True
    elif re.search(r"(?<!\d)24\s*V|DC\s*24", text, re.I):
        out["dc24"] = True
    elif re.search(r"PoE", text, re.I):
        out["poeOnly"] = True
    out["text"] = text[:200]
    return out


def main(specs_path: str, catalog_path: str):
    specs = json.loads(Path(specs_path).read_text(encoding="utf-8"))
    cat = json.loads(Path(catalog_path).read_text(encoding="utf-8"))
    n = {"ficha": 0, "va": 0, "sin": 0, "revisar": 0}
    for p in cat:
        rec = specs.get(p["id"]) or {}
        pw = parse(power_text(rec.get("specs") or {})) if rec.get("match") else None
        if not pw:
            p.pop("power", None)
            n["sin"] += 1
            continue
        # Sospechoso: lo que da la fuente recomendada, no la cámara
        lim = 90 if p.get("form") == "ptz" or p.get("category") == "ptz" else 25
        if pw["src"] == "va" and pw.get("maxW", 0) > lim:
            pw["review"] = True
            n["revisar"] += 1
        p["power"] = pw
        n[pw["src"]] += 1
    Path(catalog_path).write_text(json.dumps(cat, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(json.dumps(n))


if __name__ == "__main__":
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
