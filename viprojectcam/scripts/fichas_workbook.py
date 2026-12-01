"""
Libro Excel de fichas y cálculos de Viprojectcam.

- Hoja «Parámetros»: umbrales DORI, factor de noche, criterio Johnson, anchos de sensor por formato.
- Hoja «Cámaras» (IP / PTZ / LPR): datos de entrada (azul) + cálculos con fórmulas (verde).
- Hoja «Térmicas»: resolución térmica, píxel y focal → HFOV y alcances Johnson.
- Hoja «Instrucciones».

Las filas cuyo «Origen de los datos» empieza por «Estimado» se ignoran al importar: así los valores
precargados a partir de la descripción del CATALOG no se confunden con datos de ficha.
"""
from __future__ import annotations

import math

from openpyxl import Workbook, load_workbook
from openpyxl.comments import Comment
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

NAVY, BLUE, GREEN, NIGHT = "0B1633", "1D4ED8", "15803D", "334155"
INPUT_FILL = PatternFill("solid", fgColor="EFF6FF")
EST_FONT = Font(italic=True, color="94A3B8")
THIN = Border(bottom=Side(style="thin", color="E2E8F0"))

P = "Parámetros!"
PARAMS = [
    # (etiqueta, valor, nota)
    ("Umbral Detección (px/m)", 25, "EN 62676-4"),
    ("Umbral Observación (px/m)", 62.5, "EN 62676-4"),
    ("Umbral Reconocimiento (px/m)", 125, "EN 62676-4"),
    ("Umbral Identificación (px/m)", 250, "EN 62676-4"),
    ("Factor de noche (IR)", 0.7, "A VALIDAR con pruebas: pérdida de nitidez de noche (foco IR, ruido, compresión)"),
    ("Ancho matrícula (m)", 0.52, "Matrícula europea"),
    ("Px mínimos en matrícula", 130, "≈ 250 px/m"),
    ("Johnson: px detección", 1.5, ""),
    ("Johnson: px reconocimiento", 6, ""),
    ("Johnson: px identificación", 12, ""),
    ("Dimensión crítica persona (m)", 0.75, "Reproduce las fichas Hikvision"),
    ("Dimensión crítica vehículo (m)", 2.3, "Reproduce las fichas Hikvision"),
    ("Formato de sensor por defecto", '1/3"', "Si no se sabe el sensor"),
    ("Johnson / alarma real (veces)", 3, "La alarma real con analítica ≈ Johnson detección / 3"),
]
# Celdas de parámetros (columna B, filas 2..)
PR = {k: f"{P}$B${i + 2}" for i, k in enumerate(["D", "O", "R", "I", "noche", "mat_m", "mat_px", "jdet", "jrec", "jide", "persona", "vehiculo", "fmt", "alarma"])}

SENSOR_FORMATS = [('1/4"', 3.6), ('1/3"', 4.8), ('1/2.9"', 4.96), ('1/2.8"', 5.1), ('1/2.7"', 5.3), ('1/2.5"', 5.76),
                  ('1/2.3"', 6.17), ('1/2"', 6.4), ('1/1.8"', 7.2), ('1/1.2"', 10.67), ('2/3"', 8.8), ('1"', 12.8)]
FMT_RANGE = f"{P}$E$2:$F${len(SENSOR_FORMATS) + 1}"

# ---------- hoja Cámaras ----------
# (cabecera, ancho, grupo, clave de importación)
CAM_COLS = [
    ("Ref. Visiotech", 26, "id", None),
    ("Quitar del catálogo (X)", 9, "in", "quitar"),
    ("Marca", 12, "id", None),
    ("Categoría", 9, "id", None),
    ("Descripción", 40, "id", None),
    ("Ref. fabricante (para buscar)", 22, "id", None),
    ("Sensor (formato)", 10, "in", "sensor"),
    ("Tamaño píxel (µm)", 9, "in", "pixelPitchUm"),
    ("Ancho sensor (mm)", 9, "in", "sensorWidthMm"),
    ("Resolución H (px)", 9, "in", "w"),
    ("Resolución V (px)", 9, "in", "h"),
    ("Focal mín (mm)", 8, "in", "fmin"),
    ("Focal máx (mm)", 8, "in", "fmax"),
    ("HFOV ficha a focal mín (°)", 9, "in", "hmin"),
    ("HFOV ficha a focal máx (°)", 9, "in", "hmax"),
    ("VFOV ficha a focal mín (°)", 9, "in", "vmin"),
    ("VFOV ficha a focal máx (°)", 9, "in", "vmax"),
    ("IR ficha (m)", 8, "in", "ir"),
    ("DORI ficha D (m)", 8, "in", "Dmin"),
    ("DORI ficha O (m)", 8, "in", "Omin"),
    ("DORI ficha R (m)", 8, "in", "Rmin"),
    ("DORI ficha I (m)", 8, "in", "Imin"),
    ("DORI ficha D focal máx (m)", 8, "in", "Dmax"),
    ("DORI ficha O focal máx (m)", 8, "in", "Omax"),
    ("DORI ficha R focal máx (m)", 8, "in", "Rmax"),
    ("DORI ficha I focal máx (m)", 8, "in", "Imax"),
    ("Origen de los datos", 22, "in", "origen"),
    ("Ancho sensor usado (mm)", 9, "calc", None),
    ("Origen del sensor", 14, "calc", None),
    ("HFOV calculado focal mín (°)", 9, "calc", None),
    ("HFOV calculado focal máx (°)", 9, "calc", None),
    ("D calc. focal mín (m)", 8, "calc", None),
    ("O calc. focal mín (m)", 8, "calc", None),
    ("R calc. focal mín (m)", 8, "calc", None),
    ("I calc. focal mín (m)", 8, "calc", None),
    ("D calc. focal máx (m)", 8, "calc", None),
    ("I calc. focal máx (m)", 8, "calc", None),
    ("D día (m)", 8, "res", None),
    ("O día (m)", 8, "res", None),
    ("R día (m)", 8, "res", None),
    ("I día (m)", 8, "res", None),
    ("Fuente DORI", 18, "res", None),
    ("D noche (m)", 8, "night", None),
    ("O noche (m)", 8, "night", None),
    ("R noche (m)", 8, "night", None),
    ("I noche (m)", 8, "night", None),
    ("Limita de noche", 12, "night", None),
    ("Matrícula legible hasta (m)", 10, "res", None),
]
C = {h: get_column_letter(i + 1) for i, (h, *_rest) in enumerate(CAM_COLS)}


def cam_formulas(r: int) -> dict[str, str]:
    c = lambda h: f"{C[h]}{r}"
    w = c("Ancho sensor usado (mm)")
    fmin, fmax, resh = c("Focal mín (mm)"), c("Focal máx (mm)"), c("Resolución H (px)")
    ok = f'AND({resh}>0,{fmin}>0,{w}>0)'
    dist = lambda f, thr: f'=IF({ok},ROUND({f}*{resh}/({w}*{PR[thr]}),1),"")'
    distmax = lambda thr: f'=IF(AND({ok},N({fmax})>{fmin}),ROUND({fmax}*{resh}/({w}*{PR[thr]}),1),"")'
    day = lambda k: f'=IF(N({c(f"DORI ficha {k} (m)")})>0,{c(f"DORI ficha {k} (m)")},{c(f"{k} calc. focal mín (m)")})'
    ir = c("IR ficha (m)")
    night = lambda k: f'=IF({c(f"{k} día (m)")}="","",ROUND(IF(N({ir})>0,MIN({c(f"{k} día (m)")}*{PR["noche"]},{ir}),{c(f"{k} día (m)")}*{PR["noche"]}),1))'
    return {
        "Ancho sensor usado (mm)": (
            f'=IF(N({c("Ancho sensor (mm)")})>0,{c("Ancho sensor (mm)")},'
            f'IF(AND(N({c("Tamaño píxel (µm)")})>0,N({resh})>0),ROUND({resh}*{c("Tamaño píxel (µm)")}/1000,3),'
            f'IFERROR(VLOOKUP({c("Sensor (formato)")},{FMT_RANGE},2,FALSE),VLOOKUP({PR["fmt"]},{FMT_RANGE},2,FALSE))))'
        ),
        "Origen del sensor": (
            f'=IF(N({c("Ancho sensor (mm)")})>0,"Ficha (ancho)",IF(N({c("Tamaño píxel (µm)")})>0,"Ficha (píxel)",'
            f'IF(ISNUMBER(MATCH({c("Sensor (formato)")},{P}$E$2:$E${len(SENSOR_FORMATS) + 1},0)),"Formato nominal","Supuesto por defecto")))'
        ),
        "HFOV calculado focal mín (°)": f'=IF(AND({fmin}>0,{w}>0),ROUND(DEGREES(2*ATAN({w}/(2*{fmin}))),1),"")',
        "HFOV calculado focal máx (°)": f'=IF(AND(N({fmax})>{fmin},{w}>0),ROUND(DEGREES(2*ATAN({w}/(2*{fmax}))),1),"")',
        "D calc. focal mín (m)": dist(fmin, "D"),
        "O calc. focal mín (m)": dist(fmin, "O"),
        "R calc. focal mín (m)": dist(fmin, "R"),
        "I calc. focal mín (m)": dist(fmin, "I"),
        "D calc. focal máx (m)": distmax("D"),
        "I calc. focal máx (m)": distmax("I"),
        "D día (m)": day("D"),
        "O día (m)": day("O"),
        "R día (m)": day("R"),
        "I día (m)": day("I"),
        "Fuente DORI": (
            f'=IF(N({c("DORI ficha D (m)")})>0,"Ficha",IF({c("D calc. focal mín (m)")}="","Sin datos",'
            f'IF(OR(N({c("Tamaño píxel (µm)")})>0,N({c("Ancho sensor (mm)")})>0),"Calculado (sensor real)",'
            f'IF(LEFT({c("Origen de los datos")},8)="Estimado","Estimado","Calculado (formato)"))))'
        ),
        "D noche (m)": night("D"),
        "O noche (m)": night("O"),
        "R noche (m)": night("R"),
        "I noche (m)": night("I"),
        "Limita de noche": f'=IF({c("D noche (m)")}="","",IF(AND(N({ir})>0,{ir}<{c("D día (m)")}*{PR["noche"]}),"Alcance IR","Nitidez"))',
        "Matrícula legible hasta (m)": (
            f'=IF({ok},ROUND({fmin}*{resh}/({w}*{PR["mat_px"]}/{PR["mat_m"]}),1),"")'
        ),
    }


# ---------- hoja Térmicas ----------
TH_COLS = [
    ("Ref. Visiotech", 26, "id", None),
    ("Quitar del catálogo (X)", 9, "in", "quitar"),
    ("Marca", 12, "id", None),
    ("Descripción", 40, "id", None),
    ("Ref. fabricante (para buscar)", 22, "id", None),
    ("Resolución térmica H (px)", 9, "in", "tw"),
    ("Resolución térmica V (px)", 9, "in", "th"),
    ("Píxel térmico (µm)", 8, "in", "tpitch"),
    ("Focal térmica (mm)", 8, "in", "tf"),
    ("HFOV ficha (°)", 8, "in", "thfov"),
    ("Johnson det. persona ficha (m)", 9, "in", "jdp"),
    ("Johnson det. vehículo ficha (m)", 9, "in", "jdv"),
    ("Johnson rec. persona ficha (m)", 9, "in", "jrp"),
    ("Johnson rec. vehículo ficha (m)", 9, "in", "jrv"),
    ("Johnson ide. persona ficha (m)", 9, "in", "jip"),
    ("Johnson ide. vehículo ficha (m)", 9, "in", "jiv"),
    ("Analítica de la cámara: persona (m)", 10, "in", "capm"),
    ("Analítica de la cámara: vehículo (m)", 10, "in", "cavm"),
    ("Origen de los datos", 22, "in", "origen"),
    ("HFOV calculado (°)", 8, "calc", None),
    ("Det. persona calc. (m)", 9, "calc", None),
    ("Det. vehículo calc. (m)", 9, "calc", None),
    ("Rec. persona calc. (m)", 9, "calc", None),
    ("Rec. vehículo calc. (m)", 9, "calc", None),
    ("Ide. persona calc. (m)", 9, "calc", None),
    ("Ide. vehículo calc. (m)", 9, "calc", None),
    ("Alarma realista persona (m)", 10, "res", None),
    ("Fuente", 16, "res", None),
]
T = {h: get_column_letter(i + 1) for i, (h, *_rest) in enumerate(TH_COLS)}


def th_formulas(r: int) -> dict[str, str]:
    c = lambda h: f"{T[h]}{r}"
    w, pitch, f = c("Resolución térmica H (px)"), c("Píxel térmico (µm)"), c("Focal térmica (mm)")
    ok = f"AND({w}>0,{pitch}>0,{f}>0)"
    j = lambda size, n: f'=IF({ok},ROUND({PR[size]}*{f}*1000/({pitch}*{PR[n]}),0),"")'
    det_p = f'IF(N({c("Johnson det. persona ficha (m)")})>0,{c("Johnson det. persona ficha (m)")},{c("Det. persona calc. (m)")})'
    return {
        "HFOV calculado (°)": f'=IF({ok},ROUND(DEGREES(2*ATAN({w}*{pitch}/1000/(2*{f}))),1),"")',
        "Det. persona calc. (m)": j("persona", "jdet"),
        "Det. vehículo calc. (m)": j("vehiculo", "jdet"),
        "Rec. persona calc. (m)": j("persona", "jrec"),
        "Rec. vehículo calc. (m)": j("vehiculo", "jrec"),
        "Ide. persona calc. (m)": j("persona", "jide"),
        "Ide. vehículo calc. (m)": j("vehiculo", "jide"),
        "Alarma realista persona (m)": f'=IFERROR(ROUND({det_p}/{PR["alarma"]},0),"")',
        "Fuente": f'=IF(N({c("Johnson det. persona ficha (m)")})>0,"Ficha",IF({c("Det. persona calc. (m)")}="","Sin datos",IF(LEFT({c("Origen de los datos")},8)="Estimado","Estimado","Calculado")))',
    }


GROUP_COLOR = {"id": NAVY, "in": BLUE, "calc": GREEN, "res": GREEN, "night": NIGHT}


def _sheet(wb, title, cols, rows, formulas):
    ws = wb.create_sheet(title)
    ws.append([h for h, *_ in cols])
    for i, (h, width, group, _) in enumerate(cols, 1):
        ws.column_dimensions[get_column_letter(i)].width = width
        cell = ws.cell(row=1, column=i)
        cell.font = Font(bold=True, color="FFFFFF", size=9)
        cell.fill = PatternFill("solid", fgColor=GROUP_COLOR[group])
        cell.alignment = Alignment(wrap_text=True, vertical="center", horizontal="center")
    ws.row_dimensions[1].height = 54
    ws.freeze_panes = "B2"
    inputs = [i for i, (_, _, g, _) in enumerate(cols, 1) if g == "in"]
    for r, (values, estimated) in enumerate(rows, start=2):
        for i, (h, _, group, _) in enumerate(cols, 1):
            cell = ws.cell(row=r, column=i)
            if group in ("id", "in"):
                v = values.get(h)
                if v is not None and v != "":
                    cell.value = v
                    if group == "in" and h in estimated:
                        cell.font = EST_FONT
                if group == "in":
                    cell.fill = INPUT_FILL
            else:
                cell.value = formulas(r)[h]
                if group in ("res", "night"):
                    cell.font = Font(bold=True)
            cell.border = THIN
    ws.auto_filter.ref = f"A1:{get_column_letter(len(cols))}{len(rows) + 1}"
    dv = DataValidation(type="list", formula1=f"={P}$E$2:$E${len(SENSOR_FORMATS) + 1}", allow_blank=True)
    ws.add_data_validation(dv)
    if "Sensor (formato)" in [h for h, *_ in cols]:
        col = get_column_letter([h for h, *_ in cols].index("Sensor (formato)") + 1)
        dv.add(f"{col}2:{col}{len(rows) + 1}")
    ws.cell(row=1, column=inputs[0]).comment = Comment("Columnas azules: datos de ficha. Lo gris en cursiva es estimado desde la descripción del CATALOG.", "Viprojectcam")
    return ws


def write_workbook(products: list[dict], path: str):
    wb = Workbook()
    wb.remove(wb.active)

    # Instrucciones
    ins = wb.create_sheet("Instrucciones")
    for line in [
        "VIPROJECTCAM · Fichas y cálculos de cámaras",
        "",
        "1. Columnas AZULES = datos de entrada (de la ficha). Lo gris en cursiva está estimado a partir de la descripción del CATALOG.",
        "0. ¿Se ha colado algo que no es una cámara (soporte, accesorio…)? Pon una X en «Quitar del catálogo» y desaparece al importar.",
        "2. Al completar una fila con datos de ficha, cambia «Origen de los datos» a «Ficha» o pega la URL. Las filas que sigan en «Estimado…» no se importan.",
        "3. Columnas VERDES = cálculos automáticos. Columnas GRIS OSCURO = noche.",
        "4. DORI calculado: distancia = focal · resolución H / (ancho sensor · umbral). Umbrales en «Parámetros».",
        "   Ancho de sensor: mejor el tamaño de píxel (µm) o el ancho (mm) de la ficha; si no, el formato nominal (1/2.8\"…).",
        "5. Si hay DORI de ficha, manda la ficha (columnas «día»).",
        "6. Noche = mínimo entre (DORI día × factor de noche) y el alcance IR. El factor está en «Parámetros» y hay que validarlo con pruebas.",
        "7. Térmicas: Johnson = dimensión crítica · focal / (píxel · N px). Persona 0,75 m, vehículo 2,3 m; N = 1,5 / 6 / 12.",
        "   «Alarma realista» = detección Johnson / 3 (orientativo; el dato bueno es el de la analítica).",
        "8. Varifocales: rellena focal mín. y máx.; el DORI de ficha se pone a focal mínima.",
    ]:
        ins.append([line])
    ins["A1"].font = Font(bold=True, size=14)
    ins.column_dimensions["A"].width = 140

    # Parámetros
    ps = wb.create_sheet("Parámetros")
    ps.append(["Parámetro", "Valor", "Nota", "", "Formato sensor", "Ancho (mm)"])
    for i, (label, val, note) in enumerate(PARAMS, start=2):
        ps.cell(row=i, column=1, value=label)
        ps.cell(row=i, column=2, value=val).fill = INPUT_FILL
        ps.cell(row=i, column=3, value=note)
    for i, (fmt, mm) in enumerate(SENSOR_FORMATS, start=2):
        ps.cell(row=i, column=5, value=fmt)
        ps.cell(row=i, column=6, value=mm).fill = INPUT_FILL
    for col, w in zip("ABCDEF", (32, 10, 70, 3, 16, 12)):
        ps.column_dimensions[col].width = w
    for cell in ps[1]:
        cell.font = Font(bold=True)

    cam_rows, th_rows = [], []
    for p in products:
        if p.get("notInCatalog"):
            continue
        verified = not p.get("specsPending")
        src = p.get("sources", {})
        est = set()
        base = {
            "Ref. Visiotech": p["id"], "Marca": p["brand"], "Categoría": p["category"],
            "Descripción": p.get("description", ""), "Ref. fabricante (para buscar)": p.get("manufacturerRef", ""),
            "Origen de los datos": "Ficha (verificada)" if verified else "Estimado (descripción CATALOG)",
        }
        if p["category"] == "termica" and p.get("thermal"):
            t = p["thermal"]
            v = {**base, "Resolución térmica H (px)": t.get("w"), "Resolución térmica V (px)": t.get("h"),
                 "Píxel térmico (µm)": t.get("pitchUm"), "Focal térmica (mm)": p["lens"]["minMm"]}
            if verified:
                j = t.get("johnson", {})
                for k, a, b in (("det", "Johnson det. persona ficha (m)", "Johnson det. vehículo ficha (m)"),
                                ("rec", "Johnson rec. persona ficha (m)", "Johnson rec. vehículo ficha (m)"),
                                ("ide", "Johnson ide. persona ficha (m)", "Johnson ide. vehículo ficha (m)")):
                    if k in j:
                        v[a], v[b] = j[k]
                v["HFOV ficha (°)"] = p["hfovDeg"]["atMin"]
            else:
                est = {"Resolución térmica H (px)", "Resolución térmica V (px)", "Píxel térmico (µm)", "Focal térmica (mm)"}
            th_rows.append((v, est))
            continue
        res = p.get("resolution", {})
        lens = p.get("lens", {})
        v = {**base, "Resolución H (px)": res.get("w"), "Resolución V (px)": res.get("h"),
             "Focal mín (mm)": lens.get("minMm"), "Focal máx (mm)": lens.get("maxMm") if lens.get("maxMm", 0) > lens.get("minMm", 0) else None,
             "IR ficha (m)": p.get("irM")}
        if src.get("sensor") == "ficha":
            v["Sensor (formato)"] = p.get("sensor")
        if p.get("pixelPitchUm"):
            v["Tamaño píxel (µm)"] = p["pixelPitchUm"]
        if p.get("sensorWidthMm"):
            v["Ancho sensor (mm)"] = p["sensorWidthMm"]
        if src.get("hfov") == "ficha":
            v["HFOV ficha a focal mín (°)"] = p["hfovDeg"].get("atMin")
            v["HFOV ficha a focal máx (°)"] = p["hfovDeg"].get("atMax")
        if p.get("dori") and src.get("dori", "ficha") == "ficha":
            d = p["dori"]["atMin"]
            v.update({"DORI ficha D (m)": d["D"], "DORI ficha O (m)": d["O"], "DORI ficha R (m)": d["R"], "DORI ficha I (m)": d["I"]})
        if not verified:
            est = {"Resolución H (px)", "Resolución V (px)"}
            if src.get("lens") != "ficha":
                est |= {"Focal mín (mm)", "Focal máx (mm)"}
        cam_rows.append((v, est))

    _sheet(wb, "Cámaras", CAM_COLS, cam_rows, cam_formulas)
    _sheet(wb, "Térmicas", TH_COLS, th_rows, th_formulas)
    wb.move_sheet("Instrucciones", offset=-3)
    wb.active = wb.sheetnames.index("Cámaras")
    from openpyxl.workbook.properties import CalcProperties
    wb.calculation = CalcProperties(fullCalcOnLoad=True)
    wb.save(path)
    return len(cam_rows), len(th_rows)


# ---------- lectura ----------

def _num(v):
    if v is None:
        return None
    if isinstance(v, (int, float)):
        return None if isinstance(v, float) and math.isnan(v) else float(v)
    s = str(v).strip().replace(",", ".")
    try:
        return float(s) if s else None
    except ValueError:
        return None


def read_exclusions(path: str) -> list[str]:
    """Referencias marcadas con algo en «Quitar del catálogo (X)» (soportes, accesorios… que se hayan colado)."""
    wb = load_workbook(path, read_only=True)
    out = []
    for title in ("Cámaras", "Térmicas"):
        if title not in wb.sheetnames:
            continue
        rows = wb[title].iter_rows(values_only=True)
        header = list(next(rows))
        if "Quitar del catálogo (X)" not in header:
            continue
        i = header.index("Quitar del catálogo (X)")
        out += [str(r[0]).strip().upper() for r in rows if r[0] and r[i] not in (None, "")]
    return out


def read_workbook(path: str) -> dict[str, dict]:
    """Devuelve {REF_EN_MAYÚSCULAS: {clave: valor}} con las filas que no son «Estimado…»."""
    wb = load_workbook(path, data_only=False, read_only=True)
    out: dict[str, dict] = {}
    for title, cols in (("Cámaras", CAM_COLS), ("Térmicas", TH_COLS)):
        if title not in wb.sheetnames:
            continue
        rows = wb[title].iter_rows(values_only=True)
        header = list(next(rows))
        keys = {h: k for h, _w, g, k in cols if g == "in" and k}
        idx = {k: header.index(h) for h, k in keys.items() if h in header}
        for row in rows:
            ref = str(row[0] or "").strip()
            if not ref:
                continue
            origen = str(row[idx["origen"]] or "") if "origen" in idx else ""
            if origen.lower().startswith("estimado"):
                continue
            vals = {k: (row[i] if k in ("sensor", "origen") else _num(row[i])) for k, i in idx.items() if k != "quitar"}
            if any(v not in (None, "") for k, v in vals.items() if k != "origen"):
                out[ref.upper()] = vals
    return out
