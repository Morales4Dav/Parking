import visiotech from '../assets/logo-visiotech.svg?raw';

/** Logo de Visiotech + nombre de la herramienta, como en la web. */
export default function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <span className="block h-[26px] w-[130px] [&>svg]:h-full [&>svg]:w-full" aria-label="Visiotech" dangerouslySetInnerHTML={{ __html: visiotech }} />
      {!compact && (
        <>
          <span className="h-7 border-l border-vt-line" />
          <span className="font-title text-[20px] font-semibold tracking-wide text-vt-ink">Viproject<span className="text-vt-red">cam</span></span>
        </>
      )}
    </div>
  );
}
