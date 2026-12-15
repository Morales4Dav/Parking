#!/usr/bin/env python3
"""Añade a catalog.local.json los soportes y cajas compatibles de cada cámara.

Lee el Excel «Cámaras y soportes compatibles CCTV» (hojas «Detalle por accesorio» y
«Cámaras sin soportes») y escribe en cada cámara `acc`: lista de accesorios
{t: tipo, r: referencia, rec: recomendado, m: montajes, w: se monta junto con}.
Una cámara de la hoja «sin soportes» queda con `acc: []`. No copia stock.

Uso: python3 scripts/mounts_from_excel.py Excel.xlsx [src/data/catalog.local.json]
"""
import json, sys, openpyxl

TYPE = {'Caja de conexiones': 'caja', 'Soporte de pared': 'pared', 'Soporte de techo': 'techo',
        'Soporte de poste': 'poste', 'Soporte de esquina': 'esquina', 'Otros soportes': 'otros'}
MOUNT = {'Pared': 'pared', 'Techo': 'techo', 'Poste': 'poste', 'Esquina': 'esquina'}

def refs(s):
    return [x.strip() for x in str(s or '').replace('+', '·').split('·') if x.strip() and x.strip() != '—']

def main(xlsx, cat_path='src/data/catalog.local.json'):
    wb = openpyxl.load_workbook(xlsx, read_only=True)
    acc = {}
    for r in list(wb['Detalle por accesorio'].iter_rows(values_only=True))[1:]:
        cam, t, ref, rec, mounts, withs = r[4], TYPE.get(r[5]), r[6], r[7], r[8], r[9]
        if not cam or not t or not ref or ref == '—':
            continue
        a = {'t': t, 'r': str(ref).strip(), 'm': [MOUNT[m.strip()] for m in str(mounts or '').split(',') if m.strip() in MOUNT]}
        if rec == 'Sí': a['rec'] = True
        w = refs(withs)
        if w: a['w'] = w
        lst = acc.setdefault(str(cam).strip(), [])
        if not any(x['r'] == a['r'] and x['t'] == a['t'] for x in lst):
            lst.append(a)
    for r in list(wb['Cámaras sin soportes'].iter_rows(values_only=True))[1:]:
        if r[4]: acc.setdefault(str(r[4]).strip(), [])
    cat = json.load(open(cat_path))
    hit = 0
    for p in cat:
        a = acc.get(p['id']) if p['id'] in acc else acc.get(p.get('manufacturerRef') or '')
        if a is None:
            p.pop('acc', None); continue
        p['acc'] = a; hit += 1
    json.dump(cat, open(cat_path, 'w'), ensure_ascii=False, separators=(',', ':'))
    print(f'{len(acc)} cámaras en el Excel · {hit} en el catálogo con datos · {sum(1 for p in cat if p.get("acc") == [])} sin soportes')

if __name__ == '__main__':
    main(*sys.argv[1:])
