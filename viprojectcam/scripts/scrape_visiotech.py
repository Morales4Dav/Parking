#!/usr/bin/env python3
"""
Descarga la tabla de especificaciones de cada cámara desde la web pública de Visiotech.

    python3 scripts/scrape_visiotech.py src/data/catalog.local.json salida.json [--delay 1.0] [--workers 3]

- URL: https://www.visiotechsecurity.com/es/productos/{referencia en minúsculas, «/» → «_»}-detail
- Solo guarda la tabla «specs» (campo → valor) y la URL; comprueba que la página es de esa referencia.
- Reanudable: lo ya descargado en salida.json no se vuelve a pedir.
- Va despacio (1 petición/s por defecto) para no cargar la web.
"""
from __future__ import annotations

import html
import json
import re
import ssl
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

BASE = "https://www.visiotechsecurity.com/es/productos/"
CA = "/root/.ccr/ca-bundle.crt"


def url_for(ref: str) -> str:
    slug = ref.strip().lower().replace("/", "_")
    return BASE + urllib.parse.quote(slug, safe="()_-.+") + "-detail"


def clean(s: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<br\s*/?>", " · ", re.sub(r"<(?!br)[^>]+>", " ", s)))).strip(" ·")


def parse_specs(page: str) -> dict[str, str]:
    i = page.find('class="specs"')
    if i < 0:
        return {}
    j = page.find("</table>", i)
    out: dict[str, str] = {}
    for row in re.findall(r"<tr[^>]*>(.*?)</tr>", page[i:j], re.S):
        cells = [clean(c) for c in re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>", row, re.S)]
        if len(cells) >= 2 and cells[0]:
            out[cells[0]] = cells[1]
    return out


def main(catalog: str, out_path: str, delay: float = 1.0, workers: int = 1):
    ctx = ssl.create_default_context(cafile=CA) if Path(CA).exists() else ssl.create_default_context()
    refs = [p["id"] for p in json.loads(Path(catalog).read_text(encoding="utf-8")) if not p.get("notInCatalog")]
    out = json.loads(Path(out_path).read_text(encoding="utf-8")) if Path(out_path).exists() else {}
    todo = [r for r in refs if r not in out]
    print(f"{len(refs)} referencias · {len(out)} ya descargadas · {len(todo)} por descargar", flush=True)
    from concurrent.futures import ThreadPoolExecutor

    def fetch(ref: str):
        url = url_for(ref)
        rec = {"url": url}
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (Viprojectcam; ficha tecnica)"})
            with urllib.request.urlopen(req, context=ctx, timeout=30) as r:
                page = r.read().decode("utf-8", "ignore")
            specs = parse_specs(page)
            # ¿Es la página de esta referencia? (la web puede servir otra página con tabla)
            norm = lambda s: re.sub(r"[^a-z0-9]", "", s.lower())
            rec["match"] = norm(ref) in norm(page)
            rec["specs"] = specs
        except Exception as e:  # noqa: BLE001
            rec["error"] = str(getattr(e, "code", e))
        time.sleep(delay)
        return ref, rec

    with ThreadPoolExecutor(max_workers=workers) as pool:
        for n, (ref, rec) in enumerate(pool.map(fetch, todo), 1):
            out[ref] = rec
            if n % 25 == 0 or n == len(todo):
                Path(out_path).write_text(json.dumps(out, ensure_ascii=False, indent=0), encoding="utf-8")
                ok = sum(1 for v in out.values() if v.get("specs") and v.get("match"))
                print(f"{n}/{len(todo)} · con ficha: {ok}", flush=True)
    Path(out_path).write_text(json.dumps(out, ensure_ascii=False, indent=0), encoding="utf-8")


if __name__ == "__main__":
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    d = float(sys.argv[sys.argv.index("--delay") + 1]) if "--delay" in sys.argv else 1.0
    w = int(sys.argv[sys.argv.index("--workers") + 1]) if "--workers" in sys.argv else 1
    main(sys.argv[1], sys.argv[2], d, w)
