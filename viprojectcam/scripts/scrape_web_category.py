#!/usr/bin/env python3
"""
Recorre categorías de la web pública de Visiotech y descarga la ficha de cada producto.

    python3 scripts/scrape_web_category.py salida.json /es/productos/networking/switching/gestionable [...]

- Lista los productos de cada categoría página a página («/results,1-60», «/results,31-60»…: la web da 30 por página).
- De cada ficha guarda: referencia y nombre (del <title>: «Nombre | REF»), URL, categoría y la tabla de specs.
- Reanudable: lo que ya está en salida.json no se vuelve a pedir. Va despacio (1 petición/s).
"""
from __future__ import annotations

import json
import re
import ssl
import sys
import time
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from scrape_visiotech import CA, clean, parse_specs  # noqa: E402

SITE = "https://www.visiotechsecurity.com"
UA = {"User-Agent": "Mozilla/5.0 (Viprojectcam; ficha tecnica)"}
ctx = ssl.create_default_context(cafile=CA) if Path(CA).exists() else ssl.create_default_context()


def get(url: str) -> str:
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), context=ctx, timeout=60) as r:
        return r.read().decode("utf-8", "ignore")


def list_category(path: str, delay: float) -> list[str]:
    seen: list[str] = []
    start = 1
    while True:
        page = get(f"{SITE}{path}/results,{start}-60")
        links = [l for l in dict.fromkeys(re.findall(r'href="(/es/productos/[^"]+-detail)"', page)) if l.startswith(path + "/")]
        new = [l for l in links if l not in seen]
        if not new:
            break
        seen += new
        start += len(links)
        time.sleep(delay)
    return seen


def product(url: str) -> dict:
    page = get(SITE + url)
    title = clean((re.search(r"<title>(.*?)</title>", page, re.S) or [None, ""])[1])
    name, _, ref = title.rpartition("|")
    h1 = re.search(r"<h1[^>]*>(.*?)</h1>", page, re.S)
    ref = clean(h1.group(1)) if h1 else ref.strip()
    return {"ref": ref, "name": name.strip() or title, "url": SITE + url, "specs": parse_specs(page)}


def main(out_path: str, cats: list[str], delay: float = 1.0):
    out = json.loads(Path(out_path).read_text(encoding="utf-8")) if Path(out_path).exists() else {}
    have = {v["url"] for v in out.values()}
    for cat in cats:
        urls = list_category(cat, delay)
        print(f"{cat}: {len(urls)} productos", flush=True)
        for u in urls:
            if SITE + u in have:
                # ya descargado: solo se apunta que también está en esta categoría
                for v in out.values():
                    if v["url"] == SITE + u and cat not in v["cats"]:
                        v["cats"].append(cat)
                continue
            try:
                rec = product(u)
                rec["cats"] = [cat]
                out[rec["ref"]] = rec
                have.add(rec["url"])
            except Exception as e:  # noqa: BLE001
                print("  error", u, e, flush=True)
            time.sleep(delay)
        Path(out_path).write_text(json.dumps(out, ensure_ascii=False, indent=0), encoding="utf-8")
    print(f"total {len(out)}", flush=True)


if __name__ == "__main__":
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2:])
