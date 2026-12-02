/** Imagen de satélite (teselas de Esri) centrada en un punto: miniaturas de proyectos y portada. */
const tile = (z: number, x: number, y: number) =>
  `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;

export default function SatThumb({ lat, lng, zoom = 17, n = 3, className = '' }: { lat: number; lng: number; zoom?: number; n?: number; className?: string }) {
  const z = Math.round(zoom);
  const k = 2 ** z;
  const fx = ((lng + 180) / 360) * k;
  const lr = (lat * Math.PI) / 180;
  const fy = ((1 - Math.log(Math.tan(lr) + 1 / Math.cos(lr)) / Math.PI) / 2) * k;
  const x0 = Math.floor(fx) - Math.floor(n / 2);
  const y0 = Math.floor(fy) - Math.floor(n / 2);
  // Desplazamiento para que el punto quede en el centro del contenedor
  const ox = (fx - x0) * 256;
  const oy = (fy - y0) * 256;
  const cells = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) cells.push([x0 + i, y0 + j, i, j]);
  return (
    <div className={`overflow-hidden bg-[#5b6450] ${className.includes("absolute") ? className : `relative ${className}`}`}>
      <div className="absolute" style={{ left: `calc(50% - ${ox}px)`, top: `calc(50% - ${oy}px)`, width: n * 256, height: n * 256 }}>
        {cells.map(([x, y, i, j]) => (
          <img key={`${x}-${y}`} src={tile(z, x, y)} alt="" draggable={false} className="absolute h-64 w-64 max-w-none select-none" style={{ left: i * 256, top: j * 256 }} />
        ))}
      </div>
    </div>
  );
}
