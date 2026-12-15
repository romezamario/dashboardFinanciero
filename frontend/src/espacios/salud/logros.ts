// Récords y rachas (ronda 5 de UX/UI, 2026-12-14, Mario: "aplica todas"): una
// línea discreta en Hoy y en Semana solo cuando pasa algo notable. Lógica pura
// probada en logros.test.ts.
import { metas, textoHorasMeta } from "./metas";
import { puntuacionSueno } from "./puntuaciones";
import { minutosDormido, num, restarDias, type DiaSalud } from "./salud";

export type TipoLogro = "hrv" | "rhr" | "sueno" | "pasos" | "racha-sueno" | "racha-pasos";

export interface Logro {
  tipo: TipoLogro;
  fecha: string;
  emoji: string;
  texto: string;
}

/** Ventanas de los récords y datos mínimos para que un récord signifique algo. */
export const VENTANA_RECORD = { hrv: 90, rhr: 90, sueno: 30, pasos: 30 } as const;
const MINIMO_DATOS = { hrv: 30, rhr: 30, sueno: 14, pasos: 14 } as const;
/** Una racha se menciona desde este largo. */
export const RACHA_MINIMA = 3;

function record(
  dias: readonly DiaSalud[],
  fecha: string,
  tipo: "hrv" | "rhr" | "sueno" | "pasos",
  leer: (d: DiaSalud) => number | null,
  mejor: "alto" | "bajo",
): number | null {
  const v = leer(dias.find((d) => d.fecha === fecha) ?? ({} as DiaSalud));
  if (v === null) return null;
  const previos = dias
    .filter((d) => d.fecha < fecha && d.fecha >= restarDias(fecha, VENTANA_RECORD[tipo]))
    .map(leer)
    .filter((x): x is number => x !== null);
  if (previos.length < MINIMO_DATOS[tipo]) return null;
  const supera = mejor === "alto" ? v > Math.max(...previos) : v < Math.min(...previos);
  return supera ? v : null;
}

/** Días seguidos que terminan en `fecha` cumpliendo `cumple` (un día sin dato corta). */
function racha(dias: readonly DiaSalud[], fecha: string, cumple: (d: DiaSalud) => boolean | null): number {
  const porFecha = new Map(dias.map((d) => [d.fecha, d]));
  let n = 0;
  for (let f = fecha; ; f = restarDias(f, 1)) {
    const d = porFecha.get(f);
    if (!d || !cumple(d)) return n;
    n++;
  }
}

/** Récords y rachas del día `fecha`. Con `hoy` = `fecha`, la racha de pasos
 * cuenta hasta ayer mientras no llegues hoy (el día va a la mitad). */
export function logrosDelDia(dias: readonly DiaSalud[], fecha: string, hoy: string): Logro[] {
  const l: Logro[] = [];
  const m = metas();
  const hrv = record(dias, fecha, "hrv", (d) => num(d.noche?.hrv_ms), "alto");
  if (hrv !== null) l.push({ tipo: "hrv", fecha, emoji: "🏅", texto: `Tu mejor HRV en ${VENTANA_RECORD.hrv} días: ${Math.round(hrv)} ms` });
  const rhr = record(dias, fecha, "rhr", (d) => num(d.noche?.rhr), "bajo");
  if (rhr !== null) l.push({ tipo: "rhr", fecha, emoji: "🏅", texto: `Tu FC en reposo más baja en ${VENTANA_RECORD.rhr} días: ${Math.round(rhr)} lpm` });
  const sueno = record(dias, fecha, "sueno", (d) => (d.noche ? (puntuacionSueno(dias, d.fecha)?.puntaje ?? null) : null), "alto");
  if (sueno !== null) l.push({ tipo: "sueno", fecha, emoji: "🌙", texto: `Tu mejor noche en ${VENTANA_RECORD.sueno} días: sueño ${sueno}` });
  const pasos = record(dias, fecha, "pasos", (d) => num(d.actividad?.steps), "alto");
  if (pasos !== null && pasos >= m.pasos)
    l.push({ tipo: "pasos", fecha, emoji: "👟", texto: `Tu día con más pasos en ${VENTANA_RECORD.pasos} días: ${Math.round(pasos).toLocaleString("es-MX")}` });

  const minimo = m.suenoMin - 60;
  const nochesBien = racha(dias, fecha, (d) => {
    const v = minutosDormido(d.noche);
    return v !== null && v >= minimo;
  });
  if (nochesBien >= RACHA_MINIMA)
    l.push({ tipo: "racha-sueno", fecha, emoji: "🔥", texto: `${nochesBien} noches seguidas de ${textoHorasMeta(minimo)} o más` });

  const llego = (d: DiaSalud) => (num(d.actividad?.steps) ?? 0) >= m.pasos;
  const hoyVa = fecha === hoy && !llego(dias.find((d) => d.fecha === fecha) ?? ({} as DiaSalud));
  const diasPasos = racha(dias, hoyVa ? restarDias(fecha, 1) : fecha, llego);
  if (diasPasos >= RACHA_MINIMA)
    l.push({
      tipo: "racha-pasos",
      fecha,
      emoji: "🔥",
      texto: `${diasPasos} días seguidos con ${m.pasos.toLocaleString("es-MX")} pasos o más${hoyVa ? " (hoy te faltan pasos para seguir)" : ""}`,
    });
  return l;
}

/** Lo notable de la semana que empieza el lunes `lunes`: el último récord de
 * cada tipo y la racha más larga de cada tipo. */
export function logrosDeSemana(dias: readonly DiaSalud[], lunes: string, hoy: string): Logro[] {
  const porTipo = new Map<TipoLogro, { logro: Logro; largo: number }>();
  for (let i = 0; i < 7; i++) {
    const f = restarDias(lunes, -i);
    if (f > hoy) break;
    for (const g of logrosDelDia(dias, f, hoy)) {
      if (g.texto.includes("hoy te faltan")) continue;
      const largo = g.tipo.startsWith("racha") ? Number(/^\d+/.exec(g.texto)?.[0] ?? 0) : 0;
      const previo = porTipo.get(g.tipo);
      if (!previo || largo >= previo.largo) porTipo.set(g.tipo, { logro: g, largo });
    }
  }
  return [...porTipo.values()].map((x) => x.logro);
}
