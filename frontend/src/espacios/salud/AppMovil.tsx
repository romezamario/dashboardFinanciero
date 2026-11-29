import { useEffect, useRef, useState, type ReactNode } from "react";
import { BotonTema } from "../../components/BotonTema";
import { supabase } from "../../lib/supabase";
import { Segmentado } from "../../components/Segmentado";
import { desplazamientoJalar, GRUPOS, grupoDe, UMBRAL_JALAR, type Grupo, type Pestana } from "./navegacion";

// Piezas de Salud con aspecto de app en el celular (< 640 px): encabezado fijo
// translúcido, título grande, barra de pestañas abajo y "jalar para actualizar".
// En sm+ todo se ve como antes (mismo encabezado que MarcoEspacio).

const ICONOS: Record<Grupo, string[]> = {
  // Sol
  hoy: [
    "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
    "M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41",
  ],
  // Luna
  sueno: ["M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"],
  // Corazón con pulso
  corazon: [
    "M19.5 12.57 12 20l-7.5-7.43A5 5 0 1 1 12 6.01a5 5 0 1 1 7.5 6.57",
    "M7 12h2.5l1.5-2.5 2 5 1.5-2.5H17",
  ],
  // Persona corriendo
  actividad: ["M13 4.5a1.5 1.5 0 1 0 3 0 1.5 1.5 0 0 0-3 0", "M7 21l3-6 3 2v5M9 9l3-2 3 3 3 1M12 7l-2 6"],
  // Más
  mas: ["M5 12h.01M12 12h.01M19 12h.01"],
};

function Icono({ grupo }: { grupo: Grupo }) {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={grupo === "mas" ? 3 : 1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONOS[grupo].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

const FONDO_TRANSLUCIDO = "color-mix(in srgb, var(--page-plane) 82%, transparent)";

/** Marco de la página de Salud: en el celular, barra superior fija y título
 * grande; en sm+ igual que MarcoEspacio. */
export function MarcoSalud({
  onIrAInicio,
  subtitulo,
  children,
}: {
  onIrAInicio: () => void;
  subtitulo?: ReactNode;
  children: ReactNode;
}) {
  const [conSombra, setConSombra] = useState(false);
  useEffect(() => {
    const alDesplazar = () => setConSombra(window.scrollY > 40);
    alDesplazar();
    window.addEventListener("scroll", alDesplazar, { passive: true });
    return () => window.removeEventListener("scroll", alDesplazar);
  }, []);

  return (
    <div style={{ background: "var(--page-plane)", minHeight: "100vh" }}>
      <header
        className="sticky top-0 z-30 sm:static"
        style={{
          borderBottom: `1px solid ${conSombra ? "var(--border)" : "transparent"}`,
          background: FONDO_TRANSLUCIDO,
          backdropFilter: "saturate(180%) blur(16px)",
          WebkitBackdropFilter: "saturate(180%) blur(16px)",
        }}
      >
        <div className="sm:hidden" style={{ borderBottom: "none" }}>
          <div className="grid h-12 grid-cols-[1fr_auto_1fr] items-center px-2">
            <button
              onClick={onIrAInicio}
              className="flex h-11 items-center gap-0.5 justify-self-start rounded-lg px-2 text-base"
              style={{ color: "var(--marca)", WebkitTapHighlightColor: "transparent" }}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M15 18l-6-6 6-6" />
              </svg>
              Inicio
            </button>
            <span
              className="text-base font-semibold transition-opacity duration-200"
              style={{ color: "var(--text-primary)", opacity: conSombra ? 1 : 0 }}
              aria-hidden={!conSombra}
            >
              Salud
            </span>
            <div className="justify-self-end">
              <BotonTema soloIconoEnMovil />
            </div>
          </div>
        </div>
        <div className="hidden flex-wrap items-center justify-between gap-2 px-6 py-4 sm:flex" style={{ borderBottom: "1px solid var(--border)" }}>
          <div className="flex items-center gap-3">
            <button
              onClick={onIrAInicio}
              className="whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium"
              style={{ background: "var(--surface-1)", border: "1px solid var(--border)", color: "var(--text-secondary)" }}
              title="Volver a la página de inicio"
            >
              ← Inicio
            </button>
            <h1 className="text-base font-semibold" style={{ color: "var(--text-primary)" }}>
              Salud
            </h1>
          </div>
          <div className="flex items-center gap-4">
            {subtitulo}
            <BotonTema soloIconoEnMovil />
            <button onClick={() => supabase.auth.signOut()} className="whitespace-nowrap rounded-full px-3 py-1 text-xs" style={{ color: "var(--text-secondary)" }}>
              Cerrar sesión
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-4 px-4 pb-[calc(7rem+env(safe-area-inset-bottom))] pt-1 sm:space-y-6 sm:p-6">
        <div className="sm:hidden">
          <h1 className="text-3xl font-bold tracking-tight" style={{ color: "var(--text-primary)" }}>
            Salud
          </h1>
          {subtitulo && <div className="mt-0.5">{subtitulo}</div>}
        </div>
        {children}
      </main>
    </div>
  );
}

/** Barra de pestañas fija abajo (solo celular). */
export function BarraInferior({ pestana, onGrupo }: { pestana: Pestana; onGrupo: (g: Grupo) => void }) {
  const activo = grupoDe(pestana).id;
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-30 select-none sm:hidden"
      aria-label="Secciones de Salud"
      style={{
        background: FONDO_TRANSLUCIDO,
        backdropFilter: "saturate(180%) blur(16px)",
        WebkitBackdropFilter: "saturate(180%) blur(16px)",
        borderTop: "1px solid var(--border)",
        paddingBottom: "max(env(safe-area-inset-bottom), 6px)",
      }}
    >
      <div className="mx-auto grid max-w-md grid-cols-5">
        {GRUPOS.map((g) => {
          const esActivo = g.id === activo;
          return (
            <button
              key={g.id}
              onClick={() => onGrupo(g.id)}
              aria-current={esActivo ? "page" : undefined}
              className="flex h-14 flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-transform active:scale-90"
              style={{ color: esActivo ? "var(--marca)" : "var(--text-muted)", WebkitTapHighlightColor: "transparent" }}
            >
              <Icono grupo={g.id} />
              {g.etiqueta}
            </button>
          );
        })}
      </div>
    </nav>
  );
}

/** Selector de las vistas de un grupo (solo celular, si tiene más de una). */
export function SubPestanas({ pestana, onCambiar }: { pestana: Pestana; onCambiar: (p: Pestana) => void }) {
  const grupo = grupoDe(pestana);
  if (grupo.pestanas.length < 2) return null;
  return (
    <div className="sm:hidden [&>div]:flex [&>div]:w-full [&_button]:flex-1">
      <Segmentado opciones={grupo.pestanas} valor={pestana} onCambiar={onCambiar} />
    </div>
  );
}

/** "Jalar para actualizar" en el celular: con la página hasta arriba, jalar
 * hacia abajo y soltar llama a `onActualizar`. Devuelve el indicador. */
export function JalarParaActualizar({ actualizando, onActualizar }: { actualizando: boolean; onActualizar: () => void }) {
  const [distancia, setDistancia] = useState(0);
  const inicio = useRef<number | null>(null);
  const distanciaRef = useRef(0);
  const alActualizar = useRef(onActualizar);
  useEffect(() => {
    alActualizar.current = onActualizar;
  });

  useEffect(() => {
    if (!window.matchMedia?.("(pointer: coarse) and (max-width: 639px)").matches) return;
    const alTocar = (e: TouchEvent) => {
      inicio.current = window.scrollY <= 0 && e.touches.length === 1 ? e.touches[0].clientY : null;
    };
    const alMover = (e: TouchEvent) => {
      if (inicio.current === null) return;
      if (window.scrollY > 0) {
        inicio.current = null;
        distanciaRef.current = 0;
        setDistancia(0);
        return;
      }
      distanciaRef.current = desplazamientoJalar(e.touches[0].clientY - inicio.current);
      setDistancia(distanciaRef.current);
    };
    const alSoltar = () => {
      if (inicio.current !== null && distanciaRef.current >= UMBRAL_JALAR) alActualizar.current();
      inicio.current = null;
      distanciaRef.current = 0;
      setDistancia(0);
    };
    window.addEventListener("touchstart", alTocar, { passive: true });
    window.addEventListener("touchmove", alMover, { passive: true });
    window.addEventListener("touchend", alSoltar);
    window.addEventListener("touchcancel", alSoltar);
    return () => {
      window.removeEventListener("touchstart", alTocar);
      window.removeEventListener("touchmove", alMover);
      window.removeEventListener("touchend", alSoltar);
      window.removeEventListener("touchcancel", alSoltar);
    };
  }, []);

  const visible = actualizando || distancia > 8;
  if (!visible) return null;
  const listo = distancia >= UMBRAL_JALAR;
  return (
    <div
      className="pointer-events-none fixed inset-x-0 z-40 flex justify-center sm:hidden"
      style={{ top: `calc(3.5rem + ${actualizando ? 8 : Math.max(0, distancia - 30)}px)` }}
      role="status"
    >
      <span
        className="flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium shadow"
        style={{ background: "var(--surface-1)", border: "1px solid var(--border)", color: "var(--text-secondary)" }}
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2.25}
          strokeLinecap="round"
          className={actualizando ? "animate-spin" : "transition-transform"}
          style={actualizando ? undefined : { transform: `rotate(${listo ? 180 : 0}deg)` }}
          aria-hidden="true"
        >
          {actualizando ? <path d="M21 12a9 9 0 1 1-6.2-8.56" /> : <path d="M12 5v14M6 13l6 6 6-6" />}
        </svg>
        {actualizando ? "Actualizando…" : listo ? "Suelta para actualizar" : "Jala para actualizar"}
      </span>
    </div>
  );
}
