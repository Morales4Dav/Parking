#!/usr/bin/env python3
"""
Añade a nvr.local.json los datos de la web de Visiotech que hacen falta para recomendar grabador:
ancho de banda de entrada (Mbps), bahías de disco y TB máximo por disco.

    python3 -I scripts/nvr_extras.py nvr_specs.json src/data/nvr.local.json

nvr_specs.json sale de scripts/scrape_visiotech.py con nvr.local.json como lista de referencias.
Si la ficha da dos anchos de banda (con y sin IA), se toma el menor.
"""
import json
import re
import sys


def num(s):
    return float(s.replace(",", "."))


def in_mbps(s):
    if not s:
        return None
    vals = []
    for m in re.finditer(r"(\d+(?:[.,]\d+)?)\s*Mbps\s*(?:de\s*)?(entrada|record|grabaci)", s, re.I):
        vals.append(num(m.group(1)))
    for m in re.finditer(r"(?:Entrante|entrada)\s*:?\s*(?:Hasta\s*)?(\d+(?:[.,]\d+)?)\s*Mbps", s, re.I):
        vals.append(num(m.group(1)))
    if not vals:
        m = re.search(r"(\d+(?:[.,]\d+)?)\s*Mbps", s)
        if m:
            vals.append(num(m.group(1)))
    return min(vals) if vals else None


def main(specs_path, nvr_path):
    specs = json.load(open(specs_path, encoding="utf-8"))
    nvrs = json.load(open(nvr_path, encoding="utf-8"))
    n = 0
    for v in nvrs:
        s = (specs.get(v["id"]) or {}).get("specs") or {}
        bw = in_mbps(s.get("Ancho de banda entrante") or s.get("Ancho de banda total") or s.get("Ancho de banda"))
        if bw:
            v["inMbps"] = bw
            n += 1
        st = s.get("Almacenamiento interno") or ""
        m = re.search(r"(\d+)\s*x?\s*HDD", st, re.I)
        if m:
            v["hdd"] = int(m.group(1))
        m = re.search(r"hasta\s*(\d+)\s*TB", st, re.I)
        if m:
            v["hddMaxTB"] = int(m.group(1))
    json.dump(nvrs, open(nvr_path, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    print(f"{n}/{len(nvrs)} con ancho de banda")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
