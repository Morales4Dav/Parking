# Viprojectcam — boceto funcional (MVP de test)

Herramienta web para que los comerciales de proyectos diseñen instalaciones de CCTV sobre un mapa real
o un plano del cliente, vean qué cubre cada cámara (DORI, zona ciega, IR, sombras de muros) y saquen
un informe PDF y un listado de material.

- Brief completo: [`docs/BRIEF.md`](docs/BRIEF.md) · maquetas en [`docs/mockups/`](docs/mockups/)

## Arrancar

```bash
cd viprojectcam
npm install
npm run dev      # http://localhost:5173
npm test         # tests de las fórmulas (optics / geo)
npm run build
npm run build:single   # un único HTML autocontenido en dist-single/ (se abre con doble clic, sin servidor)
```

El HTML único incluye el catálogo local si existe: **no publicarlo** (lleva datos internos).

### Con servidor: usuarios reales y feedback

`npm run build:server` compila la app para el servidor (`server/`, Node.js ≥ 22.13 sin dependencias):
registro con email corporativo, proyectos guardados y compartidos en el servidor, botón **Feedback**
(errores y mejoras, con captura del mapa) y **Administración** (usuarios, equipos, comentarios).
El catálogo lo sirve la API solo con sesión iniciada. Instalación: [`server/README.md`](server/README.md).

```bash
bash scripts/package_server.sh     # genera viprojectcam-servidor.tar.gz para instalar
```

Sin backend: los datos se guardan en IndexedDB del navegador. Se pueden exportar/importar proyectos en JSON.

### Catálogo real (local, fuera de git)

El repositorio es público, así que el catálogo de Visiotech **no se sube**. Para cargarlo:

```bash
pip install pandas openpyxl
python3 scripts/import_catalog.py /ruta/CATALOG.xlsx --plantilla fichas_y_calculos.xlsx  # libro con fórmulas DORI / noche / Johnson
python3 scripts/import_catalog.py /ruta/CATALOG.xlsx --fichas fichas_y_calculos.xlsx     # aplica las filas que ya no son «Estimado…»
```

**DORI sin ficha**: con focal + ancho de sensor (o tamaño de píxel) + resolución H se calcula
`distancia = focal · pxH / (anchoSensor · umbral)`. Con la DS-2CD2143G2-I 4 mm (2688 px × 2,0 µm) da exactamente su ficha
(80 / 32 / 16 / 8 m). En gran angular la ficha puede diferir (2,8 mm: 56 m calculado frente a 67 m de ficha), por eso la ficha manda.

Genera `src/data/catalog.local.json`, `src/data/nvr.local.json` y `docs/catalog-import-report.local.md` (ignorados por git). Con `--nvr-excel listado_nvr.xlsx` saca también el listado de grabadores en Excel. Solo lee
referencia, ref. fabricante, descripción, proveedor, estado y WEB; nunca costes, márgenes ni precios.
Sin ese fichero la app usa el catálogo de prueba (`src/data/specs-verified.json`).

Lo que no viene en el CATALOG (sensor, ángulo, DORI…) se estima y el producto muestra «Datos estimados»
hasta completarlo con Atlas o la ficha del fabricante (buscando por la ref. del fabricante, que no se muestra en la app).
Las fichas verificadas de `specs-verified.json` siempre mandan.

## Qué hay hecho

| Brief | Estado |
|---|---|
| Lista de proyectos, crear (tipo + base), duplicar, borrar, export/import JSON | ✅ |
| Mapa (OSM / Esri World Imagery), búsqueda Nominatim o coordenadas, escala | ✅ |
| Catálogo con buscador, chips, árbol por marca, filtro por tipo de proyecto; arrastrar o "+" | ✅ |
| Conos DORI (bandas), zona ciega rayada, arco IR, recorte por inclinación | ✅ |
| Tiradores: mover, girar, abrir/cerrar ángulo (varifocales → focal) | ✅ |
| Panel: ficha, Instalación (altura/inclinación + vista lateral), DORI con fuente, objetivo + simulación día/noche/matrícula | ✅ |
| Muros con sombra 2D recortada al cono y objetivo "Obstruido" | ✅ |
| Regla en metros, anotaciones de texto | ✅ |
| Plano PNG/JPG/PDF (1.ª página) sobre mapa o suelto; mover, rotar, opacidad, bloquear; calibración por cota | ✅ |
| Presupuesto (solo cámaras, sin precios), unidades editables → Excel | ✅ |
| Informe PDF A4 apaisado: plano general + resumen + una página por cámara con su recorte | ✅ |
| Usuarios: simulados en el HTML local; reales en el servidor (registro, roles, equipos, compartir ver/editar) | ✅ |
| Feedback de usuarios (error / mejora, con captura y contexto) y su gestión por el administrador | ✅ (servidor) |
| Analíticas: el proyecto elige la de térmicas y visibles (Davantis Daview…), cada cámara puede cambiarla; alcance en banda morada | ✅ (faltan fichas) |
| Asistentes perímetro/LPR, 3D, DWG/DXF, precios, multiplanta, cableado, grabación | Fase 2 |

### Versión 2 (pendiente)

- Presupuesto: por cada cámara, cómo va instalada (pared, poste, techo, esquina) y **soportes recomendados** compatibles.
- Presupuesto: grabador sugerido a partir del listado de NVR (`src/data/nvr.local.json`: canales, discos, PoE, resolución máx.).
- Distancias de las analíticas (Davantis Daview, Xtralis, Videologic) cuando lleguen sus fichas.

## Estructura

```
src/
  types.ts                 modelo de datos (sección 5 del brief)
  data/catalog.json        seed de productos · catalog.ts marcas y etiquetas · users.ts usuarios simulados
  lib/optics.ts            DORI / px/m, regla de lentes, HFOV por focal, zona ciega, simulación  (+ tests)
  lib/geo.ts               destino/distancia (Turf), conos, sombras, plano ↔ píxel, calibración (+ tests)
  lib/scene.ts             GeoJSON de cada capa a partir de la planta
  lib/sideView.ts          vista lateral (SVG, se usa en panel y PDF)
  lib/budget.ts, excel.ts  listado de material
  lib/report.ts            informe PDF (jsPDF + capturas del mapa)
  lib/planUpload.ts        PNG/JPG/PDF → imagen (PDF.js)
  store/store.ts           Zustand + persistencia IndexedDB, permisos
  components/              pantallas (proyectos, editor, presupuesto, compartir)
```

## Decisiones y supuestos

- **Prioridad del dato**: DORI de ficha si existe (focal mín./máx.); en focales intermedias se calcula y se marca *Calculado*.
- **HFOV intermedio** en varifocales: se interpola la "anchura efectiva" de sensor `2·f·tan(HFOV/2)` entre focal mín. y máx. para respetar los dos valores de ficha; si solo hay uno, fórmula del sensor.
- **Nivel DORI del objetivo** según las bandas (ficha o calculadas); los px/m mostrados y el desenfoque son siempre calculados.
- **Tiradores de ángulo** solo en varifocales/motorizadas (en una lente fija el ángulo no cambia).
- **Térmicas**: se dibujan con los alcances Johnson (persona) y aviso de "no prometer Johnson".
- **Analíticas** (`src/data/analytics.ts`): Davantis **Daview** (no se distribuye DFUSION), Xtralis y Videologic,
  pendientes de ficha. Con la referencia del fabricante (cámara + lente → distancia) se deduce cuántos px de alto
  necesita una persona de 1,8 m y con eso se calcula el alcance de cualquier térmica del plano; visibles, escalando
  por el ángulo. Mientras no haya ficha se puede poner el alcance a mano en cada cámara.
- **Calibración**: el punto P1 queda fijo en el mapa al reescalar. La comparación con el satélite (aviso > 3 %) se muestra; en la primera calibración es orientativa porque el plano aún no está situado.
- **Excel**: se usa `xlsx@0.18.5` de npm solo para escribir (el CDN oficial de SheetJS no era accesible). Cambiar a la versión del CDN o a ExcelJS antes de producción.
- El presupuesto lista **solo cámaras IP** (sin soportes, cajas, grabadores, switch ni licencias).
- Marca **Sunell** marcada con `*` (pendiente de confirmar nombre). **ThermTec** confirmada (en el brief aparecía como "Tertec").
