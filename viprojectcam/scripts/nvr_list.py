"""
Listado de grabadores (NVR) a partir del CATALOG de Visiotech.

Mismos filtros que las cámaras: WEB = Si, sin fin de ciclo, marcas CCTV del brief. Se descartan kits,
racks, cajas y piezas sueltas. Los datos salen de la descripción; si no vienen, los canales y los puertos
PoE se deducen de la referencia (cada marca los codifica en ella) y se marca el origen.
"""
from __future__ import annotations

import re

NOT_NVR = re.compile(r"\b(kit|rack|case|board|safety box|bracket|mount|cable|license|licen|mobile)\b|\+\s*\d*\s*cam", re.I)

# Canales codificados en la referencia, por marca
CH_FROM_MODEL = [
    re.compile(r"^I?DS-[79]\d(\d{2,3})N", re.I),     # Hikvision DS-7616NXI → 16 · DS-96256NI → 256
    re.compile(r"^XS-NVR\d{2}(\d{2})", re.I),         # X-Security XS-NVR6208 → 08
    re.compile(r"^SF-NVR\d{2}(\d{2})", re.I),         # Safire SF-NVR8232 → 32
    re.compile(r"^UV-NVR\d+-(\d+)", re.I),            # Uniview UV-NVR502-32B → 32
    re.compile(r"^MS-N\d{2}(\d{2})", re.I),           # Milesight MS-N7016 → 16
    re.compile(r"^AJ-NVR\d(\d{2})", re.I),            # AJAX AJ-NVR216 → 16
    re.compile(r"^SN-NVR\d{2}(\d{2})", re.I),         # Sunell SN-NVR3932 → 32
    re.compile(r"^NVR\d?-?\d(\d{2})", re.I),          # HiLook NVR-108… → 08
]


def _int(m):
    return int(m.group(1)) if m else None


def parse_nvr(model: str, desc: str) -> dict:
    out: dict = {}
    ch = _int(re.search(r"(\d+)\s*-?\s*(?:ch|canales)\b", desc, re.I))
    if ch:
        out["channels"], out["channelsFrom"] = ch, "descripción"
    else:
        for rx in CH_FROM_MODEL:
            v = _int(rx.search(model))
            if v:
                out["channels"], out["channelsFrom"] = v, "referencia"
                break
    hdd = _int(re.search(r"(\d+)\s*HDD?\b", desc, re.I))
    if hdd:
        out["hdd"] = hdd
    poe = _int(re.search(r"(\d+)\s*-?\s*poe\b", desc, re.I))
    if poe:
        out["poe"], out["poeFrom"] = poe, "descripción"
    else:
        v = _int(re.search(r"[/-](\d{1,2})P(?:\b|[(/-])", model, re.I))
        if v:
            out["poe"], out["poeFrom"] = v, "referencia"
    mx = re.search(r"max\s*(\d+)\s*MP", desc, re.I) or re.search(r"(\d+)\s*MP", desc, re.I)
    if mx:
        out["maxMp"] = int(mx.group(1))
    elif re.search(r"\b4K\b", desc, re.I):
        out["maxMp"] = 8
    dec = re.search(r"(\d+)\s*x\s*4K", desc, re.I)
    if dec:
        out["decode4k"] = int(dec.group(1))
    feats = [k for k, rx in (("AcuSense", r"\bacu"), ("IA", r"\bAI\b|\bIA\b|wizmind|wizseek|ai\b"), ("Metadatos", r"metadata"),
                             ("Fuente redundante", r"redundant|2PSU"), ("RAID", r"raid")) if re.search(rx, f"{desc} {model}", re.I)]
    if feats:
        out["features"] = feats
    return out


def collect_nvrs(df, brand_of, clean, dead_status) -> list[dict]:
    nvrs: dict[str, dict] = {}
    for _, r in df.iterrows():
        model = clean(r["Visiotech model"])
        desc = clean(r["Category"])
        if not model or r["WEB"].strip() != "Si" or r["odoo status"].strip() in dead_status:
            continue
        if not (re.search(r"\bnvr\b", desc, re.I) or re.search(r"NVR", model)):
            continue
        if re.search(r"\b(xvr|dvr)\b", desc, re.I) or NOT_NVR.search(f"{desc} {model}"):
            continue
        brand, family = brand_of(model, clean(r["Supplier"]))
        if not brand:
            continue
        parsed = parse_nvr(model, desc)
        if not parsed.get("channels"):  # fuentes de alimentación y piezas con «NVR» en el nombre
            continue
        nvrs[model.upper()] = {"id": model, "brand": brand, **({"family": family} if family else {}),
                               "description": desc, "status": clean(r["odoo status"]), **parsed}
    return sorted(nvrs.values(), key=lambda n: (n["brand"], n.get("channels") or 0, n["id"]))


def write_nvr_excel(nvrs: list[dict], path: str):
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter

    cols = [("Ref. Visiotech", 28, "id"), ("Marca", 12, "brand"), ("Canales", 8, "channels"), ("Canales: origen", 12, "channelsFrom"),
            ("Discos (HDD)", 8, "hdd"), ("Puertos PoE", 8, "poe"), ("PoE: origen", 11, "poeFrom"), ("Resolución máx. (MP)", 10, "maxMp"),
            ("Decodificación (n × 4K)", 11, "decode4k"), ("Funciones", 22, "features"), ("Estado", 14, "status"), ("Descripción", 70, "description")]
    wb = Workbook()
    ws = wb.active
    ws.title = "NVR"
    ws.append([c[0] for c in cols])
    for i, (_, w, _) in enumerate(cols, 1):
        ws.column_dimensions[get_column_letter(i)].width = w
        c = ws.cell(row=1, column=i)
        c.font = Font(bold=True, color="FFFFFF")
        c.fill = PatternFill("solid", fgColor="0B1633")
        c.alignment = Alignment(wrap_text=True, vertical="center")
    ws.row_dimensions[1].height = 36
    for n in nvrs:
        ws.append([", ".join(n[k]) if k == "features" and k in n else n.get(k) for _, _, k in cols])
    ws.freeze_panes = "B2"
    ws.auto_filter.ref = ws.dimensions
    info = wb.create_sheet("Notas")
    for line in [
        "Listado de grabadores generado desde el CATALOG (WEB = Si, sin fin de ciclo, marcas CCTV del brief).",
        "Los canales y puertos PoE salen de la descripción; si no vienen, de la referencia (columna «origen»).",
        "Celdas vacías: el dato no viene ni en la descripción ni en la referencia; hay que completarlo con la ficha.",
        "Fuera: kits NVR + cámaras, racks, cajas y piezas; XVR/DVR (analógico).",
    ]:
        info.append([line])
    info.column_dimensions["A"].width = 110
    wb.save(path)
