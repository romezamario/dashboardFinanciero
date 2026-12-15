// Piezas nuevas de Hoy y de la noche (mejoras de UX/UI del 2026-12-08, Mario:
// "Aplica todas las mejoras"): "Para hoy", "vs. tu normal", la tira de la
// semana, el resumen de la noche y las tarjetas de tendencia que se abren.
import { useMemo, useState, type ReactNode } from "react";
import { contarFueraDeNormal, nivelContraBanda, paraHoy, unirMotivos, vsNormal, type Consejo, type FilaNormal, type TonoConsejo } from "./consejo";
import { decimalFijo1, decimalFijo2, entero } from "../../lib/formato";
import type { DiaEstres } from "./indicadores";
import { minutosDormido, tendencia, type DiaSalud } from "./salud";
import { EFICIENCIA_BUENA, EFICIENCIA_REGULAR, esTelefono, fechaHumana, nivelEficiencia, ventanaNoches, type NivelEficiencia } from "./experiencia";
import { AMARILLO_AVISO, horasMin } from "./formatoSalud";
import { hoyIso } from "../../lib/fechas";
import { actividadDelDia, META_SEMANAL_MIN } from "./ejercicio";
import { metas } from "./metas";

// ------------------------------------------------------------- para hoy

const ESTILO_TONO: Record<TonoConsejo, { borde: string; fondo: string; titulo: string }> = {
  descansa: { borde: AMARILLO_AVISO, fondo: `color-mix(in srgb, ${AMARILLO_AVISO} 10%, var(--surface-1))`, titulo: "Para hoy: tómalo con calma" },
  normal: { borde: "var(--marca)", fondo: "color-mix(in srgb, var(--marca) 8%, var(--surface-1))", titulo: "Para hoy" },
  listo: { borde: "var(--status-good)", fondo: "color-mix(in srgb, var(--status-good) 8%, var(--surface-1))", titulo: "Para hoy: estás listo" },
};

/** Una frase de qué hacer hoy. Ronda 4 (2026-12-12): si hay valores fuera de
 * tu normal, en vez de repetirlos remite a "vs. tu normal" (`onPorque`). */
export function ParaHoy({
  dias,
  estres,
  fecha,
  onPorque,
  className = "",
  pie,
}: {
  dias: readonly DiaSalud[];
  estres: readonly DiaEstres[];
  fecha: string;
  onPorque?: () => void;
  className?: string;
  /** Debajo del consejo: "¿Te sirvió?" (ronda 5). */
  pie?: (c: Consejo) => ReactNode;
}) {
  const c = useMemo(() => paraHoy(dias, estres, fecha), [dias, estres, fecha]);
  const fuera = useMemo(() => contarFueraDeNormal(vsNormal(dias, fecha)), [dias, fecha]);
  if (!c) return null;
  const e = ESTILO_TONO[c.tono];
  return (
    <section className={`rounded-2xl p-4 sm:rounded-lg ${className}`} style={{ background: e.fondo, border: `1px solid ${e.borde}` }} aria-label="Para hoy">
      <h3 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
        {e.titulo}
      </h3>
      <p className="mt-1 text-sm" style={{ color: "var(--text-primary)" }}>
        {c.accion}
      </p>
      {onPorque && fuera > 0 ? (
        <button onClick={onPorque} className="mt-1 min-h-8 text-left text-[13px] font-medium" style={{ color: "var(--marca)" }}>
          Por qué: {fuera === 1 ? "1 valor fuera de tu normal" : `${fuera} valores fuera de tu normal`} <span aria-hidden="true">↓</span>
        </button>
      ) : (
        <p className="mt-1 text-[13px]" style={{ color: "var(--text-secondary)" }}>
          {unirMotivos(c.motivos)}
        </p>
      )}
      {pie?.(c)}
    </section>
  );
}

// -------------------------------------------------------- vs. tu normal

const COLOR_TONO: Record<FilaNormal["tono"], string> = {
  bueno: "var(--status-good)",
  malo: AMARILLO_AVISO,
  neutro: "var(--text-muted)",
  leve: "var(--text-muted)",
};
const FLECHA = { bajo: "▼", normal: "●", alto: "▲" } as const;

/** Barrita: tu rango sombreado, tu promedio como raya y un punto donde caes hoy. */
function BarraRango({ banda, color }: { banda: NonNullable<FilaNormal["banda"]>; color: string }) {
  const sd = Math.max(banda.alto - banda.base, 1e-6);
  const min = Math.min(banda.base - 3 * sd, banda.valor);
  const max = Math.max(banda.base + 3 * sd, banda.valor);
  const pos = (v: number) => `${((v - min) / (max - min || 1)) * 100}%`;
  return (
    <span className="relative mt-1 block h-2 w-28 rounded-full sm:w-36" style={{ background: "var(--gridline)" }} aria-hidden="true">
      <span className="absolute inset-y-0 rounded-full" style={{ left: pos(banda.bajo), width: `calc(${pos(banda.alto)} - ${pos(banda.bajo)})`, background: "color-mix(in srgb, var(--status-good) 35%, transparent)" }} />
      <span className="absolute -top-0.5 block h-3 w-3 -translate-x-1/2 rounded-full" style={{ left: pos(banda.valor), background: color, boxShadow: "0 0 0 2px var(--surface-1)" }} />
    </span>
  );
}

/** Lista corta: cada métrica del día contra tu rango normal; lo que está fuera,
 * primero. Solo se pinta amarillo lo que de verdad se salió (ronda 3). */
export function VsNormal({ dias, fecha }: { dias: readonly DiaSalud[]; fecha: string }) {
  const filas = useMemo(() => vsNormal(dias, fecha), [dias, fecha]);
  if (!filas.length) return <p className="text-sm" style={{ color: "var(--text-muted)" }}>Ese día no trae signos de la noche ni pasos.</p>;
  const fuera = contarFueraDeNormal(filas);
  return (
    <>
      <p className="mb-1 text-[13px]" style={{ color: "var(--text-secondary)" }}>
        {fuera === 0 ? "Nada preocupante: todo en tu rango o casi." : fuera === 1 ? "1 valor fuera de tu normal." : `${fuera} valores fuera de tu normal.`}
      </p>
      <ul className="divide-y" style={{ borderColor: "var(--border)" }}>
        {filas.map((f) => (
          <li key={f.clave} className="flex items-center justify-between gap-3 py-2 text-sm" style={{ borderColor: "var(--border)" }}>
            <span style={{ color: "var(--text-secondary)" }}>{f.nombre}</span>
            <span className="flex flex-col items-end text-right tabular-nums" title={f.rango ? `Tu rango normal: ${f.rango}` : undefined}>
              <span>
                <span className="font-semibold" style={{ color: "var(--text-primary)" }}>
                  {f.valor}
                </span>{" "}
                <span className="text-xs" style={{ color: COLOR_TONO[f.tono] }}>
                  {f.estado && f.clave !== "pasos" && f.tono !== "leve" ? `${FLECHA[f.estado]} ` : ""}
                  {f.detalle}
                </span>
              </span>
              {f.banda && <BarraRango banda={f.banda} color={f.tono === "leve" || f.tono === "neutro" ? "var(--text-secondary)" : COLOR_TONO[f.tono]} />}
              {f.rango && (
                <span className="text-xs" style={{ color: "var(--text-muted)" }}>
                  rango {f.rango}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

// ------------------------------------------------- semana de noches

const COLOR_EF: Record<NivelEficiencia, string> = { buena: "var(--status-good)", regular: AMARILLO_AVISO, baja: "var(--status-critical)" };
const LETRAS = ["D", "L", "M", "M", "J", "V", "S"];

/** Tira de 7 noches alrededor de la elegida con la barra de horas dormidas
 * (color = eficiencia); tocar una noche la elige. */
export function SemanaNoches({ dias, seleccion, onSeleccionar }: { dias: readonly DiaSalud[]; seleccion: string; onSeleccionar: (f: string) => void }) {
  const porFecha = useMemo(() => new Map(dias.map((d) => [d.fecha, d])), [dias]);
  const semana = ventanaNoches(seleccion, dias.at(-1)?.fecha ?? seleccion);
  return (
    <div className="grid grid-cols-7 gap-1" role="group" aria-label="Noches de la semana">
      {semana.map((f) => {
        const d = porFecha.get(f);
        const min = minutosDormido(d?.noche);
        const ef = d?.noche?.efficiency;
        const elegido = f === seleccion;
        const alto = min === null ? 0 : Math.max(8, Math.min(100, (min / 600) * 100));
        return (
          <button
            key={f}
            disabled={!d?.noche}
            onClick={() => onSeleccionar(f)}
            aria-pressed={elegido}
            aria-label={`${fechaHumana(f, hoyIso())}: ${min === null ? "sin datos" : horasMin(min)}`}
            className="flex flex-col items-center gap-1 rounded-lg py-1 text-[11px] disabled:opacity-40"
            style={{ color: elegido ? "var(--text-primary)" : "var(--text-muted)", fontWeight: elegido ? 700 : 400 }}
          >
            <span>{LETRAS[new Date(`${f}T12:00:00`).getDay()]}</span>
            <span
              className="relative block h-12 w-4 overflow-hidden rounded-md"
              style={{ background: "var(--gridline)", outline: elegido ? "2px solid var(--marca)" : undefined, outlineOffset: 2 }}
            >
              <span
                className="absolute inset-x-0 bottom-0 rounded-md"
                style={{ height: `${alto}%`, background: ef != null ? COLOR_EF[nivelEficiencia(ef)] : "var(--series-1)" }}
              />
            </span>
            <span className="tabular-nums">{Number(f.slice(8))}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Cifras grandes de la noche elegida: horas, eficiencia, despertares y horario. */
export function ResumenNoche({ dia, hoy, aviso }: { dia: DiaSalud; hoy: string; aviso?: string | null }) {
  const n = dia.noche;
  const min = minutosDormido(n);
  const cifras: [string, string][] = [];
  if (min !== null) cifras.push([`${Math.floor(min / 60)} h ${String(Math.round(min % 60)).padStart(2, "0")}`, "dormido"]);
  if (n?.efficiency != null) cifras.push([`${Math.round(n.efficiency)}%`, "eficiencia"]);
  if (n?.metrics?.awakenings != null) cifras.push([String(n.metrics.awakenings), n.metrics.awakenings === 1 ? "despertar" : "despertares"]);
  const ef = n?.efficiency;
  return (
    <section className="tarjeta rounded-2xl p-4 sm:rounded-lg">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-base font-semibold" style={{ color: "var(--text-primary)" }}>
          {fechaHumana(dia.fecha, hoy, true)}
        </h3>
        {n?.start && n?.end && (
          <span className="text-xs tabular-nums" style={{ color: "var(--text-secondary)" }}>
            {n.start} → {n.end}
          </span>
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-6 gap-y-2">
        {cifras.map(([v, t]) => (
          <div key={t}>
            <p className="text-2xl font-bold tabular-nums" style={{ color: "var(--text-primary)" }}>
              {v}
            </p>
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              {t}
            </p>
          </div>
        ))}
      </div>
      {ef != null && (
        <p className="mt-2 text-xs" style={{ color: "var(--text-secondary)" }}>
          Eficiencia {nivelEficiencia(ef) === "buena" ? `buena (${EFICIENCIA_BUENA}% o más)` : nivelEficiencia(ef) === "regular" ? `regular (${EFICIENCIA_REGULAR}–${EFICIENCIA_BUENA - 1}%)` : `baja (menos de ${EFICIENCIA_REGULAR}%)`}
        </p>
      )}
      {aviso && (
        <p className="mt-2 text-xs" style={{ color: "var(--text-muted)" }}>
          {aviso}
        </p>
      )}
    </section>
  );
}

// -------------------------------------------- tarjetas de tendencia

/** Mini línea SVG de la serie con la banda de tu rango normal del último punto. */
function MiniSerie({ valores, bajo, alto, color }: { valores: (number | null)[]; bajo: number | null; alto: number | null; color: string }) {
  const con = valores.map((v, i) => [i, v] as const).filter((p): p is readonly [number, number] => p[1] !== null);
  if (con.length < 2) return null;
  const todos = [...con.map((p) => p[1]), ...(bajo !== null && alto !== null ? [bajo, alto] : [])];
  const min = Math.min(...todos);
  const max = Math.max(...todos);
  const rango = max - min || 1;
  const W = 120;
  const H = 48;
  const x = (i: number) => (i / Math.max(1, valores.length - 1)) * (W - 8) + 4;
  const y = (v: number) => H - 4 - ((v - min) / rango) * (H - 8);
  const ultimo = con.at(-1)!;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true" className="shrink-0">
      {bajo !== null && alto !== null && <rect x="0" y={y(alto)} width={W} height={Math.max(1, y(bajo) - y(alto))} fill="var(--gridline)" opacity="0.8" />}
      <polyline points={con.map(([i, v]) => `${x(i)},${y(v)}`).join(" ")} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" />
      <circle cx={x(ultimo[0])} cy={y(ultimo[1])} r="3.5" fill={color} stroke="var(--surface-1)" strokeWidth="1.5" />
    </svg>
  );
}

/** Tarjeta de una métrica: el último valor, si está en tu rango y una mini
 * gráfica; tocarla abre `children` (la gráfica completa). En pantallas grandes
 * empieza abierta. */
export function TarjetaTendencia({
  titulo,
  dias,
  leer,
  unidad,
  color,
  decimales = 0,
  mejorAlto = null,
  nota,
  promedio = false,
  children,
}: {
  titulo: string;
  dias: readonly DiaSalud[];
  leer: (d: DiaSalud) => number | null;
  unidad: string;
  color: string;
  decimales?: number;
  mejorAlto?: boolean | null;
  nota?: string;
  /** true: la cifra grande es el promedio diario del periodo, no el último día
   * (pasos en Actividad, donde "Hoy" ya muestra el del día; ronda 4). */
  promedio?: boolean;
  children: ReactNode;
}) {
  const [abierta, setAbierta] = useState(() => !esTelefono());
  const puntos = useMemo(() => tendencia(dias, leer), [dias, leer]);
  const ultimo = [...puntos].reverse().find((p) => p.valor !== null);
  const valores = puntos.map((p) => p.valor).filter((v): v is number => v !== null);
  const media = valores.length ? valores.reduce((a, b) => a + b, 0) / valores.length : null;
  // Con separador de miles y decimales fijos (ronda 3: los pasos salían "5000").
  const f = (v: number) => (decimales >= 2 ? decimalFijo2 : decimales === 1 ? decimalFijo1 : entero).format(v);
  let estado: { texto: string; color: string } | null = null;
  if (ultimo && ultimo.valor !== null && ultimo.bajo !== null && ultimo.alto !== null && ultimo.base !== null) {
    const v = ultimo.valor;
    const lado = v < ultimo.bajo ? "bajo" : v > ultimo.alto ? "alto" : null;
    const nivel = nivelContraBanda(v, ultimo.bajo, ultimo.alto, ultimo.base, 0);
    // mejorAlto null (temperatura, respiración): solo preocupa si sube.
    const malo = lado !== null && (mejorAlto === null ? lado === "alto" : (lado === "alto") !== mejorAlto);
    const bueno = lado !== null && mejorAlto !== null && !malo;
    const rango = `(${f(ultimo.bajo)}\u2060–\u2060${f(ultimo.alto)})`; // sin partir el rango en dos líneas
    estado =
      lado === null
        ? { texto: `● en tu rango ${rango}`, color: "var(--status-good)" }
        : nivel === "poco"
          ? { texto: `apenas ${lado === "bajo" ? "bajo" : "arriba de"} tu rango ${rango}`, color: "var(--text-muted)" }
          : {
              texto: `${lado === "bajo" ? "▼ bajo" : "▲ arriba de"} tu rango ${rango}`,
              color: malo ? AMARILLO_AVISO : bueno ? "var(--status-good)" : "var(--text-secondary)",
            };
  }
  return (
    <section className="tarjeta rounded-2xl sm:rounded-lg">
      <button onClick={() => setAbierta((a) => !a)} aria-expanded={abierta} className="flex w-full items-center justify-between gap-3 p-4 text-left">
        <div className="min-w-0">
          <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
            {titulo}
          </p>
          <p className="text-2xl font-bold tabular-nums" style={{ color: "var(--text-primary)" }}>
            {promedio
              ? media !== null
                ? `${f(media)}${unidad ? ` ${unidad}` : ""}`
                : "—"
              : ultimo?.valor != null
                ? `${f(ultimo.valor)}${unidad ? ` ${unidad}` : ""}`
                : "—"}
          </p>
          {promedio ? (
            <p className="text-[13px]" style={{ color: "var(--text-muted)" }}>
              {media !== null ? `promedio por día · ${valores.length} ${valores.length === 1 ? "día" : "días"}` : "Sin datos en este periodo"}
            </p>
          ) : (
            <p className="text-[13px]" style={{ color: estado?.color ?? "var(--text-muted)" }}>
              {ultimo ? (estado?.texto ?? "Tu rango aparece con 3 noches o más") : "Sin datos en este periodo"}
              {ultimo && ultimo.fecha && <span className="whitespace-nowrap" style={{ color: "var(--text-muted)" }}> · {fechaHumana(ultimo.fecha, hoyIso())}</span>}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <MiniSerie valores={puntos.map((p) => p.valor)} bajo={ultimo?.bajo ?? null} alto={ultimo?.alto ?? null} color={color} />
          <span className="text-lg transition-transform" style={{ color: "var(--text-muted)", transform: abierta ? "rotate(90deg)" : undefined }} aria-hidden="true">
            ›
          </span>
        </div>
      </button>
      {abierta && (
        <div className="px-4 pb-4">
          {nota && (
            <p className="mb-2 text-xs" style={{ color: "var(--text-muted)" }}>
              {nota}
            </p>
          )}
          {children}
        </div>
      )}
    </section>
  );
}

// ------------------------------------------------ actividad de hoy

function Barra({ valor, meta, color }: { valor: number; meta: number; color: string }) {
  return (
    <span className="mt-1 block h-2 rounded-full" style={{ background: "var(--gridline)" }} aria-hidden="true">
      <span className="block h-2 rounded-full" style={{ width: `${Math.min(100, (valor / meta) * 100)}%`, background: color }} />
    </span>
  );
}

/** Arriba de Actividad (ronda 3): cómo vas hoy y tu semana contra la OMS. */
export function ActividadHoy({ dias, hoy }: { dias: readonly DiaSalud[]; hoy: string }) {
  const a = useMemo(() => actividadDelDia(dias), [dias]);
  if (!a) return null;
  return (
    <section className="tarjeta rounded-2xl p-4 sm:rounded-lg" aria-label="Actividad de hoy">
      <h3 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
        {fechaHumana(a.fecha, hoy)}
      </h3>
      <div className="mt-2 grid gap-4 sm:grid-cols-2">
        <div>
          <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
            Pasos
          </p>
          <p className="text-2xl font-bold tabular-nums" style={{ color: "var(--text-primary)" }}>
            {a.pasos !== null ? entero.format(a.pasos) : "—"}{" "}
            <span className="text-xs font-normal" style={{ color: "var(--text-muted)" }}>
              de {entero.format(metas().pasos)}
            </span>
          </p>
          {a.pasos !== null && <Barra valor={a.pasos} meta={metas().pasos} color={a.pasos >= metas().pasos ? "var(--status-good)" : "var(--series-1)"} />}
          <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
            {[a.kcal !== null ? `${entero.format(a.kcal)} kcal activas` : null, a.minutosEjercicio ? `${a.minutosEjercicio} min de ejercicio` : "sin ejercicio detectado"].filter(Boolean).join(" · ")}
          </p>
        </div>
        <div>
          <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
            Esta semana (desde el lunes)
          </p>
          <p className="text-2xl font-bold tabular-nums" style={{ color: "var(--text-primary)" }}>
            {a.semana.minutos}{" "}
            <span className="text-xs font-normal" style={{ color: "var(--text-muted)" }}>
              de {META_SEMANAL_MIN} min (OMS)
            </span>
          </p>
          <Barra valor={a.semana.minutos} meta={META_SEMANAL_MIN} color={a.semana.falta ? "var(--series-1)" : "var(--status-good)"} />
          <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
            {a.semana.falta ? `Te faltan ${a.semana.falta} min (un minuto vigoroso cuenta doble).` : "¡Meta de la semana cumplida!"}
          </p>
        </div>
      </div>
    </section>
  );
}
