// Piezas nuevas de Hoy y de la noche (mejoras de UX/UI del 2026-12-08, Mario:
// "Aplica todas las mejoras"): "Para hoy", "vs. tu normal", la tira de la
// semana, el resumen de la noche y las tarjetas de tendencia que se abren.
import { useMemo, useState, type ReactNode } from "react";
import { paraHoy, unirMotivos, vsNormal, type FilaNormal, type TonoConsejo } from "./consejo";
import type { DiaEstres } from "./indicadores";
import { minutosDormido, tendencia, type DiaSalud } from "./salud";
import { EFICIENCIA_BUENA, EFICIENCIA_REGULAR, esTelefono, fechaHumana, nivelEficiencia, ventanaNoches, type NivelEficiencia } from "./experiencia";
import { AMARILLO_AVISO, horasMin } from "./formatoSalud";
import { hoyIso } from "../../lib/fechas";

// ------------------------------------------------------------- para hoy

const ESTILO_TONO: Record<TonoConsejo, { borde: string; fondo: string; titulo: string }> = {
  descansa: { borde: AMARILLO_AVISO, fondo: `color-mix(in srgb, ${AMARILLO_AVISO} 10%, var(--surface-1))`, titulo: "Para hoy: tómalo con calma" },
  normal: { borde: "var(--marca)", fondo: "color-mix(in srgb, var(--marca) 8%, var(--surface-1))", titulo: "Para hoy" },
  listo: { borde: "var(--status-good)", fondo: "color-mix(in srgb, var(--status-good) 8%, var(--surface-1))", titulo: "Para hoy: estás listo" },
};

/** Una frase de qué hacer hoy, con lo que se notó en tus datos. */
export function ParaHoy({ dias, estres, fecha }: { dias: readonly DiaSalud[]; estres: readonly DiaEstres[]; fecha: string }) {
  const c = useMemo(() => paraHoy(dias, estres, fecha), [dias, estres, fecha]);
  if (!c) return null;
  const e = ESTILO_TONO[c.tono];
  return (
    <section className="rounded-2xl p-4 sm:rounded-lg" style={{ background: e.fondo, border: `1px solid ${e.borde}` }} aria-label="Para hoy">
      <h3 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
        {e.titulo}
      </h3>
      <p className="mt-1 text-sm" style={{ color: "var(--text-primary)" }}>
        {c.accion}
      </p>
      <p className="mt-1 text-xs" style={{ color: "var(--text-secondary)" }}>
        {unirMotivos(c.motivos)}
      </p>
    </section>
  );
}

// -------------------------------------------------------- vs. tu normal

const COLOR_TONO: Record<FilaNormal["tono"], string> = {
  bueno: "var(--status-good)",
  malo: AMARILLO_AVISO,
  neutro: "var(--text-muted)",
};
const FLECHA = { bajo: "▼", normal: "●", alto: "▲" } as const;

/** Lista corta: cada métrica del día con su flecha contra tu rango normal. */
export function VsNormal({ dias, fecha }: { dias: readonly DiaSalud[]; fecha: string }) {
  const filas = useMemo(() => vsNormal(dias, fecha), [dias, fecha]);
  if (!filas.length) return <p className="text-sm" style={{ color: "var(--text-muted)" }}>Ese día no trae signos de la noche ni pasos.</p>;
  return (
    <ul className="divide-y" style={{ borderColor: "var(--border)" }}>
      {filas.map((f) => (
        <li key={f.clave} className="flex items-baseline justify-between gap-3 py-2 text-sm" style={{ borderColor: "var(--border)" }}>
          <span style={{ color: "var(--text-secondary)" }}>{f.nombre}</span>
          <span className="text-right tabular-nums" title={f.rango ? `Tu rango normal: ${f.rango}` : undefined}>
            <span className="font-semibold" style={{ color: "var(--text-primary)" }}>
              {f.valor}
            </span>{" "}
            <span className="text-xs" style={{ color: COLOR_TONO[f.tono] }}>
              {f.estado && f.clave !== "pasos" ? `${FLECHA[f.estado]} ` : ""}
              {f.detalle}
            </span>
            {f.rango && (
              <span className="block text-[11px]" style={{ color: "var(--text-muted)" }}>
                rango {f.rango}
              </span>
            )}
          </span>
        </li>
      ))}
    </ul>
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
  children: ReactNode;
}) {
  const [abierta, setAbierta] = useState(() => !esTelefono());
  const puntos = useMemo(() => tendencia(dias, leer), [dias, leer]);
  const ultimo = [...puntos].reverse().find((p) => p.valor !== null);
  const f = (v: number) => v.toFixed(decimales);
  let estado: { texto: string; color: string } | null = null;
  if (ultimo && ultimo.valor !== null && ultimo.bajo !== null && ultimo.alto !== null) {
    const v = ultimo.valor;
    const fuera = v < ultimo.bajo ? "bajo" : v > ultimo.alto ? "alto" : null;
    const malo = fuera !== null && (mejorAlto === null || (fuera === "alto") !== mejorAlto);
    estado = {
      texto: fuera ? `${fuera === "bajo" ? "▼ bajo" : "▲ arriba de"} tu rango (${f(ultimo.bajo)}–${f(ultimo.alto)})` : `● en tu rango (${f(ultimo.bajo)}–${f(ultimo.alto)})`,
      color: fuera ? (malo ? AMARILLO_AVISO : "var(--status-good)") : "var(--status-good)",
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
            {ultimo?.valor != null ? `${f(ultimo.valor)} ${unidad}` : "—"}
          </p>
          <p className="text-xs" style={{ color: estado?.color ?? "var(--text-muted)" }}>
            {ultimo ? (estado?.texto ?? "Tu rango aparece con 3 noches o más") : "Sin datos en este periodo"}
            {ultimo && ultimo.fecha && <span style={{ color: "var(--text-muted)" }}> · {fechaHumana(ultimo.fecha, hoyIso())}</span>}
          </p>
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
