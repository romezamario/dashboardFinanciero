import { useEffect, useRef, useState, type ReactNode } from "react";
import { estadoSubida, fechaHumana, fechaVecina, movimientoReducido, useDeslizar, type NivelSubida } from "./experiencia";
import { nivelBateria, haceCuanto, type LecturaBateria } from "./salud";
import { AMARILLO_AVISO } from "./formatoSalud";
import { textoDuracion, type DuracionBateria } from "./bateria";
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
  derecha,
  tituloCompacto = "Salud",
  children,
}: {
  onIrAInicio: () => void;
  subtitulo?: ReactNode;
  /** Lo que dice la barra fija al bajar (ronda 3: la vista y el día, "Noche · Anoche"). */
  tituloCompacto?: string;
  /** Esquina derecha de la barra fija del celular (la pila del anillo). */
  derecha?: ReactNode;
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
    <div
      style={{
        background: "var(--page-plane)",
        minHeight: "100vh",
        // Ronda 4: el gris de notas de Salud con contraste 4.5:1 en claro y oscuro
        // (el compartido daba 3.5:1 en claro). Solo dentro de Salud.
        ["--text-muted" as string]: "color-mix(in srgb, var(--text-secondary) 82%, var(--surface-1))",
      }}
    >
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
              className="max-w-[48vw] truncate text-base font-semibold transition-opacity duration-200"
              style={{ color: "var(--text-primary)", opacity: conSombra ? 1 : 0 }}
              aria-hidden={!conSombra}
            >
              {tituloCompacto}
            </span>
            {/* El tema pasó a la lista "Más" (2026-12-08); aquí queda la pila. */}
            <div className="justify-self-end pr-2">{derecha}</div>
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
            {derecha}
            {subtitulo}
            <BotonTema soloIconoEnMovil />
            <button onClick={() => supabase.auth.signOut()} className="whitespace-nowrap rounded-full px-3 py-1 text-xs" style={{ color: "var(--text-secondary)" }}>
              Cerrar sesión
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-4 px-4 pb-[calc(7rem+env(safe-area-inset-bottom))] pt-1 sm:space-y-6 sm:p-6">
        <div className="flex items-end justify-between gap-3 sm:hidden">
          <h1 className="text-3xl font-bold tracking-tight" style={{ color: "var(--text-primary)" }}>
            Salud
          </h1>
          {subtitulo && <div className="pb-1">{subtitulo}</div>}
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

/** Selector de las vistas de un grupo, si tiene más de una. "Más" no lo usa:
 * es una lista, y sus vistas muestran "‹ Más" para volver. */
export function SubPestanas({ pestana, onCambiar }: { pestana: Pestana; onCambiar: (p: Pestana) => void }) {
  const grupo = grupoDe(pestana);
  if (grupo.id === "mas") {
    if (pestana === "mas") return null;
    return (
      <button onClick={() => onCambiar("mas")} className="-ml-1 flex h-9 items-center gap-0.5 rounded-lg px-1 text-sm" style={{ color: "var(--marca)" }}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M15 18l-6-6 6-6" />
        </svg>
        Más
      </button>
    );
  }
  if (grupo.pestanas.length < 2) return null;
  return (
    <div className="[&>div]:flex [&>div]:w-full [&_button]:min-h-11 sm:[&_button]:min-h-0 [&_button]:flex-1 sm:[&>div]:inline-flex sm:[&>div]:w-auto sm:[&_button]:flex-none">
      <Segmentado opciones={grupo.pestanas} valor={pestana} onCambiar={onCambiar} />
    </div>
  );
}

/** En pantallas grandes, los mismos 5 grupos que la barra inferior del celular
 * (antes eran 10 pestañas en fila). */
export function GruposEscritorio({ pestana, onGrupo }: { pestana: Pestana; onGrupo: (g: Grupo) => void }) {
  const activo = grupoDe(pestana).id;
  return (
    <nav className="hidden gap-1 sm:flex" aria-label="Secciones de Salud">
      {GRUPOS.map((g) => {
        const esActivo = g.id === activo;
        return (
          <button
            key={g.id}
            onClick={() => onGrupo(g.id)}
            aria-current={esActivo ? "page" : undefined}
            className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium"
            style={{
              background: esActivo ? "color-mix(in srgb, var(--marca) 12%, var(--surface-1))" : "transparent",
              color: esActivo ? "var(--marca)" : "var(--text-secondary)",
              border: `1px solid ${esActivo ? "var(--marca)" : "transparent"}`,
            }}
          >
            <span className="scale-75">
              <Icono grupo={g.id} />
            </span>
            {g.etiqueta}
          </button>
        );
      })}
    </nav>
  );
}

const DESCRIPCION_MAS: Partial<Record<Pestana, string>> = {
  relaciones: "Cómo se afectan tu estrés, tu sueño y tu HRV",
  viajes: "Antes, durante y después de cada viaje",
  colector: "Lecturas de la laptop, huecos y batería",
};

/** "Más" como lista de iOS: sus vistas y el tema. */
export function MenuMas({ onCambiar, children }: { onCambiar: (p: Pestana) => void; children?: ReactNode }) {
  const grupo = GRUPOS.find((g) => g.id === "mas")!;
  return (
    <div className="space-y-4">
      <ul className="tarjeta divide-y overflow-hidden rounded-2xl sm:rounded-lg" style={{ borderColor: "var(--border)" }}>
        {grupo.pestanas
          .filter((p) => p.id !== "mas")
          .map((p) => (
            <li key={p.id} style={{ borderColor: "var(--border)" }}>
              <button onClick={() => onCambiar(p.id)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left">
                <span>
                  <span className="block text-sm font-medium" style={{ color: "var(--text-primary)" }}>
                    {p.etiqueta}
                  </span>
                  <span className="block text-xs" style={{ color: "var(--text-muted)" }}>
                    {DESCRIPCION_MAS[p.id]}
                  </span>
                </span>
                <span className="text-lg" style={{ color: "var(--text-muted)" }} aria-hidden="true">
                  ›
                </span>
              </button>
            </li>
          ))}
      </ul>
      {/* Tus metas (ronda 5). */}
      {children}
      <div className="tarjeta flex items-center justify-between gap-3 rounded-2xl px-4 py-3 sm:rounded-lg">
        <span className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>
          Apariencia
        </span>
        <BotonTema />
      </div>
      <button onClick={() => supabase.auth.signOut()} className="w-full rounded-2xl px-4 py-3 text-sm sm:hidden tarjeta" style={{ color: "var(--status-critical)" }}>
        Cerrar sesión
      </button>
    </div>
  );
}

const COLOR_PILA = { ok: "var(--status-good)", baja: AMARILLO_AVISO, critica: "var(--status-critical)" } as const;

/** Píldora con la batería del anillo; baja o crítica lo dice con texto. */
export function PildoraBateria({ ultima, duracion, onTocar }: { ultima: LecturaBateria | null | undefined; duracion?: DuracionBateria | null; onTocar?: () => void }) {
  if (!ultima) return null;
  const nivel = nivelBateria(ultima.pct);
  // Tiempo desde la última carga (2026-12-15): "· 2 d" junto al %.
  // Hasta la lectura más reciente (la laptop lee cada hora).
  const horasCarga = duracion?.ultima && !duracion.cargandoAhora ? duracion.horasDesdeCarga : null;
  const corto = horasCarga === null ? null : horasCarga >= 24 ? `${Math.floor(horasCarga / 24)} d` : `${Math.round(horasCarga)} h`;
  return (
    <button
      onClick={onTocar}
      className="flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-xs font-medium tabular-nums"
      style={{
        border: `1px solid ${nivel === "ok" ? "var(--border)" : COLOR_PILA[nivel]}`,
        background: nivel === "ok" ? "var(--surface-1)" : `color-mix(in srgb, ${COLOR_PILA[nivel]} 18%, var(--surface-1))`,
        color: "var(--text-primary)",
      }}
      title={`Batería del anillo: ${ultima.pct}%${ultima.cargando ? ", cargando" : ""}, leída ${haceCuanto(ultima.en)}${horasCarga !== null ? `; última carga hace ${textoDuracion(horasCarga)}` : ""}`}
      aria-label={`Batería del anillo ${ultima.pct}%${nivel !== "ok" ? ", baja" : ""}${horasCarga !== null ? `, cargado hace ${textoDuracion(horasCarga)}` : ""}`}
    >
      <svg width="20" height="11" viewBox="0 0 20 11" aria-hidden="true">
        <rect x="0.75" y="0.75" width="16" height="9.5" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.5" opacity="0.7" />
        <rect x="17.5" y="3.5" width="1.75" height="4" rx="0.8" fill="currentColor" opacity="0.7" />
        <rect x="2.5" y="2.5" width={Math.max(1, (12.5 * Math.max(0, Math.min(100, ultima.pct))) / 100)} height="6" rx="1.2" fill={COLOR_PILA[nivel]} />
      </svg>
      {ultima.pct}%{ultima.cargando ? " ⚡" : ""}
      {corto && <span style={{ color: "var(--text-secondary)" }}>· {corto}</span>}
      {nivel !== "ok" && <span>{nivel === "critica" ? "· cárgalo ya" : "· baja"}</span>}
    </button>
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

const COLOR_SUBIDA: Record<NivelSubida, string> = {
  "al-dia": "var(--status-good)",
  atrasada: AMARILLO_AVISO,
  vieja: "var(--status-critical)",
};
const TITULO_SUBIDA: Record<NivelSubida, string> = {
  "al-dia": "La laptop está subiendo los datos del anillo.",
  atrasada: "La laptop lleva más de 2 h sin subir datos del anillo.",
  vieja: "La laptop lleva más de 6 h sin subir datos del anillo.",
};

/** Punto de color + "Actualizado hace X" de la última subida buena de la laptop. */
export function EstadoSubida({ fecha, onTocar }: { fecha: string; onTocar?: () => void }) {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setAhora(Date.now()), 60000);
    return () => window.clearInterval(id);
  }, []);
  if (Number.isNaN(new Date(fecha).getTime())) return null;
  const { nivel, texto } = estadoSubida(fecha, ahora);
  const exacta = new Date(fecha).toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" });
  return (
    <button
      onClick={onTocar}
      className="flex items-center gap-1.5 whitespace-nowrap rounded-full py-1 text-xs"
      style={{ color: nivel === "al-dia" ? "var(--text-muted)" : "var(--text-primary)" }}
      title={`${TITULO_SUBIDA[nivel]} Última subida: ${exacta}. Toca para ver el colector.`}
    >
      <span className="inline-block h-2 w-2 rounded-full" style={{ background: COLOR_SUBIDA[nivel] }} aria-hidden="true" />
      {nivel === "vieja" && <span className="sr-only">Atención: </span>}
      {texto}
      {onTocar && <span aria-hidden="true">›</span>}
    </button>
  );
}

/** "‹ sáb 28 nov ›": cambia de día con las flechas o deslizando el contenido
 * (`children`) a los lados. `fechas` ordenadas; `titulo` antecede la fecha. */
export function SelectorDia({
  fechas,
  valor,
  onCambiar,
  titulo,
  hoy,
  noche = false,
  children,
}: {
  fechas: readonly string[];
  valor: string;
  onCambiar: (f: string) => void;
  titulo?: string;
  hoy?: string;
  /** La fecha es la de una noche ("Anoche" en vez de "Hoy"). */
  noche?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const ir = (paso: -1 | 1) => {
    const f = fechaVecina(fechas, valor, paso);
    if (f) onCambiar(f);
  };
  useDeslizar(ref, ir);
  const anterior = fechaVecina(fechas, valor, -1);
  const siguiente = fechaVecina(fechas, valor, 1);
  const boton = "flex h-9 w-9 items-center justify-center rounded-full text-lg disabled:opacity-25";
  return (
    <div ref={ref}>
      <div className="flex items-center justify-between">
        <button className={boton} style={{ color: "var(--marca)" }} disabled={!anterior} onClick={() => ir(-1)} aria-label="Día anterior">
          ‹
        </button>
        <span className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>
          {titulo && <span style={{ color: "var(--text-secondary)" }}>{titulo} </span>}
          {fechaHumana(valor, hoy ?? "", noche)}
        </span>
        <button className={boton} style={{ color: "var(--marca)" }} disabled={!siguiente} onClick={() => ir(1)} aria-label="Día siguiente">
          ›
        </button>
      </div>
      {children}
    </div>
  );
}

/** Siluetas grises mientras llegan los datos (en vez de "Cargando…"). */
export function Siluetas() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Cargando tus datos de salud">
      {[
        [40, 120],
        [55, 200],
        [35, 160],
      ].map(([titulo, alto], i) => (
        <div key={i} className="tarjeta animate-pulse rounded-2xl p-4 sm:rounded-lg">
          <div className="h-3 rounded-full" style={{ width: `${titulo}%`, background: "var(--gridline)" }} />
          <div className="mt-4 rounded-lg" style={{ height: alto, background: "var(--gridline)", opacity: 0.6 }} />
        </div>
      ))}
    </div>
  );
}

/** Contenido de una vista: al cambiar `clave` (otra sub-pestaña) entra con un
 * deslizamiento corto de 0.2 s (ronda 4). Nada si el sistema pide reducir
 * movimiento, ni en la primera carga. */
export function Entrada({ clave, children }: { clave: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const anterior = useRef(clave);
  useEffect(() => {
    if (anterior.current === clave) return;
    anterior.current = clave;
    if (movimientoReducido()) return;
    ref.current?.animate?.([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 200, easing: "ease-out" });
  }, [clave]);
  return (
    <div ref={ref} className="space-y-4 sm:space-y-6">
      {children}
    </div>
  );
}
