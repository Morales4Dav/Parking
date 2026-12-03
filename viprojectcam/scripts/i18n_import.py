#!/usr/bin/env python3
"""
Carga el Excel de traducciones (hoja «Textos»: ID | Pantalla | Español | English | Italiano | Português | Deutsch)
en src/i18n/translations.json, que usa la app.

    python3 -I scripts/i18n_import.py Viprojectcam_traducciones.xlsx [en it pt de]

Por defecto carga los idiomas que tengan algo escrito. Avisa de las filas en las que falta o sobra un {1}, {2}…
(esas no se cargan, para no romper el texto en pantalla).
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

from openpyxl import load_workbook

OUT = Path(__file__).resolve().parent.parent / "src" / "i18n" / "translations.json"
COLS = {"en": "english", "it": "italiano", "pt": "portugu", "de": "deutsch"}


def main(path: str, langs: list[str]):
    ws = load_workbook(path, read_only=True, data_only=True)["Textos"]
    rows = list(ws.iter_rows(values_only=True))
    head = [str(h or "").strip().lower() for h in rows[0]]
    es_col = next(i for i, h in enumerate(head) if h.startswith("espa"))
    col = {l: next((i for i, h in enumerate(head) if h.startswith(k)), None) for l, k in COLS.items()}
    out: dict[str, dict[str, str]] = {}
    warn = []
    for l in langs or [l for l in COLS if col[l] is not None]:
        i = col.get(l)
        if i is None:
            continue
        d = {}
        for r in rows[1:]:
            es = str(r[es_col] or "").strip()
            tr = str(r[i] or "").strip() if i < len(r) else ""
            if not es or not tr:
                continue
            if sorted(re.findall(r"\{\d+\}", es)) != sorted(re.findall(r"\{\d+\}", tr)):
                warn.append(f"{l} · {r[0]}: los {{n}} no coinciden → «{es}» / «{tr}»")
                continue
            d[es] = tr
        if d:
            out[l] = d
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    total = len(rows) - 1
    print(json.dumps({l: f"{len(d)}/{total}" for l, d in out.items()}, ensure_ascii=False))
    for w in warn[:40]:
        print("  aviso:", w)


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2:])
