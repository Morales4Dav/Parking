import type { ReactNode } from 'react';
import Logo from './Logo';
import LangSelect from './LangSelect';
import SatThumb from './SatThumb';
import { buildLabel } from '../data/catalog';

/** Entrada en dos mitades: formulario a la izquierda y presentación sobre satélite a la derecha. */
export default function LoginLayout({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="flex h-full bg-white">
      <div className="flex w-full max-w-[560px] shrink-0 flex-col overflow-y-auto px-14 py-12">
        <div className="flex items-center justify-between"><Logo /><LangSelect /></div>
        <div className="my-auto py-10">
          <h1 className="font-title text-[38px] font-normal text-vt-ink">{title}</h1>
          <p className="mt-1 text-vt-mute">{subtitle}</p>
          <div className="mt-8">{children}</div>
        </div>
        <p className="text-xs text-[#9a9a9a]">{buildLabel()} · Uso interno Visiotech</p>
      </div>
      <div className="relative hidden flex-1 lg:block">
        <SatThumb lat={40.41695} lng={-3.70345} zoom={18} n={7} className="absolute inset-0" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#282a36]/95 to-[#282a36]/55" />
        <svg className="absolute right-[12%] top-[14%] opacity-70" width="340" height="300" viewBox="0 0 340 300" aria-hidden>
          <path d="M60 260 L300 40 A300 300 0 0 1 330 230 Z" fill="#f97316" opacity=".35" />
          <path d="M60 260 L230 105 A200 200 0 0 1 252 215 Z" fill="#eab308" opacity=".45" />
          <path d="M60 260 L160 170 A110 110 0 0 1 168 238 Z" fill="#2563eb" opacity=".5" />
          <path d="M60 260 L105 220 A50 50 0 0 1 109 250 Z" fill="#16a34a" opacity=".7" />
          <circle cx="60" cy="260" r="13" fill="#ca181a" stroke="#fff" strokeWidth="4" />
        </svg>
        <div className="absolute bottom-[18%] left-16 max-w-[560px] text-white">
          <div className="font-title text-[44px] font-semibold leading-tight">Diseña la instalación sobre el mapa real</div>
          <p className="mt-4 text-base leading-relaxed text-white/90">
            Cámaras del catálogo Visiotech con su DORI de ficha, zona ciega, relieve, analítica y listado de material en un clic.
          </p>
          <div className="mt-8 flex gap-10">
            {[['IP · PTZ · Térmicas', 'todo el catálogo CCTV'], ['DORI y analítica', 'de ficha o calculados'], ['PDF + Excel', 'informe y pedido']].map(([a, b]) => (
              <div key={a}><div className="font-title text-2xl font-bold">{a}</div><div className="text-sm text-white/75">{b}</div></div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
