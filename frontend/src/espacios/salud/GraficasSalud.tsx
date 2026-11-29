// Gráficas del espacio Salud (Mario, 2026-11-09: "desarrolla todas las
// gráficas"). Datos y cálculos en lib/salud.ts; aquí solo el dibujo. Colores
// por rol (index.css): fases con la paleta validada de COLOR_FASE, una sola
// serie en --series-1/2, rejilla y ejes recesivos, tooltip en cada gráfica.
import { useMemo, useState, type ReactNode } from "react";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  COLOR_FASE,
  NOMBRE_FASE,
  ORDEN_FASES,
  celdasHR,
  desviacionTemperatura,
  ejeRedondo,
  extremoNoche,
  extremoPuntual,
  fasesPorNoche,
  horarioSueno,
  haceCuanto,
  minutosDormido,
  mismoExtremo,
  nivelBateria,
  promedio,
  relojDesde18,
  segmentosHipnograma,
  serieNoche,
  tarjetasHoy,
  tendencia,
  type DiaSalud,
  type Fase,
  type LecturaBateria,
  type Tarjeta,
} from "./salud";
import { desplazarMes, semanasDelMes, tituloMes } from "../../lib/gastosCorreo";
import { estadoNoche } from "./indicadores";
import { DISPARO_TOOLTIP, EFICIENCIA_BUENA, EFICIENCIA_REGULAR, nivelEficiencia, type NivelEficiencia } from "./experiencia";
import { AMARILLO_AVISO, EJE, fechaCorta, horaDe, horasMin } from "./formatoSalud";
import { hoyIso } from "../../lib/fechas";

/** Marcas de eje cada 2 h (en minutos) que cubren el máximo. */
const marcasHoras = (max: number) => Array.from({ length: Math.max(2, Math.ceil(max / 120) + 1) }, (_, i) => i * 120);
const ejeHoras = (m: number) => `${Math.round(m / 60)} h`;

// ------------------------------------------------------------- piezas

export function Panel({ titulo, nota, children, acciones }: { titulo: string; nota?: string; children: ReactNode; acciones?: ReactNode }) {
  // En el teléfono la nota se pliega tras un ⓘ; en sm+ se ve siempre.
  const [verNota, setVerNota] = useState(false);
  return (
    <section className="tarjeta rounded-2xl p-4 sm:rounded-lg">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-[color:var(--text-primary)] sm:text-xs sm:font-medium sm:text-[color:var(--text-secondary)]">
          {titulo}
          {nota && (
            <button
              onClick={() => setVerNota((v) => !v)}
              aria-expanded={verNota}
              aria-label={verNota ? "Ocultar explicación" : "Ver explicación"}
              className="ml-1.5 inline-flex h-5 w-5 translate-y-0.5 items-center justify-center rounded-full align-baseline text-[11px] font-semibold sm:hidden"
              style={{ border: "1px solid var(--border)", color: verNota ? "var(--marca)" : "var(--text-muted)" }}
            >
              i
            </button>
          )}
        </h3>
        {acciones}
      </div>
      {nota && (
        <p className={`mt-1 text-xs sm:block ${verNota ? "block" : "hidden"}`} style={{ color: "var(--text-muted)" }}>
          {nota}
        </p>
      )}
      <div className="mt-3">{children}</div>
    </section>
  );
}

export function Vacio({ children }: { children: ReactNode }) {
  return (
    <div
      className="flex min-h-24 items-center justify-center rounded-md px-4 py-6 text-center text-sm"
      style={{ border: "1px dashed var(--border)", color: "var(--text-muted)" }}
    >
      {children}
    </div>
  );
}

export function Leyenda({ items }: { items: { color: string; texto: string }[] }) {
  return (
    <div className="flex flex-wrap gap-3 text-xs" style={{ color: "var(--text-secondary)" }}>
      {items.map((i) => (
        <span key={i.texto} className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: i.color }} />
          {i.texto}
        </span>
      ))}
    </div>
  );
}

export function Caja({ titulo, lineas }: { titulo: string; lineas: (string | null)[] }) {
  return (
    <div
      className="rounded-lg px-3 py-2 text-xs"
      style={{ background: "var(--surface-1)", border: "1px solid var(--border)", color: "var(--text-primary)" }}
    >
      <div className="font-medium">{titulo}</div>
      {lineas.filter(Boolean).map((l) => (
        <div key={l} style={{ color: "var(--text-secondary)" }}>
          {l}
        </div>
      ))}
    </div>
  );
}

const leyendaFases = ORDEN_FASES.map((f) => ({ color: COLOR_FASE[f], texto: NOMBRE_FASE[f] }));

// ------------------------------------------------------ 1. tarjetas "Hoy"

function formatoValor(t: Tarjeta): string {
  if (t.valor === null) return "—";
  if (t.metrica.clave === "sueno" || t.metrica.clave === "deuda") return horasMin(Math.max(0, t.valor));
  if (t.metrica.clave === "temp") return `${t.valor.toFixed(1)} °C`;
  if (t.metrica.clave === "pasos") return Math.round(t.valor).toLocaleString("es-MX");
  return `${Math.round(t.valor)} ${t.metrica.unidad}`;
}

export function TarjetasHoy({ dias }: { dias: readonly DiaSalud[] }) {
  const tarjetas = useMemo(() => tarjetasHoy(dias), [dias]);
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
      {tarjetas.map((t) => {
        const bueno = t.cambio === null || t.metrica.mejorAlto === null ? null : (t.cambio > 0) === t.metrica.mejorAlto;
        const decimales = t.metrica.clave === "temp" ? 1 : 0;
        return (
          <li key={t.metrica.clave} className="tarjeta rounded-lg p-3">
            <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
              {t.metrica.nombre}
            </p>
            <p className="mt-1 text-lg font-semibold tabular-nums" style={{ color: "var(--text-primary)" }}>
              {formatoValor(t)}
            </p>
            <p className="mt-0.5 text-xs tabular-nums" style={{ color: "var(--text-muted)" }}>
              {t.valor === null ? (
                "Sin datos aún"
              ) : t.cambio === null ? (
                "Sin historial para comparar"
              ) : (
                <>
                  <span
                    style={{
                      color: bueno === null ? "var(--text-secondary)" : bueno ? "var(--status-good)" : "var(--status-critical)",
                    }}
                    aria-label={bueno === null ? undefined : bueno ? "mejor que tu normal" : "peor que tu normal"}
                  >
                    {t.cambio >= 0 ? "▲" : "▼"}{" "}
                    {t.metrica.clave === "pasos"
                      ? Math.round(Math.abs(t.cambio)).toLocaleString("es-MX")
                      : `${Math.abs(t.cambio).toFixed(decimales)}${t.metrica.unidad === "%" ? " pts" : t.metrica.unidad ? ` ${t.metrica.unidad}` : ""}`}
                  </span>{" "}
                  vs. tu normal
                </>
              )}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

// ------------------------------------------------- batería del anillo


/** Color del relleno de la pila según el nivel (el texto y el aviso dicen lo
 * mismo, nunca solo el color). */
const COLOR_NIVEL = { ok: "var(--status-good)", baja: AMARILLO_AVISO, critica: "var(--status-critical)" } as const;

/** Pila horizontal que se vacía con el nivel (Mario, 2026-11-13: "déjala como
 * una batería que se va vaciando, en lugar de una gráfica de línea"). */
function Pila({ pct, cargando }: { pct: number; cargando: boolean }) {
  const nivel = nivelBateria(pct);
  const lleno = Math.max(0, Math.min(100, pct));
  // Cuerpo 112×52 con 4 px de margen interior; el borne va a la derecha.
  const anchoUtil = 104;
  const relleno = Math.max(lleno > 0 ? 3 : 0, (anchoUtil * lleno) / 100);
  return (
    <svg width="128" height="56" viewBox="0 0 128 56" role="img" aria-label={`Batería al ${pct}%${cargando ? ", cargando" : ""}`}>
      <rect x="2" y="2" width="112" height="52" rx="9" fill="var(--page-plane)" stroke="var(--text-secondary)" strokeWidth="2.5" />
      <rect x="116" y="18" width="8" height="20" rx="3" fill="var(--text-secondary)" />
      <rect x="8" y="8" width={relleno} height="40" rx="5" fill={COLOR_NIVEL[nivel]} style={{ transition: "width 0.4s ease" }} />
      {cargando && (
        <path
          d="M64 10 L48 31 H59 L54 46 L72 24 H61 Z"
          fill="var(--text-primary)"
          stroke="var(--page-plane)"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

/** `ultima`: undefined = cargando, null = nunca se ha leído. */
export function TarjetaBateria({ ultima }: { ultima: LecturaBateria | null | undefined }) {
  if (ultima === undefined) return <Vacio>Cargando batería…</Vacio>;
  if (!ultima) return <Vacio>Aún no hay lecturas de batería. La laptop la lee cada hora.</Vacio>;
  const nivel = nivelBateria(ultima.pct);
  return (
    <div className="flex flex-wrap items-center gap-4">
      <Pila pct={ultima.pct} cargando={!!ultima.cargando} />
      <div>
        <p className="text-3xl font-semibold tabular-nums" style={{ color: "var(--text-primary)" }}>
          {ultima.pct}%
          {ultima.cargando && (
            <span className="ml-2 text-sm font-medium" style={{ color: "var(--text-secondary)" }}>
              ⚡ cargando
            </span>
          )}
        </p>
        <p className="text-xs" style={{ color: "var(--text-muted)" }}>
          Leída {haceCuanto(ultima.en)} por la laptop
        </p>
        {nivel !== "ok" && (
          <p
            className="mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-medium"
            role="status"
            style={
              nivel === "critica"
                ? { background: "var(--status-critical)", color: "#fff" }
                : { background: AMARILLO_AVISO, color: "#0b0b0b" }
            }
          >
            {nivel === "critica" ? "⚠ Batería crítica: cárgalo ya" : "⚠ Batería baja: cárgalo pronto"}
          </p>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------- 2. hipnograma

export function Hipnograma({ dia }: { dia: DiaSalud | undefined }) {
  const tramos = useMemo(() => segmentosHipnograma(dia?.noche), [dia]);
  const n = dia?.noche;
  const zona = dia?.utcOffset;
  if (!n || !tramos.length) return <Vacio>No hay fases de sueño para esta noche.</Vacio>;
  const ini = tramos[0].inicio;
  const total = tramos.at(-1)!.fin - ini;
  const porcentajes: [Fase, number | null | undefined][] = [
    [1, n.deep_pct],
    [2, n.light_pct],
    [3, n.rem_pct],
    [4, n.wake_pct],
  ];
  return (
    <div>
      <div className="flex text-[11px]" style={{ color: "var(--text-muted)" }}>
        <div className="w-20 shrink-0" />
        <div className="flex flex-1 justify-between">
          <span>{n.start ?? horaDe(ini, zona)}</span>
          <span>{n.end ?? horaDe(ini + total, zona)}</span>
        </div>
      </div>
      <div className="mt-1 space-y-1" role="img" aria-label={`Fases de sueño de ${n.start} a ${n.end}`}>
        {[4, 3, 2, 1].map((f) => (
          <div key={f} className="flex items-center">
            <span className="w-20 shrink-0 text-xs" style={{ color: "var(--text-secondary)" }}>
              {NOMBRE_FASE[f as Fase]}
            </span>
            <div className="relative h-5 flex-1 rounded-sm" style={{ background: "var(--page-plane)" }}>
              {tramos
                .filter((t) => t.fase === f)
                .map((t) => (
                  <div
                    key={t.inicio}
                    title={`${NOMBRE_FASE[t.fase]}: ${horaDe(t.inicio, zona)}–${horaDe(t.fin, zona)} (${Math.round((t.fin - t.inicio) / 60)} min)`}
                    className="absolute top-0 h-full rounded-sm"
                    style={{
                      left: `${((t.inicio - ini) / total) * 100}%`,
                      width: `max(2px, calc(${((t.fin - t.inicio) / total) * 100}% - 1px))`,
                      background: COLOR_FASE[t.fase],
                    }}
                  />
                ))}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs" style={{ color: "var(--text-secondary)" }}>
        {porcentajes.map(([f, pct]) => (
          <span key={f} className="flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: COLOR_FASE[f] }} />
            {NOMBRE_FASE[f]} {pct == null ? "—" : `${Math.round(pct)}%`}
          </span>
        ))}
        {n.efficiency != null && <span>· Eficiencia {Math.round(n.efficiency)}%</span>}
        {minutosDormido(n) != null && <span>· Dormido {horasMin(minutosDormido(n)!)}</span>}
        {n.metrics?.awakenings != null && (
          <span>
            · {n.metrics.awakenings} {n.metrics.awakenings === 1 ? "despertar" : "despertares"}
          </span>
        )}
        {n.metrics?.sol_min != null && <span>· Te dormiste en {Math.round(n.metrics.sol_min)} min</span>}
        {n.metrics?.waso_min != null && <span>· Despierto después de dormirte: {Math.round(n.metrics.waso_min)} min</span>}
      </div>
    </div>
  );
}

// ------------------------------------------------ 3. HR y HRV de la noche

export function SenalesNoche({ dia }: { dia: DiaSalud | undefined }) {
  const hr = useMemo(() => serieNoche(dia?.noche, "hr"), [dia]);
  const hrv = useMemo(() => serieNoche(dia?.noche, "hrv"), [dia]);
  if (!hr.length && !hrv.length) return <Vacio>No hay ritmo cardiaco ni HRV de esta noche.</Vacio>;
  return (
    <div>
      <div className="grid gap-4 md:grid-cols-2">
        <MiniLinea titulo="Ritmo cardiaco (lpm)" datos={hr} color="var(--series-2)" unidad="lpm" extremo="min" zona={dia?.utcOffset} />
        <MiniLinea titulo="HRV (ms)" datos={hrv} color="var(--series-1)" unidad="ms" extremo="max" zona={dia?.utcOffset} />
      </div>
      <p className="mt-2 text-xs" style={{ color: "var(--text-muted)" }}>
        <strong>Sostenido</strong> (punto lleno y línea punteada): cada lectura (cada ~5 min) se compara con sus vecinas,
        así un solo valor atípico del sensor no cuenta. <strong>Puntual</strong> (punto hueco): la lectura más extrema tal
        cual, aunque sea una sola. Si coinciden, se ve una sola marca.
      </p>
    </div>
  );
}

function MiniLinea({
  titulo,
  datos,
  color,
  unidad,
  extremo,
  zona,
}: {
  titulo: string;
  datos: { t: number; valor: number }[];
  color: string;
  unidad: string;
  extremo: "min" | "max";
  /** Minutos vs. UTC de ese día (DiaSalud.utcOffset). */
  zona?: number;
}) {
  const hora = (t: number) => horaDe(t, zona);
  const punto = useMemo(() => extremoNoche(datos, extremo), [datos, extremo]);
  const crudo = useMemo(() => extremoPuntual(datos, extremo), [datos, extremo]);
  const iguales = mismoExtremo(punto, crudo);
  const media = promedio(datos.map((d) => d.valor));
  const nombre = extremo === "min" ? "Mín" : "Máx";
  const etiqueta = punto
    ? `${nombre} ${Math.round(punto.valor)} ${unidad}${iguales ? "" : " sostenido"} · ${hora(punto.t)}`
    : null;
  const etiquetaCruda = crudo && !iguales ? `${Math.round(crudo.valor)} ${unidad} puntual · ${hora(crudo.t)}` : null;
  // Las etiquetas van en una leyenda DEBAJO de la gráfica, no dentro: en un
  // teléfono no hay espacio para texto sobre la curva sin encimarse (Mario,
  // 2026-11-11, captura en mobile). Dentro solo quedan las marcas.
  const eje = ejeRedondo(datos.map((d) => d.valor));
  return (
    <div>
      <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
        {titulo}
        {punto && (
          <>
            {" · "}
            <strong style={{ color: "var(--text-primary)" }}>
              {extremo === "min" ? "mín" : "máx"} {Math.round(punto.valor)}
              {!iguales && " sostenido"}
            </strong>
          </>
        )}
        {crudo && !iguales && <span style={{ color: "var(--text-secondary)" }}> · {Math.round(crudo.valor)} puntual</span>}
        {media !== null && <span style={{ color: "var(--text-muted)" }}> · promedio {Math.round(media)}</span>}
      </p>
      {datos.length ? (
        <div className="mt-1 h-40">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={datos} margin={{ top: 4, right: 8, bottom: 0, left: -16 }}>
              <CartesianGrid vertical={false} stroke="var(--gridline)" />
              <XAxis dataKey="t" type="number" domain={["dataMin", "dataMax"]} tickFormatter={hora} tick={EJE} axisLine={false} tickLine={false} />
              <YAxis domain={eje.dominio} ticks={eje.marcas} interval={0} tick={EJE} axisLine={false} tickLine={false} />
              <Tooltip trigger={DISPARO_TOOLTIP}
                content={({ active, payload }) =>
                  active && payload?.length ? (
                    <Caja titulo={hora((payload[0].payload as { t: number }).t)} lineas={[`${payload[0].value} ${unidad}`]} />
                  ) : null
                }
              />
              <Line dataKey="valor" stroke={color} strokeWidth={2} dot={false} isAnimationActive={false} />
              {punto && <ReferenceLine y={punto.valor} stroke="var(--baseline)" strokeDasharray="4 4" />}
              {/* A la misma hora que el sostenido, el punto hueco quedaría
                  encimado detrás del lleno: solo se ve el lleno y la leyenda
                  sigue dando los dos valores. */}
              {crudo && !iguales && crudo.t !== punto?.t && (
                <ReferenceDot x={crudo.t} y={crudo.valor} r={4} fill="var(--surface-1)" stroke={color} strokeWidth={2} />
              )}
              {punto && <ReferenceDot x={punto.t} y={punto.valor} r={5} fill={color} stroke="var(--surface-1)" strokeWidth={2} />}
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <Vacio>Sin datos.</Vacio>
      )}
      {punto && (
        <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs" style={{ color: "var(--text-secondary)" }}>
          <li className="flex items-center gap-1.5">
            <svg width="22" height="10" aria-hidden="true">
              <line x1="0" y1="5" x2="22" y2="5" stroke="var(--baseline)" strokeDasharray="4 3" />
              <circle cx="11" cy="5" r="4" fill={color} stroke="var(--surface-1)" strokeWidth="1.5" />
            </svg>
            <span style={{ color: "var(--text-primary)" }}>{etiqueta}</span>
          </li>
          {etiquetaCruda && (
            <li className="flex items-center gap-1.5">
              <svg width="12" height="10" aria-hidden="true">
                <circle cx="6" cy="5" r="3.5" fill="var(--surface-1)" stroke={color} strokeWidth="2" />
              </svg>
              {etiquetaCruda}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

// ----------------------------------------- 4. fases por noche + deuda

export function FasesPorNoche({ dias }: { dias: readonly DiaSalud[] }) {
  const datos = useMemo(() => fasesPorNoche(dias), [dias]);
  if (!datos.length) return <Vacio>Aún no hay noches registradas.</Vacio>;
  const conDeuda = datos.some((d) => d.deudaAcumulada !== null);
  return (
    <div>
      <Leyenda items={[...leyendaFases, { color: "var(--baseline)", texto: "Meta 8 h" }]} />
      <div className="mt-2 h-56">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={datos} margin={{ top: 4, right: 8, bottom: 0, left: -8 }}>
            <CartesianGrid vertical={false} stroke="var(--gridline)" />
            <XAxis dataKey="fecha" tickFormatter={fechaCorta} tick={EJE} axisLine={false} tickLine={false} />
            <YAxis ticks={marcasHoras(Math.max(480, ...datos.map((d) => d.profundo + d.ligero + d.rem + d.despierto)))} tickFormatter={ejeHoras} tick={EJE} axisLine={false} tickLine={false} />
            <ReferenceLine y={480} stroke="var(--baseline)" strokeDasharray="4 4" />
            <Tooltip trigger={DISPARO_TOOLTIP}
              cursor={{ fill: "var(--gridline)", opacity: 0.4 }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const d = payload[0].payload as (typeof datos)[number];
                return (
                  <Caja
                    titulo={fechaCorta(d.fecha)}
                    lineas={[
                      `Profundo: ${horasMin(d.profundo)}`,
                      `Ligero: ${horasMin(d.ligero)}`,
                      `REM: ${horasMin(d.rem)}`,
                      `Despierto: ${horasMin(d.despierto)}`,
                    ]}
                  />
                );
              }}
            />
            <Bar dataKey="profundo" stackId="f" fill={COLOR_FASE[1]} stroke="var(--surface-1)" strokeWidth={1} maxBarSize={28} />
            <Bar dataKey="ligero" stackId="f" fill={COLOR_FASE[2]} stroke="var(--surface-1)" strokeWidth={1} maxBarSize={28} />
            <Bar dataKey="rem" stackId="f" fill={COLOR_FASE[3]} stroke="var(--surface-1)" strokeWidth={1} maxBarSize={28} />
            <Bar dataKey="despierto" stackId="f" fill={COLOR_FASE[4]} stroke="var(--surface-1)" strokeWidth={1} radius={[4, 4, 0, 0]} maxBarSize={28} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-4 text-xs" style={{ color: "var(--text-secondary)" }}>
        Deuda de sueño acumulada
      </p>
      {conDeuda ? (
        <div className="mt-1 h-32">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={datos} margin={{ top: 4, right: 8, bottom: 0, left: -8 }}>
              <CartesianGrid vertical={false} stroke="var(--gridline)" />
              <XAxis dataKey="fecha" tickFormatter={fechaCorta} tick={EJE} axisLine={false} tickLine={false} />
              <YAxis ticks={marcasHoras(Math.max(120, ...datos.map((d) => d.deudaAcumulada ?? 0)))} tickFormatter={ejeHoras} tick={EJE} axisLine={false} tickLine={false} />
              <Tooltip trigger={DISPARO_TOOLTIP}
                content={({ active, payload }) =>
                  active && payload?.length ? (
                    <Caja
                      titulo={fechaCorta((payload[0].payload as { fecha: string }).fecha)}
                      lineas={[`Deuda: ${horasMin(Number(payload[0].value) || 0)}`]}
                    />
                  ) : null
                }
              />
              <Area dataKey="deudaAcumulada" stroke="var(--series-2)" strokeWidth={2} fill="var(--series-2)" fillOpacity={0.15} connectNulls isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <Vacio>Sin deuda de sueño calculada.</Vacio>
      )}
    </div>
  );
}

// --------------------------------- 5. tendencias con banda de tu normal

export function Tendencia({
  dias,
  leer,
  color,
  unidad,
  vacio,
  decimales = 0,
}: {
  dias: readonly DiaSalud[];
  leer: (d: DiaSalud) => number | null;
  color: string;
  unidad: string;
  vacio: string;
  decimales?: number;
}) {
  const datos = useMemo(
    () => tendencia(dias, leer).map((p) => ({ ...p, banda: p.bajo !== null && p.alto !== null ? [p.bajo, p.alto] : null })),
    [dias, leer]
  );
  if (!datos.some((p) => p.valor !== null)) return <Vacio>{vacio}</Vacio>;
  const conBanda = datos.some((p) => p.banda);
  return (
    <div>
      <Leyenda items={[{ color, texto: "Valor por noche" }, ...(conBanda ? [{ color: "var(--gridline)", texto: "Tu rango normal (30 días)" }] : [])]} />
      <div className="mt-2 h-48">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={datos} margin={{ top: 4, right: 8, bottom: 0, left: -16 }}>
            <CartesianGrid vertical={false} stroke="var(--gridline)" />
            <XAxis dataKey="fecha" tickFormatter={fechaCorta} tick={EJE} axisLine={false} tickLine={false} />
            <YAxis domain={["auto", "auto"]} tick={EJE} axisLine={false} tickLine={false} />
            <Tooltip trigger={DISPARO_TOOLTIP}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const p = payload[0].payload as (typeof datos)[number];
                return (
                  <Caja
                    titulo={fechaCorta(p.fecha)}
                    lineas={[
                      p.valor === null ? "Sin dato" : `${p.valor.toFixed(decimales)} ${unidad}`,
                      p.base === null ? null : `Tu normal: ${p.base.toFixed(decimales)} ${unidad}`,
                    ]}
                  />
                );
              }}
            />
            {conBanda && <Area dataKey="banda" stroke="none" fill="var(--gridline)" fillOpacity={0.8} connectNulls isAnimationActive={false} />}
            <Line dataKey="valor" stroke={color} strokeWidth={2} dot={{ r: 3, fill: color, stroke: "var(--surface-1)", strokeWidth: 2 }} connectNulls isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      {!conBanda && (
        <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
          Tu rango normal aparece con 3 noches o más.
        </p>
      )}
    </div>
  );
}

// ----------------------------------------- 6. temperatura (desviación)

export function Temperatura({ dias }: { dias: readonly DiaSalud[] }) {
  const datos = useMemo(() => desviacionTemperatura(dias), [dias]);
  if (!datos.length) return <Vacio>Aún no hay temperatura nocturna.</Vacio>;
  if (!datos.some((d) => d.desviacion !== null))
    return <Vacio>Tu línea base de temperatura se calcula con 3 noches o más ({datos.length} hasta hoy).</Vacio>;
  return (
    <div>
      <Leyenda items={[{ color: "var(--series-2)", texto: "Más alta que tu base" }, { color: "var(--series-1)", texto: "Más baja" }]} />
      <div className="mt-2 h-44">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={datos} margin={{ top: 4, right: 8, bottom: 0, left: -16 }}>
            <CartesianGrid vertical={false} stroke="var(--gridline)" />
            <XAxis dataKey="fecha" tickFormatter={fechaCorta} tick={EJE} axisLine={false} tickLine={false} />
            <YAxis tickFormatter={(v) => `${v > 0 ? "+" : ""}${v}`} tick={EJE} axisLine={false} tickLine={false} />
            <ReferenceLine y={0} stroke="var(--baseline)" />
            <Tooltip trigger={DISPARO_TOOLTIP}
              cursor={{ fill: "var(--gridline)", opacity: 0.4 }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const d = payload[0].payload as (typeof datos)[number];
                return (
                  <Caja
                    titulo={fechaCorta(d.fecha)}
                    lineas={[d.desviacion === null ? "Sin línea base aún" : `${d.desviacion > 0 ? "+" : ""}${d.desviacion.toFixed(2)} °C vs. tu base`]}
                  />
                );
              }}
            />
            <Bar dataKey="desviacion" maxBarSize={24} radius={[4, 4, 4, 4]} isAnimationActive={false}
              shape={(props: unknown) => {
                const p = props as { x: number; y: number; width: number; height: number; payload: { desviacion: number | null } };
                if (p.payload.desviacion === null) return <g />;
                const h = Math.abs(p.height);
                const y = p.height < 0 ? p.y + p.height : p.y;
                return <rect x={p.x} y={y} width={p.width} height={Math.max(h, 1)} rx={3} fill={p.payload.desviacion >= 0 ? "var(--series-2)" : "var(--series-1)"} />;
              }}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

// -------------------------------------------------- 7. horario de sueño

export function HorarioSueno({ dias }: { dias: readonly DiaSalud[] }) {
  const datos = useMemo(() => horarioSueno(dias), [dias]);
  if (!datos.length) return <Vacio>Aún no hay noches registradas.</Vacio>;
  const ejeMin = Math.max(0, Math.floor(Math.min(...datos.map((d) => d.rango[0])) / 60) * 60 - 60);
  const ejeMax = Math.ceil(Math.max(...datos.map((d) => d.rango[1])) / 60) * 60 + 60;
  return (
    <div className="h-56">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={datos} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--gridline)" />
          <XAxis dataKey="fecha" tickFormatter={fechaCorta} tick={EJE} axisLine={false} tickLine={false} />
          <YAxis
            reversed
            domain={[ejeMin, ejeMax]}
            ticks={Array.from({ length: (ejeMax - ejeMin) / 60 + 1 }, (_, i) => ejeMin + i * 60).filter((_m, i, a) => a.length <= 9 || i % 2 === 0)}
            tickFormatter={relojDesde18}
            tick={EJE}
            axisLine={false}
            tickLine={false}
            width={48}
          />
          <Tooltip trigger={DISPARO_TOOLTIP}
            cursor={{ fill: "var(--gridline)", opacity: 0.4 }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const d = payload[0].payload as (typeof datos)[number];
              return <Caja titulo={fechaCorta(d.fecha)} lineas={[`Dormir: ${relojDesde18(d.rango[0])}`, `Despertar: ${relojDesde18(d.rango[1])}`]} />;
            }}
          />
          <Bar dataKey="rango" fill="var(--series-1)" radius={[4, 4, 4, 4]} maxBarSize={20} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// ------------------------------------------------ 8. calendario de sueño

/** Eficiencia 50% → rojo, 95% → verde (tono HSL, mezclado con la tarjeta
 * como el calendario de gastos). El valor va escrito en la celda. */
// Tres niveles claros (antes un degradado que en modo oscuro se veía café/oliva).
const COLOR_EFICIENCIA: Record<NivelEficiencia, string> = {
  buena: "var(--status-good)",
  regular: AMARILLO_AVISO,
  baja: "var(--status-critical)",
};
const colorEficiencia = (ef: number) => `color-mix(in srgb, ${COLOR_EFICIENCIA[nivelEficiencia(ef)]} 32%, var(--surface-1))`;
const LEYENDA_EFICIENCIA: { nivel: NivelEficiencia; texto: string }[] = [
  { nivel: "buena", texto: `Eficiencia ${EFICIENCIA_BUENA}% o más` },
  { nivel: "regular", texto: `${EFICIENCIA_REGULAR}–${EFICIENCIA_BUENA - 1}%` },
  { nivel: "baja", texto: `Menos de ${EFICIENCIA_REGULAR}%` },
];
const DIAS_SEMANA = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

export function CalendarioSueno({
  dias,
  seleccion,
  onSeleccionar,
}: {
  dias: readonly DiaSalud[];
  seleccion: string | null;
  onSeleccionar: (fecha: string) => void;
}) {
  const porFecha = useMemo(() => new Map(dias.map((d) => [d.fecha, d])), [dias]);
  const ultimoMes = (seleccion ?? dias.at(-1)?.fecha ?? hoyIso()).slice(0, 7);
  const [mes, setMes] = useState(ultimoMes);
  // Si la noche elegida cambia de mes (deslizando entre días), el calendario la sigue.
  const [mesDeSeleccion, setMesDeSeleccion] = useState(seleccion?.slice(0, 7) ?? null);
  if (seleccion && seleccion.slice(0, 7) !== mesDeSeleccion) {
    setMesDeSeleccion(seleccion.slice(0, 7));
    setMes(seleccion.slice(0, 7));
  }
  const primero = dias[0]?.fecha.slice(0, 7) ?? mes;
  const primerDia = dias[0]?.fecha ?? "";
  const hoy = hoyIso();
  const ultimoDia = dias.at(-1)?.fecha ?? "";
  if (!dias.some((d) => d.noche)) return <Vacio>El calendario se llena con cada noche que registre el anillo.</Vacio>;
  return (
    <div>
      <div className="flex items-center justify-between">
        <button className="rounded-full px-2 text-sm disabled:opacity-30" style={{ color: "var(--text-secondary)" }} disabled={mes <= primero} onClick={() => setMes(desplazarMes(mes, -1))} aria-label="Mes anterior">
          ‹
        </button>
        <span className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>
          {tituloMes(mes)}
        </span>
        <button className="rounded-full px-2 text-sm disabled:opacity-30" style={{ color: "var(--text-secondary)" }} disabled={mes >= ultimoMes} onClick={() => setMes(desplazarMes(mes, 1))} aria-label="Mes siguiente">
          ›
        </button>
      </div>
      <div className="mt-2 grid grid-cols-7 gap-1 text-center text-[11px]" style={{ color: "var(--text-muted)" }}>
        {DIAS_SEMANA.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {semanasDelMes(mes).flat().map((fecha, i) => {
          const d = fecha ? porFecha.get(fecha) : undefined;
          const ef = d?.noche?.efficiency;
          const min = minutosDormido(d?.noche);
          if (!fecha) return <span key={`h${i}`} />;
          // Noche sin datos dentro del rango que ya registra el anillo: solo se
          // marca si fue por batería (🔋); el resto queda como número tenue.
          const hueco = !d?.noche && fecha >= primerDia && fecha <= ultimoDia ? estadoNoche(d) : null;
          const esHoy = fecha === hoy;
          const elegido = seleccion === fecha;
          return (
            <button
              key={fecha}
              disabled={!d?.noche}
              onClick={() => onSeleccionar(fecha)}
              aria-current={esHoy ? "date" : undefined}
              className="flex h-12 flex-col items-start rounded-lg p-1 text-left text-[11px] sm:h-16"
              style={{
                background: d?.noche ? (ef != null ? colorEficiencia(ef) : "var(--surface-1)") : "transparent",
                border: `${elegido ? 2 : 1}px solid ${elegido ? "var(--marca)" : d?.noche ? "var(--border)" : "transparent"}`,
                color: "var(--text-primary)",
                cursor: d?.noche ? "pointer" : "default",
              }}
              title={
                d?.noche
                  ? `${fecha}: ${min != null ? horasMin(min) : "—"} dormido, eficiencia ${ef ?? "—"}%`
                  : hueco === "sin-bateria"
                    ? `${fecha}: sin datos, el anillo estuvo apagado (sin batería)`
                    : hueco
                      ? `${fecha}: sin datos de sueño`
                      : fecha
              }
            >
              <span
                className={esHoy ? "flex h-4 min-w-4 items-center justify-center rounded-full px-1 font-semibold" : undefined}
                style={esHoy ? { background: "var(--marca)", color: "#fff" } : { color: d?.noche ? "var(--text-secondary)" : "var(--text-muted)", opacity: d?.noche ? 1 : 0.6 }}
              >
                {Number(fecha.slice(8))}
              </span>
              {hueco === "sin-bateria" && (
                <span className="mt-auto" aria-label="anillo apagado">
                  🔋
                </span>
              )}
              {min != null && <span className="mt-auto font-semibold tabular-nums">{(min / 60).toFixed(1)} h</span>}
              {ef != null && <span className="hidden tabular-nums sm:inline" style={{ color: "var(--text-secondary)" }}>{Math.round(ef)}%</span>}
            </button>
          );
        })}
      </div>
      <ul className="mt-3 flex flex-wrap gap-1.5 text-[11px]" style={{ color: "var(--text-secondary)" }}>
        {LEYENDA_EFICIENCIA.map((l) => (
          <li key={l.nivel} className="flex items-center gap-1 rounded-full px-2 py-0.5" style={{ background: colorEficiencia(l.nivel === "buena" ? 100 : l.nivel === "regular" ? 80 : 0) }}>
            {l.texto}
          </li>
        ))}
        <li className="flex items-center gap-1 rounded-full px-2 py-0.5" style={{ border: "1px solid var(--border)" }}>
          🔋 Anillo apagado
        </li>
      </ul>
    </div>
  );
}

// ---------------------------------------------------------- 9. actividad

export function ActividadDiaria({ dias }: { dias: readonly DiaSalud[] }) {
  const datos = useMemo(
    () =>
      dias
        .filter((d) => d.actividad)
        .map((d) => ({ fecha: d.fecha, pasos: d.actividad?.steps ?? null, kcal: d.actividad?.active_kcal ?? null, km: d.actividad?.distance_m != null ? d.actividad.distance_m / 1000 : null })),
    [dias]
  );
  if (!datos.length) return <Vacio>Aún no hay actividad registrada.</Vacio>;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <BarrasSimples titulo="Pasos" datos={datos} clave="pasos" color="var(--series-3)" formato={(v) => Math.round(v).toLocaleString("es-MX")} />
      <BarrasSimples titulo="Calorías activas (kcal)" datos={datos} clave="kcal" color="var(--series-2)" formato={(v) => `${Math.round(v)} kcal`} />
    </div>
  );
}

interface FilaActividad {
  fecha: string;
  pasos: number | null;
  kcal: number | null;
}

function BarrasSimples({ titulo, datos, clave, color, formato }: { titulo: string; datos: FilaActividad[]; clave: "pasos" | "kcal"; color: string; formato: (v: number) => string }) {
  return (
    <div>
      <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
        {titulo}
      </p>
      <div className="mt-1 h-40">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={datos} margin={{ top: 4, right: 8, bottom: 0, left: -8 }}>
            <CartesianGrid vertical={false} stroke="var(--gridline)" />
            <XAxis dataKey="fecha" tickFormatter={fechaCorta} tick={EJE} axisLine={false} tickLine={false} />
            <YAxis tick={EJE} axisLine={false} tickLine={false} tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 100) / 10}k` : `${v}`)} />
            <Tooltip trigger={DISPARO_TOOLTIP}
              cursor={{ fill: "var(--gridline)", opacity: 0.4 }}
              content={({ active, payload }) =>
                active && payload?.length ? (
                  <Caja titulo={fechaCorta((payload[0].payload as FilaActividad).fecha)} lineas={[payload[0].value == null ? "Sin dato" : formato(Number(payload[0].value))]} />
                ) : null
              }
            />
            <Bar dataKey={clave} fill={color} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

// ----------------------------------- 10. HR a lo largo del día (día × hora)

export function HRDelDia({ dias }: { dias: readonly DiaSalud[] }) {
  const celdas = useMemo(() => celdasHR(dias), [dias]);
  const fechas = useMemo(() => [...new Set(celdas.map((c) => c.fecha))].sort().reverse().slice(0, 14), [celdas]);
  const [elegida, setElegida] = useState<string | null>(null);
  if (!celdas.length) return <Vacio>Aún no hay ritmo cardiaco por hora.</Vacio>;
  const min = Math.min(...celdas.map((c) => c.mediana));
  const max = Math.max(...celdas.map((c) => c.mediana));
  const intensidad = (v: number) => (max === min ? 0.5 : (v - min) / (max - min));
  const porClave = new Map(celdas.map((c) => [`${c.fecha}|${c.hora}`, c.mediana]));
  const fechaLinea = elegida ?? fechas[0];
  const linea = Array.from({ length: 24 }, (_, hora) => ({ hora, mediana: porClave.get(`${fechaLinea}|${hora}`) ?? null }));
  return (
    <div>
      <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
        Mediana por hora del día {fechaCorta(fechaLinea)}
      </p>
      <div className="mt-1 h-40">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={linea} margin={{ top: 4, right: 8, bottom: 0, left: -16 }}>
            <CartesianGrid vertical={false} stroke="var(--gridline)" />
            <XAxis dataKey="hora" tickFormatter={(h) => `${h}h`} tick={EJE} axisLine={false} tickLine={false} interval={2} />
            <YAxis domain={["auto", "auto"]} tick={EJE} axisLine={false} tickLine={false} />
            <Tooltip trigger={DISPARO_TOOLTIP}
              content={({ active, payload }) =>
                active && payload?.length && payload[0].value != null ? (
                  <Caja titulo={`${(payload[0].payload as { hora: number }).hora}:00`} lineas={[`${payload[0].value} lpm`]} />
                ) : null
              }
            />
            <Line dataKey="mediana" stroke="var(--series-2)" strokeWidth={2} dot={{ r: 3, fill: "var(--series-2)", stroke: "var(--surface-1)", strokeWidth: 2 }} connectNulls={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-4 text-xs" style={{ color: "var(--text-secondary)" }}>
        Mapa de calor: día × hora (más oscuro = más alto). Toca un día para verlo arriba.
      </p>
      <div className="mt-1 overflow-x-auto">
        <table className="w-full border-separate text-[10px]" style={{ borderSpacing: 2 }}>
          <thead>
            <tr>
              <th />
              {Array.from({ length: 24 }, (_, h) => (
                <th key={h} className="font-normal" style={{ color: "var(--text-muted)" }}>
                  {h % 3 === 0 ? h : ""}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {fechas.map((f) => (
              <tr key={f}>
                <th className="pr-1 text-left font-normal">
                  <button onClick={() => setElegida(f)} style={{ color: f === fechaLinea ? "var(--marca)" : "var(--text-secondary)" }}>
                    {fechaCorta(f)}
                  </button>
                </th>
                {Array.from({ length: 24 }, (_, h) => {
                  const v = porClave.get(`${f}|${h}`);
                  return (
                    <td
                      key={h}
                      title={v == null ? `${f} ${h}:00 sin dato` : `${f} ${h}:00 · ${v} lpm`}
                      className="h-4 min-w-3 rounded-sm"
                      style={{
                        background: v == null ? "var(--page-plane)" : `color-mix(in srgb, var(--series-2) ${Math.round(15 + 85 * intensidad(v))}%, var(--surface-1))`,
                      }}
                    />
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
