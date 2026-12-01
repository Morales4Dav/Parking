#!/usr/bin/env python3
"""
Rellena el libro de fichas con lo descargado de la web de Visiotech (scrape_visiotech.py).

    python3 scripts/fill_from_web.py specs.json plantilla.xlsx salida.xlsx [catalog.local.json]

- Solo escribe lo que aparece en la ficha web; lo que no viene se deja vacío (nunca se inventa).
- Cada fila rellena queda con «Origen de los datos» = «Web Visiotech» y la URL en la hoja «Web».
- Añade la hoja «Web» con, por referencia: encontrada o no, campos leídos y URL.
"""
from __future__ import annotations

import json
import re
from pathlib import Path
import sys

from openpyxl import load_workbook
from openpyxl.styles import Font


def num(s: str | None) -> float | None:
    if s is None:
        return None
    s = s.strip()
    if re.fullmatch(r"\d{1,3}(\.\d{3})+", s):  # 1.471 = mil cuatrocientos setenta y uno
        s = s.replace(".", "")
    s = s.replace(",", ".")
    try:
        return float(s)
    except ValueError:
        return None


N = r"(\d+(?:[.,]\d+)?)"
RANGE = N + r"\s*[°º]?\s*(?:[~\-–]\s*" + N + r")?"


def pair(a, b):
    """Valor a focal mínima y a focal máxima a partir de un rango (ángulos: el mayor es la mínima)."""
    x, y = num(a), num(b)
    return (x, None) if y is None else (x, y)


def parse_fov(v: str):
    """→ (hfov_min_focal, hfov_max_focal, vfov_min_focal, vfov_max_focal)"""
    v = re.sub(r"(\d)\.\s*(?=[~\-–°º])", r"\1", v)
    def get(letter, word):
        for rx in (rf"\b{letter}\s*:\s*{RANGE}", rf"{word}\s*:\s*{RANGE}", rf"{RANGE}\s*[°º]?\s*\({letter}\)"):
            m = re.search(rx, v, re.I)
            if m:
                a, b = pair(m.group(1), m.group(2))
                if b is None:
                    return a, None
                return max(a, b), min(a, b)  # el ángulo es mayor con la focal mínima
        return None, None
    h = get("H", "Horizontal")
    vv = get("V", "Vertical")
    return h[0], h[1], vv[0], vv[1]


DORI_WORDS = {"D": r"Detec\w*", "O": r"Observ\w*", "R": r"Reconoc\w*", "I": r"Identifi\w*"}


def parse_dori(v: str):
    """→ {'D': (min_focal, max_focal), ...} (la distancia es menor con la focal mínima)."""
    v = re.sub(r"(\d)\.\s*(?=[~\-–])", r"\1", v)  # erratas de la web: «150.3.~400», «60.~149»
    out = {}
    for k, word in DORI_WORDS.items():
        m = re.search(rf"{RANGE}\s*m\s*\({k}\)", v) or re.search(rf"{word}\s*:\s*{RANGE}\s*m", v, re.I)
        if m:
            a, b = pair(m.group(1), m.group(2))
            out[k] = (a, None) if b is None else (min(a, b), max(a, b))
    return out if len(out) == 4 else {}


def parse_lens(v: str):
    m = re.search(rf"{RANGE}\s*mm", v, re.I)
    if not m:
        return None, None
    a, b = pair(m.group(1), m.group(2))
    return (a, None) if b is None else (min(a, b), max(a, b))


def parse_res(v: str):
    m = re.search(r"(\d{3,4})\s*[x×*]\s*(\d{3,4})", v)
    return (int(m.group(1)), int(m.group(2))) if m else (None, None)


def parse_sensor(v: str):
    m = re.search(r"(\d)\s*/\s*(\d+(?:[.,]\d+)?)\s*[\"“”″'']", v)
    return f'{m.group(1)}/{m.group(2).replace(",", ".")}"' if m else None


def parse_ir(specs: dict[str, str]):
    ir = white = None
    for k, v in specs.items():
        t = f"{k} {v}"
        if not re.search(r"ilumin|infrarroj|\bIR\b|alcance|luz", k, re.I):
            continue
        for m in re.finditer(r"(?:\bIR\b|infrarroj\w*|EXIR)[^0-9]{0,25}(\d+)\s*m\b", t, re.I):
            ir = max(ir or 0, int(m.group(1)))
        for m in re.finditer(r"luz (?:blanca|cálida|calida|visible)[^0-9]{0,25}(\d+)\s*m\b", t, re.I):
            white = max(white or 0, int(m.group(1)))
        if ir is None and re.search(r"infrarroj|\bIR\b", k, re.I):
            m = re.search(r"(\d+)\s*m\b", v)
            if m:
                ir = int(m.group(1))
    return ir or white


def first(specs, rx, exclude=None):
    for k, v in specs.items():
        if re.search(rx, k, re.I) and not (exclude and re.search(exclude, k, re.I)):
            return v
    return None


def extract(specs: dict[str, str], thermal: bool) -> dict:
    """Campos del libro de fichas (claves de fichas_workbook) a partir de la tabla de la web."""
    o: dict = {}
    if thermal:
        res = first(specs, r"resoluci\w*.*t[ée]rmic|t[ée]rmic\w*.*resoluci") or first(specs, r"resoluci\w* m[áa]xima del sensor")
        if res:
            o["tw"], o["th"] = parse_res(res)
        pv = first(specs, r"pitch|tama[ñn]o del p[íi]xel|p[íi]xel")
        if pv:
            m = re.search(r"(\d+(?:[.,]\d+)?)\s*[μµu]m", pv)
            if m:
                o["tpitch"] = num(m.group(1))
        lens = first(specs, r"lente t[ée]rmic|distancia focal") or first(specs, r"^lente$|^óptica|^optica", r"visible")
        if lens and re.search(r"t[ée]rmic\w*\s*:", lens, re.I):
            lens = re.split(r"t[ée]rmic\w*\s*:", lens, flags=re.I)[1]
        elif lens and "(Term" in lens:
            lens = lens.split("(Term")[0].split("/")[-1].split("·")[-1]
        if lens:
            o["tf"], _ = parse_lens(lens)
        fov = first(specs, r"[áa]ngulo de visi[óo]n t[ée]rmic") or first(specs, r"[áa]ngulo de visi[óo]n", r"visible")
        if fov:
            o["thfov"] = parse_fov(fov)[0]
        jk = {("detec", "human"): "jdp", ("detec", "veh"): "jdv", ("reconoc", "human"): "jrp", ("reconoc", "veh"): "jrv", ("identif", "human"): "jip", ("identif", "veh"): "jiv"}
        for k, v in specs.items():
            kl = k.lower()
            val = re.search(r"(\d{1,3}(?:\.\d{3})+|\d+)\s*m", v)
            if not val:
                continue
            if "vca" in kl or "analít" in kl or "analit" in kl:
                if "human" in kl or "persona" in kl:
                    o["capm"] = num(val.group(1))
                elif "veh" in kl:
                    o["cavm"] = num(val.group(1))
                continue
            if "fuego" in kl:
                continue
            for (a, b), key in jk.items():
                if a in kl and b in kl and key not in o:
                    o[key] = num(val.group(1))
    else:
        s = first(specs, r"^sensor", r"t[ée]rmic")
        if s and parse_sensor(s):
            o["sensor"] = parse_sensor(s)
        res = first(specs, r"resoluci", r"t[ée]rmic")
        if res:
            o["w"], o["h"] = parse_res(res)
        lens = first(specs, r"^[óo]ptica|^lente|distancia focal", r"t[ée]rmic")
        if lens:
            o["fmin"], o["fmax"] = parse_lens(lens)
        fov = first(specs, r"[áa]ngulo de visi[óo]n|fov", r"t[ée]rmic")
        if fov:
            o["hmin"], o["hmax"], o["vmin"], o["vmax"] = parse_fov(fov)
        dori = first(specs, r"\bDORI\b")
        if dori:
            d = parse_dori(dori)
            for k, (a, b) in d.items():
                o[f"{k}min"] = a
                if b is not None:
                    o[f"{k}max"] = b
        ir = parse_ir(specs)
        if ir:
            o["ir"] = ir
    return {k: v for k, v in o.items() if v not in (None, "")}


EXPLICIT_MM = re.compile(r"\d+(?:[.,]\d+)?\s*(?:-\s*\d+(?:[.,]\d+)?)?\s*mm", re.I)
CODE = re.compile(r"[-/(]\d{4,5}(?=$|[-/)])")


def _ic():
    import importlib.util
    spec = importlib.util.spec_from_file_location("ic", Path(__file__).with_name("import_catalog.py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)  # type: ignore[union-attr]
    return mod


def lens_conflict(product: dict | None, vals: dict) -> str | None:
    """Qué focal manda:
    - la escrita en la referencia (2.8mm, 0400, 0832, AF28…) manda sobre la web si se contradicen (se avisa);
    - Safire serie 386 → 3,6 mm siempre;
    - si la referencia no lleva focal, manda la web (p. ej. X-Security de 3,6 mm). La regla Visiotech
      (fija sin focal → 2,8 mm) solo queda cuando la web tampoco la da."""
    if not product or product.get("category") == "termica":
        return None
    if product.get("category") == "ptz" and re.search(r"tandem", product.get("description", ""), re.I):
        return None  # en las tándem la focal de la referencia es la de la panorámica
    a = vals.get("fmin") or vals.get("tf")
    if a is None:
        return None
    b = vals.get("fmax") or a
    global _IC
    try:
        _IC
    except NameError:
        _IC = _ic()
    kind, lo, hi, src = _IC.lens_of(product["id"], product.get("description", ""), product.get("brand", ""), product.get("manufacturerRef", "") or "")
    is386 = product.get("brand") == "Safire Smart" and re.search(r"(^|\D)386", f"{product['id']} {product.get('manufacturerRef', '')}")
    if src != "ficha" and not is386:
        return None
    if product.get("category") == "termica" and src != "ficha":
        return None
    if abs(a - lo) > 0.15 or abs(b - hi) > 0.15:
        fmt = lambda x, y: f"{x:g}" if y == x else f"{x:g}–{y:g}"
        why = "serie 386 de Safire → 3,6 mm" if is386 and src != "ficha" else f"se deja la de la referencia, {fmt(lo, hi)} mm"
        return f"lente: la web dice {fmt(a, b)} mm ({why})"
    return None


def sanity(vals: dict) -> list[str]:
    """Descarta datos de la web que no pueden ser ciertos y devuelve los avisos."""
    import math
    warns = []
    for side in ("min", "max"):
        d = [vals.get(f"{k}{side}") for k in "DORI"]
        if all(x is not None for x in d):
            D, O, R, I = d
            if not (D >= O >= R >= I > 0) or not (6 <= D / I <= 14):
                warns.append(f"DORI incoherente en la web ({side}: D {D:g} · O {O:g} · R {R:g} · I {I:g}); no se usa")
                for k in "DORI":
                    vals.pop(f"{k}{side}", None)
    if any(w.startswith("DORI") and "min" in w for w in warns):
        for k in "DORI":
            vals.pop(f"{k}max", None)
    f, h = vals.get("fmin"), vals.get("hmin")
    if f and h and f >= 2 and h < 150:
        width = 2 * f * math.tan(math.radians(h / 2))
        if not (1 <= width <= 14):
            warns.append(f"ángulo {h:g}° imposible con {f:g} mm (sensor de {width:.1f} mm); no se usa")
            for k in ("hmin", "hmax", "vmin", "vmax"):
                vals.pop(k, None)
    return warns


def main(specs_path: str, template: str, out: str, catalog_path: str | None = None):
    sys.path.insert(0, __file__.rsplit("/", 1)[0])
    from fichas_workbook import CAM_COLS, TH_COLS

    web = json.load(open(specs_path, encoding="utf-8"))
    catalog = {p["id"]: p for p in json.load(open(catalog_path, encoding="utf-8"))} if catalog_path else {}
    wb = load_workbook(template)
    report = [("Ref. Visiotech", "Hoja", "Ficha web", "Campos leídos", "Avisos", "URL")]
    stats = {"filas": 0, "con_ficha": 0, "rellenas": 0}
    for sheet, cols, thermal in (("Cámaras", CAM_COLS, False), ("Térmicas", TH_COLS, True)):
        ws = wb[sheet]
        head = [c.value for c in ws[1]]
        col_of = {k: head.index(h) + 1 for h, _w, g, k in cols if g == "in" and k and h in head}
        origen = head.index("Origen de los datos") + 1
        for r in range(2, ws.max_row + 1):
            ref = ws.cell(row=r, column=1).value
            if not ref:
                continue
            stats["filas"] += 1
            rec = web.get(ref)
            ok = bool(rec and rec.get("specs") and rec.get("match"))
            if not ok:
                report.append((ref, sheet, "no encontrada" if rec else "sin descargar", "", "", (rec or {}).get("url", "")))
                continue
            stats["con_ficha"] += 1
            vals = extract(rec["specs"], thermal)
            warns = []
            lw = lens_conflict(catalog.get(ref), vals)
            if lw:
                warns.append(lw)
                for k in ("fmin", "fmax", "tf"):
                    vals.pop(k, None)
            warns += sanity(vals)
            warn = " | ".join(warns)
            written = []
            for k, v in vals.items():
                if k in col_of:
                    cell = ws.cell(row=r, column=col_of[k])
                    cell.value = v
                    cell.font = Font(color="0F172A")
                    written.append(k)
            if written:
                stats["rellenas"] += 1
                ws.cell(row=r, column=origen).value = "Web Visiotech"
            report.append((ref, sheet, "sí", ", ".join(written), warn or "", rec["url"]))
            if warn:
                stats["avisos"] = stats.get("avisos", 0) + 1
    rs = wb.create_sheet("Web")
    for row in report:
        rs.append(row)
    rs.column_dimensions["A"].width = 34
    rs.column_dimensions["D"].width = 60
    rs.column_dimensions["E"].width = 60
    rs.column_dimensions["F"].width = 90
    wb.save(out)
    print(json.dumps(stats))


if __name__ == "__main__":
    if len(sys.argv) not in (4, 5):
        sys.exit(__doc__)
    main(*sys.argv[1:])
