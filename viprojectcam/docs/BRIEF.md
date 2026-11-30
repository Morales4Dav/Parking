# Viprojectcam — Brief para construir el boceto funcional (MVP de test)

> Documento de traspaso para Claude Code. Resume todo lo decidido en la fase de diseño (11–18 nov 2026) y define qué construir en el primer prototipo funcional.
> Propietario: David Morales (Producto, Visiotech). Idioma de la interfaz: **español**.

---

## 1. Qué es

Una herramienta web para que los **comerciales de proyectos de Visiotech** diseñen instalaciones de CCTV sobre un **mapa real** o un **plano del cliente**, vean qué cubre cada cámara (DORI, zona ciega, IR, sombras de muros), y saquen un **informe PDF** y un **presupuesto (listado de material)**.

Referencia de usabilidad: **IPVM Camera Calculator** (más moderno y más orientado a venta). Ideas tomadas también de **Davantis Site Planning** y **HiTools Designer** de Hikvision.

### Qué nos diferencia de IPVM
- Presupuesto / listado de material automático (IPVM no tiene BOM).
- Informe PDF con una página por cámara (snapshot del plano + instalación + ficha).
- Vista lateral (altura, inclinación, zona ciega) y comparador de lentes.
- Asistentes: perímetro con térmicas + analítica, y LPR.
- Origen de cada dato visible (ficha fabricante / regla Visiotech / calculado).
- Usuarios, equipos y proyectos compartidos.
- Catálogo real de Visiotech (no genérico).

---

## 2. Alcance del MVP de test

**Dentro:**
1. Lista de proyectos + crear proyecto (tipo + base).
2. Editor sobre mapa satélite gratuito con búsqueda de dirección / coordenadas.
3. Catálogo lateral con buscador y árbol por marca; arrastrar cámara al mapa.
4. Dibujo de cada cámara con zonas DORI, zona ciega, línea IR; girar y abrir/cerrar ángulo con tiradores.
5. Panel derecho: ficha + **Instalación (altura e inclinación vertical)** + DORI + muñeco/objetivo con simulación.
6. Muros dibujables que proyectan sombra sobre los conos.
7. Regla para medir en metros.
8. Subir plano (PNG/JPG/PDF) como capa sobre el mapa o suelto, con **calibración por cota real**.
9. Presupuesto: listado de material agrupado (sin precios) → Excel.
10. Informe PDF: plano general + resumen + una página por cámara.
11. Usuarios simulados (login falso), compartir proyecto (ver / editar).

**Fuera del MVP (fase 2):** asistente de perímetro completo, asistente LPR completo, 3D, DWG/DXF, precios, catálogo completo conectado, multiplanta real, cableado, cálculo de grabación.
Se pueden dejar las pantallas maquetadas pero sin lógica.

---

## 3. Stack recomendado para el boceto

| Pieza | Elección | Motivo |
|---|---|---|
| Front | **Vite + React + TypeScript** | rápido de montar |
| UI | Tailwind CSS | estilo moderno con poco esfuerzo |
| Mapa | **MapLibre GL JS** (o Leaflet) | gratis, sin API key de Google |
| Teselas satélite | **Esri World Imagery** (con atribución) | gratis para pruebas |
| Teselas callejero | OpenStreetMap | gratis |
| Geocodificación | **Nominatim (OSM)** | gratis; respetar 1 petición/s |
| Geometría | **Turf.js** | distancias y destinos en metros reales |
| Dibujo de conos/muros | capa GeoJSON en MapLibre (o SVG/canvas sobre el mapa) | |
| Estado | Zustand | simple |
| Persistencia MVP | **localStorage / IndexedDB** + export/import JSON | sin backend en el test |
| Excel | SheetJS (xlsx) | |
| PDF | **@react-pdf/renderer** o html → PDF (jsPDF + html2canvas) | |
| PDF.js | convertir plano PDF a imagen | |
| Backend (fase 2) | Supabase (auth, Postgres, storage, RLS) | usuarios, compartir |

> Importante: **no usar Google Maps/Street View** (licencia de pago). El usuario quiere mapa gratuito con escala real.

---

## 4. Pantallas (ver PNG de referencia)

Las maquetas están en `viprojectcam-pantallas-v3.zip` y `viprojectcam-informe/`:

| PNG | Pantalla | MVP |
|---|---|---|
| `00-crear-proyecto.png` | Crear proyecto: nombre, cliente, **tipo** y **base** | Sí |
| `01-editor-mapa.png` | Editor principal | Sí |
| `02-camara-instalacion.png` | Vista lateral ampliada + comparador de lentes | Sí (simplificado) |
| `03-plano-sobre-mapa.png` | Plano sobre satélite + calibración | Sí |
| `04-perimetro-termica.png` | Asistente perímetro térmico + analítica | Maqueta |
| `05-lpr.png` | Asistente LPR | Maqueta |
| `06-presupuesto.png` | Listado de material | Sí (sin precios) |
| `07-usuarios-compartir.png` | Usuarios y compartir | Sí (simulado) |
| `informe-p1..p6.png` + `ejemplo-informe-proyecto.pdf` | Informe exportado | Sí |

### 4.1 Crear proyecto
- Campos: nombre, cliente.
- **Tipo**: `generico` | `cctv` | `perimetral` | `lpr`. Solo **filtra** catálogo y herramientas; se puede cambiar después sin perder nada. Genérico muestra todo.
- **Base**: `mapa` (dirección o coordenadas) | `plano` (sin mapa; cota real obligatoria antes de colocar cámaras).

### 4.2 Editor (layout)
- **Barra superior**: nombre del proyecto, selector de base (Mapa / Satélite / Plano / En blanco), Compartir, Presupuesto (contador), Exportar.
- **Izquierda (300 px)**: buscador (referencia Visiotech, modelo o ref. fabricante), chips de tipo (IP, Térmicas, LPR, PTZ) y filtros (MP, focal, fija/varifocal, forma), árbol **Marca → productos**. Arrastrar al mapa o "+".
- **Centro**: mapa. Herramientas: seleccionar, muro, regla, polígono/perímetro, muñeco, texto. Zoom, norte. Panel de capas: DORI, IR, zona ciega, sombras, analítica, cableado.
- **Derecha (360 px)**, para la cámara seleccionada:
  1. Cabecera: Cn, marca, tipo, modelo, ref. Visiotech.
  2. Datos: resolución, sensor, lente, ángulo H, IR, tipo.
  3. **Instalación**: **altura (m)** e **inclinación vertical (°)** con sliders + mini vista lateral. **En PTZ no se pide inclinación** (se muestra alcance a zoom mín./máx.).
  4. DORI (fuente marcada) + zona ciega.
  5. Objetivo a X m: nivel DORI alcanzado + px/m, simulación día / noche IR / matrícula (desenfoque según px/m), slider de distancia sincronizado con el muñeco del mapa.

### 4.3 Catálogo — reglas de marcas
- Marcas CCTV: **Hikvision** (unifica Hikvision, Hikvision Value, Hikvision Pro y **Hikvision Solutions**), **EasyIP**, **Uniview**, **Safire Smart** (se muestra como fabricante propio, **no** como "OEM de TVT"), **Milesight**, **X-Security**, **Tertec** (*confirmar nombre*), **Sunell** (*confirmar si es "Sanel"*), **VCA**, **Avigilon**, **Pelco**, **AJAX (CCTV)**.
- La **categoría** del producto decide en qué tipo de proyecto/herramienta aparece (IP, PTZ, térmica, LPR).

---

## 5. Modelo de datos (TypeScript)

```ts
type ProjectType = 'generico' | 'cctv' | 'perimetral' | 'lpr';
type BaseKind = 'mapa' | 'plano';

interface User { id: string; name: string; email: string; role: 'admin' | 'comercial' | 'preventa' | 'invitado'; teamId?: string; }

interface Project {
  id: string; name: string; client?: string; type: ProjectType; base: BaseKind;
  ownerId: string;
  shares: { userId?: string; teamId?: string; permission: 'ver' | 'editar' }[];
  center?: { lat: number; lng: number; zoom: number }; address?: string;
  floors: Floor[];            // MVP: una planta "Exterior" o "Planta baja"
  createdAt: string; updatedAt: string;
}

interface Floor { id: string; name: string; overlays: PlanOverlay[]; walls: Wall[]; devices: PlacedCamera[]; markups: Markup[]; }

interface PlanOverlay {           // plano subido
  id: string; fileName: string; imageUrl: string;    // PDF convertido a imagen
  // georreferencia: esquina, rotación y escala (m por píxel de imagen)
  anchor: { lat: number; lng: number }; rotationDeg: number; metersPerPixel: number;
  opacity: number; locked: boolean;
  calibration?: { p1: [number, number]; p2: [number, number]; realMeters: number }; // en px de imagen
}

interface Wall { id: string; a: LatLng; b: LatLng; heightM: number; kind: 'muro' | 'columna' | 'valla'; }

interface PlacedCamera {
  id: string; label: string;      // C1, C2…
  productId: string;
  position: LatLng;
  bearingDeg: number;             // 0 = norte, horario
  heightM: number;                // altura de montaje
  tiltDeg?: number;               // inclinación vertical (no en PTZ)
  focalMm?: number;               // para varifocales (dentro del rango)
  hfovOverrideDeg?: number;
  targetDistanceM?: number;       // muñeco
  analytics?: { mode: 'externa' | 'camara'; vendor?: 'Davantis' | 'Xtralis' | 'Videologic' | 'Otra'; product?: string };
  notes?: string; locked?: boolean; color?: string;
}

interface CameraProduct {
  id: string;                     // referencia Visiotech
  manufacturerRef?: string;       // ref. del fabricante (p. ej. TVT para Safire Smart)
  brand: string; family?: string;
  category: 'ip' | 'ptz' | 'termica' | 'lpr';
  form: 'domo' | 'bullet' | 'turret' | 'ptz' | 'fisheye' | 'otra';
  resolution: { mp: number; w: number; h: number };
  sensor: string;                 // '1/3"'
  lens: { type: 'fija' | 'varifocal' | 'motorizada'; minMm: number; maxMm: number };
  hfovDeg: { atMin: number; atMax?: number }; vfovDeg?: { atMin: number; atMax?: number };
  irM?: number;
  dori?: { atMin: DORI; atMax?: DORI };   // metros, de ficha
  thermal?: { w: number; h: number; pitchUm: number; johnson: { det: [number, number]; rec: [number, number]; ide: [number, number] } }; // [persona, vehículo]
  ip?: string;
  sources: Partial<Record<'resolution'|'sensor'|'lens'|'hfov'|'dori'|'ir', 'ficha' | 'regla' | 'calculado'>>;
  datasheetUrl?: string; imageUrl?: string; webUrl?: string;
  active: boolean;
}
type DORI = { I: number; R: number; O: number; D: number };
type LatLng = { lat: number; lng: number };
```

---

## 6. Cálculos (lo importante)

### 6.1 Densidad de píxeles y DORI (EN 62676-4)
```
anchoEscena(d) = 2 · d · tan(HFOV/2)
ppm(d)         = pxHorizontal / anchoEscena(d)
distancia(umbral) = pxHorizontal / (2 · tan(HFOV/2) · umbral)
Umbrales: Identificación 250 px/m · Reconocimiento 125 · Observación 62,5 · Detección 25
```
- **Prioridad del dato**: si la ficha trae DORI → usar ficha (`fuente: ficha`). Si no → calcular (`fuente: calculado`).
- Varifocal: con DORI de ficha en focal mín. y máx., para una focal intermedia **calcular** con HFOV interpolado o con
  `HFOV(f) = 2 · atan(anchoSensor / (2f))` (anchoSensor 1/3" ≈ 4,8 mm; 1/2,8" ≈ 5,1 mm; 1/1,8" ≈ 7,2 mm). Marcar `calculado`.

### 6.2 Regla de lentes de Visiotech (cuando la referencia no dice focal)
- Fija → **2,8 mm**.
- Varifocal → **2,8–12 mm** o **2,7–13,5 mm** según modelo.
- Excepción: cámaras TVT/Safire **serie 386 → 3,6 mm**.
- Cualquier otra focal (0,75; 8–32…) **viene escrita en la referencia** → parsearla.
- Marcar `fuente: regla`.

### 6.3 Zona ciega (vista lateral)
```
inclinación α (bajo la horizontal), VFOV β, altura h
rayo inferior = α + β/2      → zonaCiega = h / tan(α + β/2)
rayo superior = α − β/2      → si ≤ 0 llega al horizonte; si no, alcance = h / tan(α − β/2)
VFOV ≈ HFOV · (pxV / pxH) si la ficha no lo da (aprox.)
```
Persona estándar 1,8 m; vehículo 1,5 m.

### 6.4 Dibujo sobre el mapa (metros reales)
- Usar Turf: `destination(origen, distanciaKm, rumbo)` para los vértices del cono.
- Cono = sector desde la cámara entre `rumbo ± HFOV/2`, radio = distancia D (o alcance térmico/LPR).
- Bandas: D (naranja), O (amarillo), R (azul), I (verde), de mayor a menor. Zona ciega rayada. IR = arco discontinuo rojo.
- **Orientación** en el informe: rumbo en grados + punto cardinal (N, NE…).

### 6.5 Sombras de muros (2D)
Para cada muro AB dentro del cono: polígono `A → proyección(A) → arco → proyección(B) → B`, con las proyecciones desde la cámara a radio > D, y **recortado al cono**. Rellenar con rayado oscuro. Si el segmento cámara–objetivo cruza un muro → objetivo **"Obstruido"** (en el panel y en la simulación).

### 6.6 Simulación del objetivo
Imagen ilustrativa (persona y matrícula), con desenfoque en función de ppm:
`blurCara = clamp((250/ppm − 1)·2, 0, 12)`, `blurMatrícula = clamp((180/ppm − 1)·1,6, 0, 8)`. Noche IR: escala de grises y fuera del alcance IR → muy oscuro.

### 6.7 Térmicas (fase 2, dejar datos preparados)
- Mostrar **dos alcances separados**: el del fabricante (criterio Johnson: 1,5 px detección, 6 reconocimiento, 12 identificación; persona 1,8×0,5 m, vehículo 4×1,4–1,5 m) y el **real con analítica**.
- El usuario elige analítica **externa** (Davantis, Xtralis, Videologic, otra + tipo) o **de la cámara**.
- Johnson ≈ 3× la distancia real de alarma: no prometer Johnson.

### 6.8 LPR (fase 2)
`pxMatrícula(d) = ppm(d) · 0,52 m` (matrícula europea). Zona válida: matrícula ≥ 130 px (≈ 250 px/m) **y** carril completo en imagen (`anchoEscena ≥ anchoCarril + margen`). Ángulos horizontal y vertical ≤ 30°.

### 6.9 Calibración de plano
Usuario marca P1 y P2 en el plano y escribe la medida real → `metersPerPixel = realM / |P1P2|px`. Si hay mapa, comparar con la distancia real en el satélite y avisar si la diferencia supera el 3 %.

---

## 7. Presupuesto (listado de material)
- Agrupado por categoría: Cámaras (del plano), Analítica (del plano), Grabación (sugerido), Accesorios (sugerido: soporte compatible, caja de conexiones, switch PoE).
- Columnas: referencia, descripción, cámaras (C1, C2…), origen (Del plano / Sugerido), unidades editables.
- **Precios desactivados** (toggle preparado): se conectarán a la tarifa diaria (PVD/PVI) más adelante.
- Exportar **Excel** (.xlsx) y meterlo también en el PDF.

## 8. Informe PDF (A4 apaisado)
1. **Plano general**: datos del proyecto (cliente, dirección, fecha, autor, referencia), resumen de cámaras numeradas, leyenda, plano con todos los alcances, norte y escala.
2. **Resumen**: tabla de cámaras (modelo, tipo, ubicación, altura, inclinación, orientación, lente, alcance clave) + listado de material + notas.
3. **Una página por cámara**: recorte del plano (snapshot) centrado en lo que ve esa cámara, con el resto de cámaras atenuadas y el muñeco; vista lateral (altura, inclinación, zona ciega); foto de producto; **Instalación** (altura, inclinación, orientación, coordenadas, soporte, caja); características; bloque de rendimiento según tipo (DORI / térmica / LPR); pie con la **fuente** del dato.

## 9. Usuarios y compartir
- Un **administrador** de quien cuelgan todos; ve todos los proyectos.
- Roles: administrador, comercial, preventa, invitado (instalador externo).
- **Solo el propietario decide** con quién comparte (usuario o equipo) y con qué permiso (ver / editar).
- Enlace de solo lectura para el cliente final (sin precios, caduca).
- MVP: usuarios simulados en local; fase 2 con Supabase + RLS.

---

## 10. Datos de prueba (seed)

```json
[
  {"id":"DS-2CD2143G2-I(2.8MM)","manufacturerRef":"DS-2CD2143G2-I","brand":"Hikvision","category":"ip","form":"domo",
   "resolution":{"mp":4,"w":2688,"h":1520},"sensor":"1/3\"","lens":{"type":"fija","minMm":2.8,"maxMm":2.8},
   "hfovDeg":{"atMin":103},"irM":30,"dori":{"atMin":{"D":67,"O":26,"R":13,"I":6}},"ip":"IP67",
   "sources":{"resolution":"ficha","sensor":"ficha","lens":"ficha","hfov":"ficha","dori":"ficha","ir":"ficha"},"active":true},
  {"id":"DS-2CD2143G2-I(4MM)","manufacturerRef":"DS-2CD2143G2-I","brand":"Hikvision","category":"ip","form":"domo",
   "resolution":{"mp":4,"w":2688,"h":1520},"sensor":"1/3\"","lens":{"type":"fija","minMm":4,"maxMm":4},
   "hfovDeg":{"atMin":84},"irM":30,"dori":{"atMin":{"D":80,"O":31,"R":16,"I":8}},
   "sources":{"dori":"ficha"},"active":true},
  {"id":"SF-IPB080A-4E1","brand":"Safire Smart","category":"ip","form":"bullet",
   "resolution":{"mp":4,"w":2560,"h":1440},"sensor":"1/3\"","lens":{"type":"fija","minMm":2.8,"maxMm":2.8},
   "hfovDeg":{"atMin":94},"irM":30,"dori":{"atMin":{"D":62,"O":25,"R":12,"I":6}},"ip":"IP67",
   "sources":{"dori":"ficha","lens":"ficha"},"active":false},
  {"id":"DS-2CD2643G2-IZS","brand":"Hikvision","category":"ip","form":"bullet",
   "resolution":{"mp":4,"w":2688,"h":1520},"sensor":"1/3\"","lens":{"type":"motorizada","minMm":2.8,"maxMm":12},
   "hfovDeg":{"atMin":103,"atMax":22.6},"irM":60,"sources":{"lens":"regla","hfov":"calculado"},"active":true},
  {"id":"iDS-2CD7A46G0/P-IZHSY(2.8-12MM)","brand":"Hikvision","category":"lpr","form":"bullet",
   "resolution":{"mp":4,"w":2688,"h":1520},"sensor":"1/1.8\"","lens":{"type":"motorizada","minMm":2.8,"maxMm":12},
   "hfovDeg":{"atMin":103,"atMax":22.6},"sources":{"hfov":"calculado"},"active":true},
  {"id":"DS-2TD2637-15/P","brand":"Hikvision","category":"termica","form":"bullet",
   "resolution":{"mp":4,"w":2688,"h":1520},"sensor":"VOx 17 µm","lens":{"type":"fija","minMm":15,"maxMm":15},
   "hfovDeg":{"atMin":24.5},"thermal":{"w":384,"h":288,"pitchUm":17,"johnson":{"det":[441,1353],"rec":[110,338],"ide":[55,169]}},
   "sources":{"hfov":"ficha"},"active":true},
  {"id":"DS-2TD2637-35/P","brand":"Hikvision","category":"termica","form":"bullet",
   "resolution":{"mp":4,"w":2688,"h":1520},"sensor":"VOx 17 µm","lens":{"type":"fija","minMm":35,"maxMm":35},
   "hfovDeg":{"atMin":10.7},"thermal":{"w":384,"h":288,"pitchUm":17,"johnson":{"det":[1029,3157],"rec":[257,789],"ide":[129,395]}},
   "sources":{"hfov":"ficha"},"active":true}
]
```

Analítica (referencia para fase 2):
```json
[
  {"vendor":"Davantis","product":"DFUSION /3","sensor":"termica 384x288","lensMm":35,"hfovDeg":8,"blindM":39,"detectPersonM":320,"conditions":"persona 1,8 m, cámara a 4 m, ΔT 2 °C"},
  {"vendor":"Davantis","product":"DFUSION /3 PRO","sensor":"termica 640x512","lensMm":100,"hfovDeg":6,"blindM":42,"detectPersonM":555},
  {"vendor":"Davantis","product":"DFUSION /3","sensor":"visible","lensMm":8,"hfovDeg":35,"blindM":10,"detectPersonM":62,"conditions":"cámara a 4 m"},
  {"vendor":"Xtralis","detectPersonM":null,"note":"pendiente de ficha"},
  {"vendor":"Videologic","detectPersonM":null,"note":"pendiente de ficha"}
]
```

Térmicas Sunell SN-TPC4204VT-F (384×288, Johnson, persona/vehículo): 9 mm 37° 265/812 m · 15 mm 28° 441/1.353 m · 25 mm 14° 735/2.255 m · 35 mm 10° 1.029/3.157 m · 50 mm 7,4° 1.471/4.510 m.

---

## 11. Fuentes de datos del catálogo (para después del MVP)
- **CATALOG.xlsx** — SharePoint `sites/purchasing` › Documentos › Fechas IA › Maestros. 21.624 filas, 86 columnas (Visiotech model, Supplier model, Category, status, Supplier, odoo status, PVD, PVI, WEB…). Filtrar: marcas CCTV de la lista, categoría IP/PTZ/térmica/LPR, `WEB = Si`, excluir "Fin del ciclo de vida". El conector de M365 solo lee ~580 filas → **pedir el fichero completo o export**.
- **Datasheets** — SharePoint sitios **PRODUCTO** y **Product2** (p. ej. `DS-2CD2143G2-I(S)_Datasheet_V5.5.113_20220527.pdf`).
- **FICHAS WEB CCTV.xlsx** — PRODUCTO › INFO GENERAL › CATEGORIAS › 01 CCTV › 03 DOCUMENTOS (estado de fichas por referencia).
- **Ficha web Visiotech** (campos: sensor, resolución, lente, ángulo, alcance IR, "Range performance" = DORI).
- **Atlas (PIM de Visiotech)** — tiene API interna; probablemente la mejor fuente estructurada a futuro.
- Para Safire Smart: buscar specs por la **ref. del fabricante (TVT)** aunque en la app se muestre como Safire Smart.

---

## 12. Plan de trabajo sugerido para el boceto
1. Scaffold Vite + React + TS + Tailwind + Zustand; layout de 3 columnas y barra superior.
2. Mapa MapLibre con OSM / Esri World Imagery, búsqueda Nominatim y coordenadas.
3. Catálogo desde `seed.json`, buscador y árbol por marca; arrastrar al mapa.
4. Motor de geometría (`lib/optics.ts`, `lib/geo.ts`) con tests unitarios de las fórmulas de la sección 6.
5. Render de conos DORI, zona ciega, IR; tiradores de rumbo y ángulo.
6. Panel derecho con Instalación (altura/inclinación), DORI y muñeco + simulación.
7. Muros + sombras + "Obstruido".
8. Regla de medida.
9. Subida de plano + calibración + opacidad/rotación/bloqueo.
10. Proyectos en localStorage, crear proyecto (tipo/base), export/import JSON.
11. Presupuesto + Excel.
12. Informe PDF (plano general, resumen, página por cámara con snapshot).
13. Usuarios simulados + compartir (ver/editar).

### Criterios de aceptación clave
- Con DS-2CD2143G2-I 2,8 mm, el cono muestra D 67 / O 26 / R 13 / I 6 m sobre el mapa y la regla mide esas distancias.
- Cambiar altura o inclinación actualiza la zona ciega en el mapa y en la vista lateral.
- Un muro dentro del cono genera sombra y el muñeco detrás aparece "Obstruido".
- Calibrar un plano con una cota de 60 m y medir con la regla esa misma cota da 60 m (±1 %).
- El PDF tiene 2 + N páginas (N = cámaras) y cada página de cámara muestra su recorte del plano.
- El Excel lista una línea por referencia con las unidades correctas.

---

## 13. Pendiente de decidir
- Confirmar nombres de marca: **Tertec** y **Sanel/Sunell**.
- Fotos de producto: ¿web de Visiotech o repositorio interno?
- ¿Foto real de obra por cámara en el informe?
- Plantilla del PDF: corporativa Visiotech o con logo del instalador.
- Datos de alcance de **Xtralis**, **Videologic** y analítica integrada de cámara.
- Precios: fuente y frecuencia (tarifa diaria PVD/PVI).
- Backend definitivo y SSO corporativo (Microsoft 365).
