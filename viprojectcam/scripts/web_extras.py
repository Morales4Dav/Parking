#!/usr/bin/env python3
"""
Completa el catálogo con lo que solo dice la web de Visiotech (después de import_catalog.py):

- `lpr`: la cámara lee matrículas aunque en el CATALOG no esté en la categoría LPR
  (PTZ y bullets con «Reconocimiento de matrículas», «ANPR», «LPR (captura de matrícula)»…).
- `channels`: segundo canal de las cámaras que graban DOS canales:
    · PTZ tándem: lente panorámica fija + PTZ (cada una se orienta por separado).
    · Térmicas bi-espectro: canal visible junto al térmico (miran a la vez).
    · Cámaras «Canal 1 / Canal 2» (p. ej. 14–45 mm + 4 mm) y domos dobles.
    · PT de interior/solares tándem: lente fija + lente PT.
  Las panorámicas «PanoVu» de dos lentes que empalman una sola imagen NO cuentan: son un canal.

    python3 -I scripts/web_extras.py specs.json src/data/catalog.local.json
"""
from __future__ import annotations

import importlib.util
import json
import re
import sys
from pathlib import Path

_spec = importlib.util.spec_from_file_location("fw", Path(__file__).with_name("fill_from_web.py"))
fw = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(fw)  # type: ignore[union-attr]

LPR = re.compile(r"\bLPR\b|ANPR|matr[íi]cula", re.I)
LPR_NOT = re.compile(r"b[úu]squeda|AcuSeek|AcuSearch", re.I)
TWO = re.compile(
    r"canal 2|tandem|bi-?espectr|bispect|\+\s*\d+ ?MP|2 ?lentes|doble lente|2 sensores|\bdual\b(?![\s-]*(?:light|luz))|(?<![.\d])2\s?x\s?\d+(?:\.\d)?\s?MP|\d Lentes:|(?<![.\d])2\s*x\s*\d+(?:[.,]\d+)?\s*mm|ocupa 2\s?CH",
    re.I,
)
SINGLE = re.compile(r"panovu|empalme|equivale a una [úu]nica (?:imagen|c[áa]mara)|dos lentes en una|lente dual|people counting|\(180\s*[°º]\)", re.I)
BISPECT = r"sensor (visible|[óo]ptico)|resoluci[óo]n sensor (visible|[óo]ptico)|lente visible|fov - [óo]ptico"

STD_RES = {2: (1920, 1080), 3: (2304, 1296), 4: (2688, 1520), 5: (2880, 1620), 6: (3200, 1800), 8: (3840, 2160)}


def seg(v: str | None, label: str, others: str) -> str | None:
    """Trozo de `v` que corresponde a la etiqueta (p. ej. «Panorámico: …» hasta la siguiente etiqueta)."""
    if not v:
        return None
    m = re.search(rf"(?:{label})[^:·]*:", v, re.I)
    if m:
        rest = v[m.end():]
        n = re.search(rf"(?:^|·)\s*(?:{others})[^:·]*:", rest, re.I)
        return rest[: n.start()] if n else rest
    # formato «35 mm (Term) / 14.8 mm (Opt)»
    for part in re.split(r"\s/\s|·", v):
        if re.search(rf"\((?:{label})[^)]*\)", part, re.I):
            return part
    return None


def first(specs: dict, rx: str, exclude: str | None = None):
    return fw.first(specs, rx, exclude)


def mp_res(text: str | None):
    if not text:
        return None
    w, h = fw.parse_res(text)
    if w:
        return w, h
    m = re.search(r"(\d+(?:[.,]\d+)?)\s*(?:Megap|MP|Mpx)", text, re.I)
    if m:
        mp = round(float(m.group(1).replace(",", ".")))
        return STD_RES.get(mp)
    return None


def build_channel(specs: dict, p: dict, label: str, others: str, kind: str, linked: bool, ptz: bool) -> dict:
    """Canal 2 a partir de los campos de la web; lo que no venga se copia del canal 1 y se marca estimado."""
    g = lambda rx, ex=None: seg(first(specs, rx, ex), label, others)
    ch: dict = {"kind": kind, "linked": linked}
    pend = []
    # Lente
    lens_txt = first(specs, r"lente (visible|[óo]ptic)") or first(specs, rf"^(?:lente|[óo]ptica)s?\s+(?:{label})") or g(r"^lente|^[óo]ptica")
    a, b = fw.parse_lens(lens_txt or "")
    if not a and kind == "panoramica":
        # «PTZ - 4.8~120mm · L. Fija - 4mm» o código Uniview «-F40C» (4 mm)
        full = first(specs, r"^lente|^[óo]ptica") or ""
        m = re.search(r"(?:fij\w*|panor\w*)[^0-9·]{0,12}(\d+(?:[.,]\d+)?)\s*mm", full, re.I) or re.search(r"-F(\d)(\d)C?\b", p["id"])
        if m:
            a = float(m.group(1).replace(",", ".")) if m.lastindex == 1 else int(m.group(1)) + int(m.group(2)) / 10
    if a:
        ch["lens"] = {"type": "motorizada" if b and b > a else "fija", "minMm": a, "maxMm": b or a}
    else:
        pend.append("lente")
    # Ángulo
    fov_txt = first(specs, r"[áa]ngulo visi[óo]n visible|fov - [óo]ptico") or g(r"[áa]ngulo de visi[óo]n|fov|campo de visi")
    fov_txt = re.sub(r"\s*±\s*\d+(?:[.,]\d+)?", "", fov_txt or "")
    hmin, hmax, vmin, vmax = fw.parse_fov(fov_txt or "")
    if hmin:
        ch["hfovDeg"] = {"atMin": hmin, **({"atMax": hmax} if hmax else {})}
        if vmin:
            ch["vfovDeg"] = {"atMin": vmin, **({"atMax": vmax} if vmax else {})}
    else:
        pend.append("ángulo")
    # Resolución y sensor
    res = mp_res(first(specs, r"resoluci[óo]n sensor (visible|[óo]ptic)")) or mp_res(first(specs, r"resoluci[óo]n.*cada lente")) or mp_res(g(r"resoluci")) or mp_res(first(specs, r"sensor [óo]ptico"))
    if res:
        ch["resolution"] = {"mp": round(res[0] * res[1] / 1e6, 1), "w": res[0], "h": res[1]}
    else:
        pend.append("resolución")
    sen = first(specs, r"sensor (visible|[óo]ptic)") or g(r"sensor de imagen") or ""
    ch["sensor"] = fw.parse_sensor(sen) or fw.parse_sensor(first(specs, r"^sensor de imagen") or "") or '1/2.8"'
    # DORI
    dori_txt = first(specs, r"dori - [óo]ptico") or g(r"^dori")
    d = fw.parse_dori(dori_txt or "")
    if d:
        ch["dori"] = {"atMin": {k: v[0] for k, v in d.items()}}
        if all(v[1] for v in d.values()):
            ch["dori"]["atMax"] = {k: v[1] for k, v in d.items()}
    if ptz:
        ch["ptz"] = True
    # Lo que falte se toma del canal 1 (o la regla: panorámica de tándem = 2,8 mm)
    if "lens" not in ch:
        ch["lens"] = {"type": "fija", "minMm": 2.8, "maxMm": 2.8} if kind == "panoramica" else dict(p["lens"])
    if "resolution" not in ch and kind != "visible":
        ch["resolution"] = dict(p["resolution"])
    if pend:
        ch["pending"] = pend
    return ch


def multi_lens(specs: dict, p: dict) -> list[dict] | None:
    """«3 Lentes: 4/12/25 mm» o «Lente 2.8/4 mm en 1» con un canal por lente: FOV y DORI van por «12 mm: …»."""
    lens = first(specs, r"^lente|^[óo]ptica") or ""
    m = re.search(r"(?:\d\s*lentes\s*:\s*|lente\s+)((?:\d+(?:\.\d+)?/)+\d+(?:\.\d+)?)\s*mm", lens, re.I)
    if not m:
        return None
    focals = [float(x) for x in m.group(1).split("/")]
    fov = first(specs, r"[áa]ngulo de visi[óo]n|fov") or ""
    dori = first(specs, r"^dori") or ""
    res = first(specs, r"resoluci") or ""
    out = []
    for i, f in enumerate(focals[1:], start=2):
        lab = re.escape(f"{f:g}") + r"\s*mm"
        others = "|".join(re.escape(f"{x:g}") + r"\s*mm" for x in focals if x != f)
        ch = {"kind": "segunda", "linked": True, "lens": {"type": "fija", "minMm": f, "maxMm": f}, "sensor": p.get("sensor")}
        hmin, _, vmin, _ = fw.parse_fov(seg(fov, lab, others) or "")
        if hmin:
            ch["hfovDeg"] = {"atMin": hmin}
            if vmin:
                ch["vfovDeg"] = {"atMin": vmin}
        d = fw.parse_dori(seg(dori, lab, others) or "")
        if d:
            ch["dori"] = {"atMin": {k: v[0] for k, v in d.items()}}
        r = mp_res(seg(res, rf"canal {i}", r"canal \d")) or (p["resolution"]["w"], p["resolution"]["h"])
        ch["resolution"] = {"mp": round(r[0] * r[1] / 1e6, 1), "w": r[0], "h": r[1]}
        out.append(ch)
    return out


def channel_for(ref: str, p: dict, specs: dict) -> dict | list | None:
    optical = {k: v for k, v in specs.items() if re.search(r"lente|[óo]ptica|sensor|resoluci|fov|[áa]ngulo|campo de visi", k, re.I)}
    txt = p.get("description", "") + " " + " ".join(f"{k}: {v}" for k, v in optical.items())
    cat, form = p.get("category"), p.get("form")
    desc = p.get("description", "")
    if cat != "termica" and (not TWO.search(txt) or SINGLE.search(txt)):
        return None
    if cat == "termica":
        # Bi-espectro: canal visible que mira donde la térmica (en las PTZ térmicas, el zoom visible)
        lens_v = first(specs, r"^lente|^[óo]ptica") or ""
        if not (first(specs, BISPECT) or re.search(r"\((?:opt|vis)|[óo]ptic[oa]\s*:", lens_v, re.I) or re.search(r"bispec|bi-espec|\+ ?\d+ ?MP", desc, re.I)):
            return None
        ch = build_channel(specs, p, r"opt|vis|[óo]ptic|visible", r"term|t[ée]rmic", "visible", True, form == "ptz")
        ch.setdefault("resolution", {"mp": 4, "w": 2688, "h": 1520})
        ch["pending"] = [x for x in ch.get("pending", []) if x != "resolución"]
        if not ch["pending"]:
            ch.pop("pending")
        if p.get("irM"):
            ch["irM"] = p["irM"]
        return ch
    if cat == "ip" and re.search(r"180\s*°", desc):
        return None  # panorámica de 180° de dos sensores empalmados: un canal
    if form == "ptz" or cat == "ptz":
        if not re.search(r"tandem|panor|\+\s*\d+ ?MP|2\s?x\s?\d+(?:\.\d)?\s?MP", desc + " " + " ".join(specs.values()), re.I):
            return None
        # Tándem: el canal 1 es el PTZ; el 2, la panorámica fija
        ch = build_channel(specs, p, r"panor|fija", r"ptz|detalle|varifocal", "panoramica", False, False)
        # Si el ángulo del canal 1 (PTZ) es en realidad el de la panorámica, se recalcula con su sensor
        h = (p.get("hfovDeg") or {}).get("atMin")
        if h and h > 80 and p["lens"]["minMm"] >= 3.5:
            import math
            sw = {'1/2.7"': 5.3, '1/2.8"': 5.1, '1/1.8"': 7.2, '1/2"': 6.4, '1/3"': 4.8, '1/2.5"': 5.76}.get(p.get("sensor"), 5.1)
            fov = lambda f: round(2 * math.degrees(math.atan(sw / (2 * f))), 1)
            p["hfovDeg"] = {"atMin": fov(p["lens"]["minMm"]), "atMax": fov(p["lens"]["maxMm"])}
            p.setdefault("sources", {})["hfov"] = "calculado"
        return ch
    multi = multi_lens(specs, p)
    if multi:
        return multi
    if re.search(r"canal 2", txt, re.I):
        return build_channel(specs, p, r"canal 2", r"canal 1", "segunda", True, False)
    if re.search(r"\bPT\b|tandem|pt (home|desk|aov|indoor|outdoor)|lente PT|\(\d+(\.\d+)?\+\d", txt + " " + ref, re.I):
        ch = build_channel(specs, p, r"\bPT\b|detalle", r"fija|panor", "ptz", False, True)
        m = re.search(r"\((\d+(?:\.\d+)?)\+(\d+(?:\.\d+)?)mm\)", ref)
        if m:
            f2 = float(m.group(2))
            ch["lens"] = {"type": "fija", "minMm": f2, "maxMm": f2}
            ch["pending"] = [x for x in ch.get("pending", []) if x != "lente"]
        return ch
    # Domo doble / dos lentes iguales: el canal 2 es igual que el 1 y se orienta aparte
    # Domo o bullet con dos lentes fijas: miran hacia el mismo sitio
    return {"kind": "segunda", "linked": True, "copy": True}


# Revisadas a mano con su ficha web (formatos que el lector automático no entiende bien).
PAN = lambda f, h, v=None, res=(2688, 1520), dori=None, off=0, sensor='1/1.8"': {
    "kind": "panoramica", "linked": False, "lens": {"type": "fija", "minMm": f, "maxMm": f},
    "hfovDeg": {"atMin": h}, **({"vfovDeg": {"atMin": v}} if v else {}),
    "resolution": {"mp": round(res[0] * res[1] / 1e6, 1), "w": res[0], "h": res[1]}, "sensor": sensor,
    **({"dori": {"atMin": dict(zip("DORI", dori))}} if dori else {}), **({"offsetDeg": off} if off else {}),
}
VIS = lambda a, b, res, sensor='1/2.8"': {
    "kind": "visible", "linked": True, "ptz": b > a, "lens": {"type": "motorizada" if b > a else "fija", "minMm": a, "maxMm": b},
    "resolution": {"mp": round(res[0] * res[1] / 1e6, 1), "w": res[0], "h": res[1]}, "sensor": sensor,
}
PTZ_UV42 = {"lens": {"type": "motorizada", "minMm": 6.0, "maxMm": 252.0}, "hfovDeg": {"atMin": 59.47, "atMax": 2.2},
            "vfovDeg": {"atMin": 35.62, "atMax": 1.24}, "resolution": {"mp": 4.0, "w": 2688, "h": 1520}, "sensor": '1/1.8"'}
def LENS(lens, h, v, res, sensor, dori=None, dmax=None, off=0, kind="segunda", tilt=None):
    """Una lente de una cámara multidireccional: canal propio que se orienta por separado."""
    a, b = lens
    d = {"atMin": dict(zip("DORI", dori))} if dori else None
    if d and dmax:
        d["atMax"] = dict(zip("DORI", dmax))
    return {
        "kind": kind, "linked": False, "lens": {"type": "varifocal" if b > a else "fija", "minMm": a, "maxMm": b},
        "hfovDeg": {"atMin": h[0], **({"atMax": h[1]} if len(h) > 1 else {})},
        "vfovDeg": {"atMin": v[0], **({"atMax": v[1]} if len(v) > 1 else {})},
        "resolution": {"mp": round(res[0] * res[1] / 1e6, 1), "w": res[0], "h": res[1]}, "sensor": sensor,
        **({"dori": d} if d else {}), **({"offsetDeg": off} if off else {}), **({"fixedTiltDeg": tilt} if tilt is not None else {}),
    }


def MULTI(n, lens, h, v, res, sensor, dori=None, dmax=None, offsets=None, mp=None, extra=()):
    """Multidireccional de n lentes iguales: el canal 1 es la lente 1 y el resto, copias repartidas."""
    offs = offsets or [round(360 / n * i) for i in range(1, n)]
    one = LENS(lens, h, v, res, sensor, dori, dmax)
    main = {k: one[k] for k in ("lens", "hfovDeg", "vfovDeg", "resolution", "sensor")}
    if mp:
        main["resolution"] = {**main["resolution"], "mp": mp}
    if dori:
        main["dori"] = one["dori"]
    return {"main": main, "channels": [LENS(lens, h, v, res, sensor, dori, dmax, off=o) for o in offs] + list(extra)}


CURATED: dict[str, dict] = {
    # Domo de dos lentes iguales (dos canales que miran juntos)
    "DS-2CD6D42G2-IS(2.8mm)": {"copy": True},
    # --- Multidireccionales: una lente por canal, cada una se orienta por separado ---
    "DS-2CD6D44G1-IZS(2.8-8mm)": MULTI(4, (2.8, 8), (102.5, 51.4), (54.6, 28.9), (2688, 1520), '1/3"', (62.2, 24.7, 12.4, 6.2), (117.6, 46.7, 23.5, 11.8)),
    "DS-2CD6D44G1H-IZS(2.8-12mm)": MULTI(4, (2.8, 12), (102.4, 31.2), (54.7, 17.6), (2688, 1520), '1/3"', (64, 25.4, 12.8, 6.4), (198, 78.6, 39.6, 19.8)),
    "DS-2CD6D54G2-IZHS(2.8-8mm)": MULTI(4, (2.8, 8), (96.5, 48.9), (69.9, 36.5), (2560, 1920), '1/2.4"', (63.7, 25.3, 12.7, 6.4), (120.5, 47.8, 24.1, 12.1)),
    # 4 varifocales + 1 lente de 2 mm que mira hacia abajo (debajo de la cámara)
    "DS-2CD6D55G2-IZHS(2.8-8mm/2mm)": MULTI(4, (2.8, 8), (96.5, 48.9), (69.9, 36.5), (2560, 1920), '1/2.4"', (63.7, 25.3, 12.7, 6.4), (120.5, 47.8, 24.1, 12.1),
        extra=[LENS((2, 2), (360,), (71.68,), (2560, 1920), '1/2.5"', kind="panoramica", tilt=90)]),
    "AVI-20C-H5A-4MH": MULTI(4, (3.3, 5.7), (97, 53), (50, 29), (2560, 1440), '1/2.8"', mp=5),
    "AVI-32C-H5A-4MH-B": MULTI(4, (3.3, 5.7), (106, 58), (55, 32), (3840, 2160), '1/2.8"'),
    "AVI-24C-H5A-3MH": MULTI(3, (3.3, 5.7), (106, 58), (55, 32), (3840, 2160), '1/2.8"', offsets=[90, 270]),
    "MS-C5321-FPE": MULTI(4, (3, 9), (92, 40), (67, 30), (2592, 1944), '1/2.8"', (66, 26, 13, 6.5)),
    "UV-IPC8645EA-ADZKM-I1": MULTI(4, (2.7, 13.5), (103, 22.6), (58, 12.7), (2880, 1620), '1/2.7"'),
    # --- Panorámicas de empalme: 4 lentes, una sola imagen de 180° (un canal) ---
    "DS-2CD6944G1-IHSUY(2.8mm)": {"main": {"hfovDeg": {"atMin": 185}, "vfovDeg": {"atMin": 110}, "resolution": {"mp": 16, "w": 4800, "h": 2688}}},
    "DS-2CD6984G1-IHSUY(2.8mm)": {"main": {"hfovDeg": {"atMin": 185}, "vfovDeg": {"atMin": 100}, "resolution": {"mp": 32, "w": 8160, "h": 3616}}},
    "UV-IPC8544EA-KM-I1": {"main": {"hfovDeg": {"atMin": 180}, "vfovDeg": {"atMin": 100}, "resolution": {"mp": 16, "w": 4800, "h": 2688}}},
    # --- Mini PanoVu: 3 lentes panorámicas de 2 mm (360°) + PTZ 2,8–12 mm ---
    "DS-2DP3D404IWG1-E/36": {
        "main": {"category": "ptz", "form": "ptz", "lens": {"type": "motorizada", "minMm": 2.8, "maxMm": 12.0},
                 "hfovDeg": {"atMin": 93.2, "atMax": 48.6}, "vfovDeg": {"atMin": 50.3, "atMax": 27.3},
                 "resolution": {"mp": 4.0, "w": 2560, "h": 1440}, "sensor": '1/3"', "dori": {"atMin": {"D": 120.8, "O": 47.9, "R": 24.2, "I": 12.1}}},
        "channels": [LENS((2, 2), (125.3,), (73.2,), (1920, 1080), '1/2.8"', kind="panoramica", off=o) for o in (0, 120, 240)],
    },
    # PanoVu: 4 lentes panorámicas de 2,8 mm (cada una se orienta aparte) + PTZ 6–216 mm
    "DS-2DP7D436IXG1-LEFY/416(F0)": {
        "main": {"lens": {"type": "motorizada", "minMm": 6.0, "maxMm": 216.0}, "hfovDeg": {"atMin": 59.0, "atMax": 2.0},
                 "vfovDeg": {"atMin": 34.2, "atMax": 1.1}, "resolution": {"mp": 4.0, "w": 2688, "h": 1520}, "sensor": '1/1.8"'},
        "channels": [PAN(2.8, 106.3, 56.2, dori=(38.6, 15.3, 7.7, 3.9), off=o) for o in (0, 90, 180, 270)],
    },
    # Uniview: panorámica de 360° (imagen única de 32 MP) + PTZ 6–252 mm
    "UV-IPC98344ER-GX42-E8-W-VH3": {"main": PTZ_UV42, "channels": [PAN(2.0, 360, 110, (11520, 2700), (31, 12.4, 6.2, 3.1))]},
    # Uniview: panorámica de 200° (6 MP) + PTZ 6–252 mm
    "UV-IPC98246EFW-X42-W-VH1": {"main": PTZ_UV42, "channels": [PAN(2.2, 200, 78, (3680, 1656), (34.1, 13.7, 6.8, 3.4))]},
    # ThermTec PTZ térmicas: el canal visible es un zoom en la misma cabeza
    "THERMTEC-QS650": {"channels": [VIS(5.5, 180, (1920, 1080))]},
    "THERMTEC-Y650": {"channels": [VIS(6.5, 240, (1920, 1080))]},
    "THERMTEC-YS625": {"channels": [VIS(16, 16, (2560, 1440))]},
}


def main(specs_path: str, catalog_path: str):
    specs = json.loads(Path(specs_path).read_text(encoding="utf-8"))
    cat = json.loads(Path(catalog_path).read_text(encoding="utf-8"))
    n_lpr = n_ch = 0
    for p in cat:
        rec = specs.get(p["id"]) or {}
        s = rec.get("specs") or {}
        if not rec.get("match"):
            s = {}
        p.pop("lpr", None)
        p.pop("channels", None)
        p.pop("switchLens", None)
        if p.get("category") != "lpr":
            for k, v in s.items():
                if (LPR.search(k) or LPR.search(v)) and not LPR_NOT.search(k + " " + v[:40]):
                    p["lpr"] = True
                    n_lpr += 1
                    break
        ch = channel_for(p["id"], p, s)
        if isinstance(ch, list):
            p["channels"] = ch
            n_ch += 1
        elif ch:
            if ch.pop("copy", False):
                ch.update({k: p[k] for k in ("lens", "hfovDeg", "resolution", "sensor") if p.get(k)})
                if p.get("vfovDeg"):
                    ch["vfovDeg"] = p["vfovDeg"]
                if p.get("dori"):
                    ch["dori"] = p["dori"]
            if p.get("irM") and ch["kind"] != "visible":
                ch.setdefault("irM", p["irM"])
            p["channels"] = [ch]
            n_ch += 1
        # «Dos lentes en una 2.8/4 mm»: un canal en el que se elige 2,8 o 4 mm
        lens_txt = next((v for k, v in s.items() if re.match(r"lente|[óo]ptica", k, re.I)), "")
        m = re.search(r"dos lentes en una\s*(\d+(?:\.\d+)?)\s*/\s*(\d+(?:\.\d+)?)\s*mm", lens_txt, re.I)
        if m:
            a, b = float(m.group(1)), float(m.group(2))
            p["lens"] = {"type": "varifocal", "minMm": a, "maxMm": b}
            fov = next((v for k, v in s.items() if re.search(r"fov|[áa]ngulo", k, re.I)), "")
            hm = re.search(r"H:\s*(\d+(?:\.\d+)?)\s*/\s*(\d+(?:\.\d+)?)", fov)
            vm = re.search(r"V:\s*(\d+(?:\.\d+)?)\s*/\s*(\d+(?:\.\d+)?)", fov)
            if hm:
                p["hfovDeg"] = {"atMin": float(hm.group(1)), "atMax": float(hm.group(2))}
            if vm:
                p["vfovDeg"] = {"atMin": float(vm.group(1)), "atMax": float(vm.group(2))}
            dori = next((v for k, v in s.items() if k.upper().startswith("DORI")), "")
            dm = {k: re.search(rf"(\d+(?:\.\d+)?)\s*/\s*(\d+(?:\.\d+)?)\s*m\s*\({k}\)", dori) for k in "DORI"}
            if all(dm.values()):
                p["dori"] = {"atMin": {k: float(v.group(1)) for k, v in dm.items()}, "atMax": {k: float(v.group(2)) for k, v in dm.items()}}
                p.setdefault("sources", {})["dori"] = "ficha"
            p["switchLens"] = True
        # ThermTec nueva gama TH-HM3xxX / TH-HM6xxX: la focal va en la referencia (HM325X = 384 px, 25 mm).
        # La web tiene erratas de focal y ángulo en esta gama: se usan la referencia y el píxel de 12 µm.
        mt = re.match(r"TH-HM([36])(\d{2})X$", p["id"])
        if mt:
            import math
            w, h = (384, 288) if mt.group(1) == "3" else (640, 512)
            fmm, pitch = float(mt.group(2)), 12.0
            ifov = pitch * 1e-6 / (fmm * 1e-3)
            jc = lambda size, n: int(round(size / (ifov * n)))
            p["lens"] = {"type": "fija", "minMm": fmm, "maxMm": fmm}
            p["thermal"] = {"w": w, "h": h, "pitchUm": pitch,
                            "johnson": {"det": [jc(0.75, 1.5), jc(2.3, 1.5)], "rec": [jc(0.75, 6), jc(2.3, 6)], "ide": [jc(0.75, 12), jc(2.3, 12)]}}
            p["hfovDeg"] = {"atMin": round(2 * math.degrees(math.atan(w * pitch / 1000 / (2 * fmm))), 1)}
            p["vfovDeg"] = {"atMin": round(2 * math.degrees(math.atan(h * pitch / 1000 / (2 * fmm))), 1)}
            p["sensor"] = "VOx 12 µm"
            p["sources"] = {**p.get("sources", {}), "lens": "ficha", "hfov": "calculado"}
            p["specsPending"] = ["johnson de ficha"]
            p["channels"] = [{"kind": "visible", "linked": True, "lens": {"type": "fija", "minMm": 4.0, "maxMm": 4.0},
                              "resolution": {"mp": 4.0, "w": 2592, "h": 1536}, "sensor": '1/2.8"', "pending": ["lente"]}]
            if p.get("irM"):
                p["channels"][0]["irM"] = p["irM"]
        cur = CURATED.get(p["id"])
        if cur:
            p.update(cur.get("main", {}))
            if "main" in cur:
                p.setdefault("sources", {}).update({"lens": "ficha", "hfov": "ficha"})
                p["specsPending"] = [x for x in p.get("specsPending", []) if x not in ("ángulo", "lente", "DORI", "resolución", "sensor")]
                if "dori" in cur["main"]:
                    p["sources"]["dori"] = "ficha"
            if "channels" in cur:
                if not p.get("channels"):
                    n_ch += 1
                p["channels"] = json.loads(json.dumps(cur["channels"]))
            if cur.get("copy"):
                ch = {"kind": "segunda", "linked": True, **{k: p[k] for k in ("lens", "hfovDeg", "resolution", "sensor") if p.get(k)}}
                for k in ("vfovDeg", "dori", "irM"):
                    if p.get(k):
                        ch[k] = p[k]
                if not p.get("channels"):
                    n_ch += 1
                p["channels"] = [ch]
    # Fotos de producto ya preparadas con thumbs.py
    idx = Path(catalog_path).parent / "thumbs.local" / "index.json"
    if idx.exists():
        index = json.loads(idx.read_text(encoding="utf-8"))
        for p in cat:
            t = index.get(p["id"])
            if t:
                p["thumb"] = t["file"]
                if t.get("src"):
                    p["thumbSrc"] = t["src"]
    Path(catalog_path).write_text(json.dumps(cat, ensure_ascii=False, indent=0) + "\n", encoding="utf-8")
    print(json.dumps({"lpr_web": n_lpr, "dos_canales": n_ch}))


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(*sys.argv[1:])
