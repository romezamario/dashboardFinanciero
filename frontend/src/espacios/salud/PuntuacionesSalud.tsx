// Tus puntuaciones de 0 a 100 (sueño, recuperación, actividad), 2026-11-19.
// Cálculo en puntuaciones.ts y en indicadores.ts (recuperación).
import { useEffect, useMemo, useRef, useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { DISPARO_TOOLTIP, fechaHumana, fechaLarga, movimientoReducido } from "./experiencia";
import { Caja, Vacio } from "./GraficasSalud";
import { AMARILLO_AVISO, EJE, fechaCorta } from "./formatoSalud";
import { FORMULA_RECUPERACION, nocheSinSenales, recuperacion } from "./indicadores";
import {
  FORMULA_ACTIVIDAD,
  FORMULA_SUENO,
  ejeHistorial,
  historialPuntuaciones,
  promedioPorSemana,
  nivelDe,
  puntuacionActividad,
  puntuacionSueno,
  type Componente,
} from "./puntuaciones";
import { minutosDormido, num, restarDias, type DiaSalud } from "./salud";
import { Segmentado } from "../../components/Segmentado";
import type { RegistroSensacion } from "./sensaciones";

const colorPuntos = (p: number) => (p >= 70 ? "var(--status-good)" : p >= 50 ? AMARILLO_AVISO : "var(--status-critical)");
const tintaPuntos = (p: number) => (p >= 70 || p < 50 ? "#fff" : "#0b0b0b");

const TEXTO_NIVEL = { bien: "Bien", regular: "Regular", bajo: "Bajo" } as const;
const TEXTO_RECUPERACION = { listo: "Listo", moderado: "Moderado", descansa: "Descansa" } as const;
const FRASE_RECUPERACION = { listo: "recuperación buena", moderado: "recuperación moderada", descansa: "toca descansar" } as const;

function Tarjeta({
  titulo,
  puntaje,
  nivel,
  pie,
  componentes,
}: {
  titulo: string;
  puntaje: number;
  nivel: string;
  pie: string;
  componentes: readonly Componente[];
}) {
  return (
    <div className="rounded-lg p-3" style={{ border: "1px solid var(--border)" }}>
      <div className="flex items-center gap-3">
        <span
          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-xl font-semibold tabular-nums"
          style={{ background: colorPuntos(puntaje), color: tintaPuntos(puntaje) }}
          aria-label={`${titulo} ${puntaje} de 100`}
        >
          {puntaje}
        </span>
        <div>
          <p className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
            {titulo} · {nivel}
          </p>
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            {pie}
          </p>
        </div>
      </div>
      <ul className="mt-3 space-y-1.5">
        {componentes.map((c) => (
          <li key={c.clave} className="text-xs">
            <div className="flex items-center gap-2">
              <span className="w-28 shrink-0" style={{ color: "var(--text-secondary)" }}>
                {c.nombre}
              </span>
              <span className="relative h-2 flex-1 overflow-hidden rounded-full" style={{ background: "var(--page-plane)" }}>
                <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${c.puntos}%`, background: colorPuntos(c.puntos) }} />
              </span>
              <span className="w-7 text-right tabular-nums" style={{ color: "var(--text-primary)" }}>
                {c.puntos}
              </span>
            </div>
            <div style={{ color: "var(--text-muted)", paddingLeft: "7.5rem" }}>
              {c.texto}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Formula({ titulo, filas }: { titulo: string; filas: readonly { nombre: string; peso: number; regla: string }[] }) {
  return (
    <div>
      <p className="text-xs font-medium" style={{ color: "var(--text-primary)" }}>
        {titulo}
      </p>
      <table className="mt-1 w-full text-xs">
        <tbody>
          {filas.map((f) => (
            <tr key={f.nombre} style={{ borderTop: "1px solid var(--border)" }}>
              <td className="py-1 pr-2 align-top whitespace-nowrap" style={{ color: "var(--text-secondary)" }}>
                {f.nombre}
              </td>
              <td className="py-1 pr-2 align-top whitespace-nowrap tabular-nums" style={{ color: "var(--text-primary)" }}>
                {f.peso} %
              </td>
              <td className="py-1 align-top" style={{ color: "var(--text-muted)" }}>
                {f.regla}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Anillo de progreso con el puntaje (0–100) al centro. */
function Anillo({ titulo, puntaje, activo, onTocar }: { titulo: string; puntaje: number | null; activo: boolean; onTocar: () => void }) {
  const r = 30;
  const c = 2 * Math.PI * r;
  const p = puntaje ?? 0;
  // Ronda 4: el anillo se llena en 0.4 s al abrir y al cambiar de día.
  const arco = useRef<SVGCircleElement>(null);
  useEffect(() => {
    if (puntaje === null || movimientoReducido()) return;
    arco.current?.animate?.([{ strokeDasharray: `0 ${c}` }, { strokeDasharray: `${(c * puntaje) / 100} ${c}` }], { duration: 400, easing: "ease-out" });
  }, [puntaje, c]);
  return (
    <button
      onClick={onTocar}
      aria-pressed={activo}
      aria-label={puntaje === null ? `${titulo}: sin datos` : `${titulo} ${puntaje} de 100`}
      className="flex flex-col items-center gap-1 rounded-xl px-1 py-2 transition-transform active:scale-95"
      style={{ background: activo ? "var(--page-plane)" : "transparent", WebkitTapHighlightColor: "transparent" }}
    >
      <svg width="76" height="76" viewBox="0 0 76 76" aria-hidden="true">
        <circle cx="38" cy="38" r={r} fill="none" stroke="var(--gridline)" strokeWidth="7" />
        {puntaje !== null && (
          <circle
            ref={arco}
            cx="38"
            cy="38"
            r={r}
            fill="none"
            stroke={colorPuntos(p)}
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={`${(c * p) / 100} ${c}`}
            transform="rotate(-90 38 38)"
          />
        )}
        <text x="38" y="38" textAnchor="middle" dominantBaseline="central" fontSize="20" fontWeight="600" fill="var(--text-primary)">
          {puntaje ?? "—"}
        </text>
      </svg>
      <span className="text-xs font-medium" style={{ color: activo ? "var(--marca)" : "var(--text-secondary)" }}>
        {titulo}
      </span>
    </button>
  );
}

type Clave = "sueno" | "recuperacion" | "actividad";

/** Las tres puntuaciones de un día como anillos; al tocar uno se abre su detalle. */
export function PuntuacionesHoy({ dias, hoy, fecha }: { dias: readonly DiaSalud[]; hoy: string; fecha?: string }) {
  const sueno = useMemo(() => puntuacionSueno(dias, fecha), [dias, fecha]);
  const recup = useMemo(() => recuperacion(dias, fecha), [dias, fecha]);
  const actividad = useMemo(() => puntuacionActividad(dias, fecha), [dias, fecha]);
  const [abierto, setAbierto] = useState<Clave | null>(null);
  const ultima = fecha ? dias.find((d) => d.fecha === fecha && d.noche) : dias.filter((d) => d.noche).at(-1);
  const dia = fecha ? dias.find((d) => d.fecha === fecha) : dias.at(-1);
  const dormido = minutosDormido(dia?.noche);
  const pasos = num(dia?.actividad?.steps);
  const frase = [
    dormido !== null ? `Dormiste ${(dormido / 60).toFixed(1)} h` : null,
    recup ? FRASE_RECUPERACION[recup.nivel] : null,
    pasos !== null ? `${Math.round(pasos).toLocaleString("es-MX")} pasos` : null,
  ].filter(Boolean);
  const alternar = (c: Clave) => setAbierto((a) => (a === c ? null : c));

  return (
    <div>
      <div className="grid grid-cols-3 gap-1">
        <Anillo titulo="Sueño" puntaje={sueno?.puntaje ?? null} activo={abierto === "sueno"} onTocar={() => alternar("sueno")} />
        <Anillo titulo="Recuperación" puntaje={recup?.puntaje ?? null} activo={abierto === "recuperacion"} onTocar={() => alternar("recuperacion")} />
        <Anillo titulo="Actividad" puntaje={actividad?.puntaje ?? null} activo={abierto === "actividad"} onTocar={() => alternar("actividad")} />
      </div>
      {frase.length > 0 && (
        <p className="mt-2 text-center text-sm" style={{ color: "var(--text-primary)" }}>
          {frase.join(" · ").replace(/^./, (l) => l.toUpperCase())}
        </p>
      )}
      {!abierto && (
        <p className="mt-1 text-center text-xs" style={{ color: "var(--text-muted)" }}>
          Toca un anillo para ver de qué se compone.
        </p>
      )}
      <div className="mt-3">
        {abierto === "sueno" &&
          (sueno ? (
            <Tarjeta titulo="Sueño" puntaje={sueno.puntaje} nivel={TEXTO_NIVEL[sueno.nivel]} pie={sueno.fecha === hoy ? "Anoche" : `Noche que terminó el ${fechaLarga(sueno.fecha)}`} componentes={sueno.componentes} />
          ) : (
            <Vacio>Sin noche con duración medida ese día.</Vacio>
          ))}
        {abierto === "recuperacion" &&
          (recup ? (
            <Tarjeta
              titulo="Recuperación"
              puntaje={recup.puntaje}
              nivel={TEXTO_RECUPERACION[recup.nivel]}
              pie={`${fechaHumana(recup.fecha, hoy)} · ${recup.nochesBase} noches de base${recup.nochesBase < 7 ? " (aún aproximado)" : ""}`}
              componentes={recup.factores}
            />
          ) : (
            <Vacio>
              {nocheSinSenales(ultima)
                ? `La noche del ${fechaLarga(ultima!.fecha)} no trae HRV, FC en reposo ni temperatura: no hay con qué comparar.`
                : "Aparece cuando hay al menos 3 noches anteriores con HRV, FC en reposo o temperatura."}
            </Vacio>
          ))}
        {abierto === "actividad" &&
          (actividad ? (
            <Tarjeta
              titulo="Actividad"
              puntaje={actividad.puntaje}
              nivel={TEXTO_NIVEL[actividad.nivel]}
              pie={actividad.fecha === hoy ? "Hoy, hasta ahora (sube conforme te mueves)" : fechaHumana(actividad.fecha, hoy)}
              componentes={actividad.componentes}
            />
          ) : (
            <Vacio>Sin pasos ni ejercicio registrados ese día.</Vacio>
          ))}
      </div>
      <details className="mt-3">
        <summary className="cursor-pointer text-xs font-medium" style={{ color: "var(--marca)" }}>
          ¿Cómo se calculan?
        </summary>
        <div className="mt-2 space-y-3">
          <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
            Cálculo propio con los datos del anillo y tus líneas base; no son las puntuaciones de Oura. Cada componente vale de 0 a 100 y
            la puntuación es su promedio ponderado (el % es el peso). Si a una noche o a un día le falta un dato, ese componente no
            cuenta y los demás se reparten su peso. 70 o más = bien (verde), 50–69 = regular (amarillo), menos de 50 = bajo (rojo).
          </p>
          <Formula titulo="Sueño" filas={FORMULA_SUENO} />
          <Formula titulo="Recuperación (necesita al menos HRV, FC en reposo o temperatura con 3 noches de base)" filas={FORMULA_RECUPERACION} />
          <Formula titulo="Actividad (el día en curso va subiendo)" filas={FORMULA_ACTIVIDAD} />
        </div>
      </details>
    </div>
  );
}

const SERIES = [
  { clave: "sueno", texto: "Sueño", color: "var(--series-1)" },
  { clave: "recuperacion", texto: "Recuperación", color: "var(--series-2)" },
  { clave: "actividad", texto: "Actividad", color: "var(--series-3)" },
] as const;

/** Las tres puntuaciones de los últimos 30 días. Tocar una serie la resalta. */
const PERIODOS_HISTORIAL = [
  { id: "30", etiqueta: "30 d" },
  { id: "90", etiqueta: "90 d" },
  { id: "365", etiqueta: "1 año" },
];

/** Tus tres puntuaciones en el tiempo. Ronda 4: 30 d · 90 d · 1 año (desde
 * 90 días, por semana), tocar un punto ofrece abrir ese día en Hoy y los días
 * que anotaste "Cansado" llevan un punto hueco en la recuperación. */
export function HistorialPuntuaciones({
  dias,
  registros = [],
  onAbrirDia,
}: {
  dias: readonly DiaSalud[];
  registros?: readonly RegistroSensacion[];
  onAbrirDia?: (fecha: string) => void;
}) {
  const [resaltada, setResaltada] = useState<(typeof SERIES)[number]["clave"] | null>(null);
  const [periodo, setPeriodo] = useState("30");
  const [elegido, setElegido] = useState<{ fecha: string; hasta: string } | null>(null);
  const porSemana = periodo !== "30";
  const datos = useMemo(() => {
    const ultimo = dias.at(-1)?.fecha;
    if (!ultimo) return [];
    const desde = restarDias(ultimo, Number(periodo) - 1);
    const fechas = dias.filter((d) => d.fecha >= desde).map((d) => d.fecha);
    const diarios = historialPuntuaciones(dias, fechas, (f) => recuperacion(dias, f)?.puntaje ?? null);
    return porSemana ? promedioPorSemana(diarios) : diarios.map((p) => ({ ...p, hasta: p.fecha }));
  }, [dias, periodo, porSemana]);
  const cansado = useMemo(() => new Set(registros.filter((r) => r.sensacion === "cansado").map((r) => r.fecha)), [registros]);
  const eje = useMemo(() => ejeHistorial(datos.flatMap((p) => [p.sueno, p.recuperacion, p.actividad])), [datos]);
  const selector = (
    <div className="mb-2 [&>div]:flex [&>div]:w-full [&_button]:min-h-9 [&_button]:flex-1 sm:[&>div]:inline-flex sm:[&>div]:w-auto sm:[&_button]:flex-none">
      <Segmentado
        opciones={PERIODOS_HISTORIAL}
        valor={periodo}
        onCambiar={(v) => {
          setPeriodo(v);
          setElegido(null);
        }}
      />
    </div>
  );
  if (datos.filter((p) => p.sueno !== null || p.recuperacion !== null || p.actividad !== null).length < 2)
    return (
      <>
        {selector}
        <Vacio>La tendencia aparece con 2 días o más con puntuación.</Vacio>
      </>
    );
  const ultimoDe = (c: (typeof SERIES)[number]["clave"]) => [...datos].reverse().find((p) => p[c] !== null)?.[c] ?? null;
  return (
    <div>
      {selector}
      <div className="flex flex-wrap gap-2" role="group" aria-label="Resaltar una puntuación">
        {SERIES.map((s) => {
          const activa = resaltada === s.clave;
          const v = ultimoDe(s.clave);
          return (
            <button
              key={s.clave}
              aria-pressed={activa}
              onClick={() => setResaltada((r) => (r === s.clave ? null : s.clave))}
              className="flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs"
              style={{
                border: `1px solid ${activa ? s.color : "var(--border)"}`,
                color: "var(--text-secondary)",
                opacity: resaltada && !activa ? 0.5 : 1,
              }}
            >
              <span className="inline-block h-2 w-2 rounded-full" style={{ background: s.color }} aria-hidden="true" />
              {s.texto}
              {v !== null && (
                <span className="font-semibold tabular-nums" style={{ color: "var(--text-primary)" }}>
                  {v}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="mt-2 h-52">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={datos}
            margin={{ top: 4, right: 8, bottom: 0, left: -16 }}
            onClick={(e) => {
              const p = datos.find((d) => d.fecha === e?.activeLabel);
              if (p && onAbrirDia) setElegido((x) => (x?.fecha === p.fecha ? null : { fecha: p.fecha, hasta: p.hasta }));
            }}
          >
            <CartesianGrid vertical={false} stroke="var(--gridline)" />
            <XAxis dataKey="fecha" tickFormatter={fechaCorta} tick={EJE} axisLine={false} tickLine={false} />
            <YAxis domain={[eje.min, 100]} ticks={eje.ticks} tick={EJE} axisLine={false} tickLine={false} allowDataOverflow />
            <ReferenceLine y={70} stroke="var(--text-muted)" strokeDasharray="3 3" />
            <Tooltip trigger={DISPARO_TOOLTIP}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const p = payload[0].payload as (typeof datos)[number];
                return (
                  <Caja
                    titulo={porSemana ? `Semana del ${fechaCorta(p.fecha)}` : fechaCorta(p.fecha)}
                    lineas={SERIES.map((s) => {
                      const v = p[s.clave];
                      return `${s.texto}: ${v === null ? "sin dato" : `${v} (${TEXTO_NIVEL[nivelDe(v)].toLowerCase()})`}`;
                    })}
                  />
                );
              }}
            />
            {SERIES.map((s) => (
              <Line
                key={s.clave}
                dataKey={s.clave}
                name={s.texto}
                stroke={s.color}
                strokeWidth={resaltada === s.clave ? 3 : 2}
                strokeOpacity={resaltada && resaltada !== s.clave ? 0.2 : 1}
                dot={
                  resaltada && resaltada !== s.clave
                    ? false
                    : (props: { cx?: number; cy?: number; payload?: { fecha: string }; index?: number }) => {
                        const { cx, cy, payload, index } = props;
                        if (cx == null || cy == null) return <g key={index} />;
                        const hueco = s.clave === "recuperacion" && !porSemana && !!payload && cansado.has(payload.fecha);
                        return hueco ? (
                          <circle key={index} cx={cx} cy={cy} r={4.5} fill="var(--surface-1)" stroke={s.color} strokeWidth={2} />
                        ) : (
                          <circle key={index} cx={cx} cy={cy} r={porSemana ? 2.5 : 3} fill={s.color} stroke="var(--surface-1)" strokeWidth={2} />
                        );
                      }
                }
                connectNulls
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      {elegido && onAbrirDia && (
        <button
          onClick={() => onAbrirDia(elegido.hasta)}
          className="mt-1 flex min-h-9 items-center gap-1 rounded-full px-3 text-xs font-medium"
          style={{ border: "1px solid var(--marca)", color: "var(--marca)" }}
        >
          {porSemana ? `Ver la semana del ${fechaCorta(elegido.fecha)} en Hoy (${fechaCorta(elegido.hasta)})` : `Ver el ${fechaCorta(elegido.fecha)} en Hoy`} <span aria-hidden="true">›</span>
        </button>
      )}
      <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
        Línea punteada: 70, desde donde una puntuación está «bien». Toca un punto para abrir ese día en Hoy
        {cansado.size > 0 && !porSemana ? "; punto hueco = día que anotaste «Cansado»" : ""}
        {porSemana ? ". Desde 90 días, cada punto es el promedio de una semana" : ""}.
      </p>
    </div>
  );
}
