import { blurFace, blurPlate } from '../../lib/optics';

/** Simulación ilustrativa del objetivo: desenfoque según px/m (sección 6.6). */
export default function TargetSim({ ppm, inIr, obstructed, outOfView }: { ppm: number; inIr: boolean; obstructed: boolean; outOfView: boolean }) {
  const bf = blurFace(ppm);
  const bp = blurPlate(ppm);
  const night = `grayscale(1) brightness(${inIr ? 1.1 : 0.15}) contrast(1.1)`;
  // De noche la matrícula (retrorreflectante) devuelve el IR: fondo muy blanco, caracteres oscuros y el resto oscuro.
  const plateNight = `grayscale(1) brightness(${inIr ? 1.15 : 0.12}) contrast(${inIr ? 1.6 : 1})`;
  const tile = (label: string, content: JSX.Element, filter: string, dark = false) => (
    <div className={`relative h-24 overflow-hidden rounded-lg ${dark ? 'bg-slate-800' : 'bg-slate-200'}`}>
      <div className="h-full w-full" style={{ filter }}>{content}</div>
      <span className="absolute bottom-1 left-1 rounded bg-navy/90 px-1.5 text-[10px] font-semibold text-white">{label}</span>
      {(obstructed || outOfView) && (
        <div className="absolute inset-0 grid place-items-center bg-slate-900/70 text-xs font-bold text-white">
          {obstructed ? 'Obstruido' : 'Fuera de campo'}
        </div>
      )}
    </div>
  );
  const person = (
    <svg viewBox="0 0 100 110" className="h-full w-full">
      <rect width="100" height="110" fill="#cbd5c0" />
      <rect y="80" width="100" height="30" fill="#9ca3af" />
      <circle cx="50" cy="30" r="13" fill="#e0b48f" />
      <path d="M37 26 q13 -16 26 0 v-6 q-13 -12 -26 0z" fill="#3f2a1d" />
      <circle cx="45" cy="30" r="1.6" fill="#1f2937" />
      <circle cx="55" cy="30" r="1.6" fill="#1f2937" />
      <path d="M45 37 q5 3 10 0" stroke="#7c2d12" strokeWidth="1.4" fill="none" />
      <path d="M30 95 v-35 q0 -14 20 -14 q20 0 20 14 v35z" fill="#1e3a8a" />
      <rect x="38" y="92" width="9" height="18" fill="#1f2937" />
      <rect x="53" y="92" width="9" height="18" fill="#1f2937" />
    </svg>
  );
  const plate = (
    <svg viewBox="0 0 100 110" className="h-full w-full">
      <rect width="100" height="110" fill="#475569" />
      <rect x="8" y="42" width="84" height="22" rx="2" fill="#f8fafc" stroke="#0f172a" />
      <rect x="8" y="42" width="9" height="22" fill="#1d4ed8" />
      <text x="55" y="58" fontFamily="monospace" fontWeight="700" fontSize="13" textAnchor="middle" fill="#0f172a">1919 VCF</text>
    </svg>
  );
  const plateAtNight = (
    <svg viewBox="0 0 100 110" className="h-full w-full">
      <rect width="100" height="110" fill="#111827" />
      <rect x="8" y="42" width="84" height="22" rx="2" fill="#ffffff" stroke="#e5e7eb" />
      <rect x="8" y="42" width="9" height="22" fill="#9ca3af" />
      <text x="55" y="58" fontFamily="monospace" fontWeight="700" fontSize="13" textAnchor="middle" fill="#0f172a">1919 VCF</text>
    </svg>
  );
  return (
    <div className="grid grid-cols-2 gap-2">
      {tile('Persona · día', person, `blur(${bf}px)`)}
      {tile('Persona · noche IR', person, `blur(${bf}px) ${night}`, true)}
      {tile('Matrícula · día', plate, `blur(${bp}px)`)}
      {tile('Matrícula · noche IR', plateAtNight, `blur(${bp}px) ${plateNight}`, true)}
    </div>
  );
}
