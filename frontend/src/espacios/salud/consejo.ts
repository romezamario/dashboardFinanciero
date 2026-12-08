// "Para hoy" y "vs. tu normal" de la pestaña Hoy (2026-12-08, Mario aprobó las
// 12 mejoras de UX/UI: "Aplica todas las mejoras"). Reglas propias y simples,
// con las mismas líneas base que las tendencias (promedio ± 1 desviación de
// los 30 días anteriores, ≥ 3 datos). Probadas en consejo.test.ts.
import type { DiaEstres } from "./indicadores";
import { META_PASOS, minutosDesde18 } from "./puntuaciones";
import { minutosDormido, num, restarDias, tendencia, type DiaSalud } from "./salud";

export type EstadoNormal = "bajo" | "normal" | "alto";

export interface FilaNormal {
  clave: "hrv" | "rhr" | "temp" | "resp" | "sueno" | "pasos";
  nombre: string;
  /** Texto del valor ("41 ms", "+0.3 °C", "6 h 40 min"). */
  valor: string;
  estado: EstadoNormal | null;
  /** Cómo leer el estado: "bueno" / "malo" / "neutro" (para el color). */
  tono: "bueno" | "malo" | "neutro";
  /** "bajo tu normal", "igual que siempre", "de 8,000"… */
  detalle: string;
  /** Rango normal o meta, si hay ("44–58 ms"). */
  rango: string | null;
}

/** Dónde cae `v` contra la banda [bajo, alto]; null sin banda. */
export function estadoContraBanda(v: number, bajo: number | null, alto: number | null): EstadoNormal | null {
  if (bajo === null || alto === null) return null;
  return v < bajo ? "bajo" : v > alto ? "alto" : "normal";
}

interface DefFila {
  clave: FilaNormal["clave"];
  nombre: string;
  leer: (d: DiaSalud) => number | null;
  /** true = más alto es mejor; false = más bajo es mejor; null = ni uno ni otro. */
  mejorAlto: boolean | null;
  formato: (v: number) => string;
  formatoRango: (a: number, b: number) => string;
}

const enHoras = (m: number) => `${Math.floor(m / 60)} h ${String(Math.round(m % 60)).padStart(2, "0")} min`;

const FILAS: readonly DefFila[] = [
  { clave: "hrv", nombre: "HRV", leer: (d) => num(d.noche?.hrv_ms), mejorAlto: true, formato: (v) => `${Math.round(v)} ms`, formatoRango: (a, b) => `${Math.round(a)}–${Math.round(b)} ms` },
  { clave: "rhr", nombre: "FC en reposo", leer: (d) => num(d.noche?.rhr), mejorAlto: false, formato: (v) => `${Math.round(v)} lpm`, formatoRango: (a, b) => `${Math.round(a)}–${Math.round(b)} lpm` },
  { clave: "temp", nombre: "Temperatura", leer: (d) => num(d.noche?.skin_temp), mejorAlto: null, formato: (v) => `${v.toFixed(1)} °C`, formatoRango: (a, b) => `${a.toFixed(1)}–${b.toFixed(1)} °C` },
  { clave: "resp", nombre: "Respiración", leer: (d) => num(d.noche?.breath_rate), mejorAlto: null, formato: (v) => `${v.toFixed(1)} resp/min`, formatoRango: (a, b) => `${a.toFixed(1)}–${b.toFixed(1)}` },
  { clave: "sueno", nombre: "Sueño", leer: (d) => minutosDormido(d.noche), mejorAlto: true, formato: enHoras, formatoRango: (a, b) => `${(a / 60).toFixed(1)}–${(b / 60).toFixed(1)} h` },
];

const DETALLE: Record<EstadoNormal, string> = { bajo: "bajo tu normal", normal: "en tu rango", alto: "arriba de tu normal" };

function tonoDe(estado: EstadoNormal | null, mejorAlto: boolean | null): FilaNormal["tono"] {
  if (estado === null || estado === "normal") return estado === "normal" ? "bueno" : "neutro";
  if (mejorAlto === null) return "malo"; // temperatura/respiración fuera de rango: vale la pena notarlo
  return (estado === "alto") === mejorAlto ? "bueno" : "malo";
}

/** Las métricas del día `fecha` (o el último) contra tu rango normal. Solo
 * filas con valor ese día. */
export function vsNormal(dias: readonly DiaSalud[], fecha?: string): FilaNormal[] {
  const hasta = fecha ? dias.filter((d) => d.fecha <= fecha) : dias;
  const dia = hasta.at(-1);
  if (!dia || (fecha && dia.fecha !== fecha)) return [];
  const filas: FilaNormal[] = [];
  for (const def of FILAS) {
    const v = def.leer(dia);
    if (v === null) continue;
    const p = tendencia(hasta, def.leer).at(-1)!;
    const estado = estadoContraBanda(v, p.bajo, p.alto);
    filas.push({
      clave: def.clave,
      nombre: def.nombre,
      valor: def.formato(v),
      estado,
      tono: tonoDe(estado, def.mejorAlto),
      detalle: estado ? DETALLE[estado] : "aún sin rango (faltan noches)",
      rango: p.bajo !== null && p.alto !== null ? def.formatoRango(p.bajo, p.alto) : null,
    });
  }
  const pasos = num(dia.actividad?.steps);
  if (pasos !== null) {
    const llego = pasos >= META_PASOS;
    filas.push({
      clave: "pasos",
      nombre: "Pasos",
      valor: Math.round(pasos).toLocaleString("es-MX"),
      estado: llego ? "normal" : "bajo",
      tono: llego ? "bueno" : "neutro",
      detalle: `de ${META_PASOS.toLocaleString("es-MX")}`,
      rango: null,
    });
  }
  return filas;
}

// ------------------------------------------------------------- para hoy

/** Menos de esto cuenta como noche corta. */
export const NOCHE_CORTA_MIN = 7 * 60;
/** Grados sobre tu base que ya vale la pena notar (como el aviso de Oura). */
export const TEMP_ALTA_C = 0.5;
/** % del tiempo en reposo con estrés desde el que se menciona. */
export const ESTRES_ALTO_PCT = 30;
/** Minutos juzgados mínimos para hablar del estrés de un día. */
const MINIMO_ESTRES_MIN = 120;

export type TonoConsejo = "descansa" | "normal" | "listo";

export interface Consejo {
  tono: TonoConsejo;
  /** Qué se notó, ya en frases ("Tu HRV está 12% bajo tu normal"). */
  motivos: string[];
  /** Qué hacer. */
  accion: string;
}

const reloj = (minDesde18: number) => {
  const m = ((Math.round(minDesde18 / 15) * 15 + 18 * 60) % 1440 + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

/** Hora sugerida para acostarte: tu mediana de los últimos 14 días menos 30 min. */
export function horaSugeridaDormir(dias: readonly DiaSalud[], fecha: string): string | null {
  const v = dias
    .filter((d) => d.fecha <= fecha && d.fecha > restarDias(fecha, 14))
    .map((d) => minutosDesde18(d.noche?.start))
    .filter((x): x is number => x !== null)
    .sort((a, b) => a - b);
  if (v.length < 3) return null;
  const m = v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2;
  return reloj(m - 30);
}

/** Frase de "Para hoy" del día `fecha`. null si ese día no trae nada con qué opinar. */
export function paraHoy(dias: readonly DiaSalud[], estres: readonly DiaEstres[], fecha: string): Consejo | null {
  const hasta = dias.filter((d) => d.fecha <= fecha);
  const dia = hasta.at(-1);
  if (!dia || dia.fecha !== fecha) return null;
  const motivos: string[] = [];
  let cansado = false;

  const hrv = num(dia.noche?.hrv_ms);
  const pHrv = tendencia(hasta, (d) => num(d.noche?.hrv_ms)).at(-1)!;
  if (hrv !== null && pHrv.base !== null && pHrv.bajo !== null && hrv < pHrv.bajo) {
    motivos.push(`Tu HRV está ${Math.round((1 - hrv / pHrv.base) * 100)}% bajo tu normal`);
    cansado = true;
  }
  const rhr = num(dia.noche?.rhr);
  const pRhr = tendencia(hasta, (d) => num(d.noche?.rhr)).at(-1)!;
  if (rhr !== null && pRhr.base !== null && pRhr.alto !== null && rhr > pRhr.alto) {
    motivos.push(`tu FC en reposo está ${Math.round(rhr - pRhr.base)} lpm arriba de lo normal`);
    cansado = true;
  }
  const temp = num(dia.noche?.skin_temp);
  const pTemp = tendencia(hasta, (d) => num(d.noche?.skin_temp)).at(-1)!;
  if (temp !== null && pTemp.base !== null && temp - pTemp.base >= TEMP_ALTA_C) {
    motivos.push(`tu temperatura está +${(temp - pTemp.base).toFixed(1)} °C sobre tu base`);
    cansado = true;
  }
  const ultimas = hasta.filter((d) => d.fecha > restarDias(fecha, 3)).map((d) => minutosDormido(d.noche)).filter((m): m is number => m !== null);
  const cortas = ultimas.filter((m) => m < NOCHE_CORTA_MIN).length;
  const pocoSueno = cortas >= 2;
  if (pocoSueno) motivos.push(`llevas ${cortas} de las últimas ${ultimas.length} noches con menos de 7 h`);
  const ayer = estres.find((e) => e.fecha === restarDias(fecha, 1));
  if (ayer) {
    const juzgado = ayer.minutos.estres + ayer.minutos.normal + ayer.minutos.recuperacion;
    const pct = juzgado >= MINIMO_ESTRES_MIN ? Math.round((ayer.minutos.estres / juzgado) * 100) : null;
    if (pct !== null && pct >= ESTRES_ALTO_PCT) motivos.push(`ayer pasaste ${pct}% del tiempo en reposo con estrés`);
  }

  const conSenales = hrv !== null || rhr !== null || temp !== null;
  if (!motivos.length && !conSenales && !ultimas.length) return null;
  const hora = horaSugeridaDormir(dias, fecha);
  const temprano = hora ? `acuéstate antes de las ${hora}` : "acuéstate temprano";
  if (cansado) {
    return { tono: "descansa", motivos: mayuscula(motivos), accion: `Mejor un día tranquilo: ejercicio suave y ${temprano}.` };
  }
  if (motivos.length) {
    return { tono: "normal", motivos: mayuscula(motivos), accion: pocoSueno ? `Hoy prioriza dormir: ${temprano}.` : "Tómate pausas para respirar y moverte un poco." };
  }
  return conSenales
    ? { tono: "listo", motivos: ["Tus signos de la noche están en tu rango normal"], accion: "Buen día para entrenar o exigirte un poco más." }
    : { tono: "normal", motivos: ["Dormiste bien estas noches"], accion: "Aún no hay HRV ni FC de anoche para saber cómo te recuperaste." };
}

const mayuscula = (m: string[]) => m.map((t, i) => (i === 0 ? t.replace(/^./, (l) => l.toUpperCase()) : t));

/** "Tu HRV está 12% bajo tu normal y llevas 2 de las últimas 3 noches…" */
export function unirMotivos(m: readonly string[]): string {
  if (m.length <= 1) return `${m[0] ?? ""}.`;
  return `${m.slice(0, -1).join(", ")} y ${m.at(-1)}.`;
}
