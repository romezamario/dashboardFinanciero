// "¿Cómo te sientes?" (ronda 3 de UX/UI, 2026-12-08, Mario: "Aplica todas"):
// un toque al día en Hoy, guardado en salud.sensaciones. Sirve para ver si las
// puntuaciones propias (primera aproximación) coinciden con cómo te sentiste.
// Lógica pura probada en sensaciones.test.ts.
import { supabase } from "../../lib/supabase";
import { recuperacion } from "./indicadores";
import { puntuacionSueno } from "./puntuaciones";
import type { DiaSalud } from "./salud";

export type Sensacion = "energia" | "normal" | "cansado";

export const SENSACIONES: readonly { id: Sensacion; etiqueta: string; emoji: string }[] = [
  { id: "energia", etiqueta: "Con energía", emoji: "⚡" },
  { id: "normal", etiqueta: "Normal", emoji: "🙂" },
  { id: "cansado", etiqueta: "Cansado", emoji: "😴" },
];

export interface RegistroSensacion {
  fecha: string;
  sensacion: Sensacion;
  nota: string | null;
}

/** Días por sensación para hablar de un promedio. */
export const MINIMO_POR_SENSACION = 3;

export interface FilaComparativa {
  sensacion: Sensacion;
  dias: number;
  /** Promedio de tu recuperación / sueño esos días (null sin puntuación). */
  recuperacion: number | null;
  sueno: number | null;
}

export interface Comparativa {
  filas: FilaComparativa[];
  /** Días con sensación Y recuperación. */
  total: number;
  /** % de días en que el nivel de recuperación coincide con cómo te sentiste
   * (≥ 70 ↔ con energía, 50–69 ↔ normal, < 50 ↔ cansado). */
  coincidencia: number | null;
}

const promedio = (v: number[]) => (v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null);
const NIVEL_ESPERADO: Record<Sensacion, "listo" | "moderado" | "descansa"> = { energia: "listo", normal: "moderado", cansado: "descansa" };

/** Tus puntuaciones promedio según cómo dijiste sentirte. */
export function compararSensaciones(dias: readonly DiaSalud[], registros: readonly RegistroSensacion[]): Comparativa {
  const datos = new Map<Sensacion, { recup: number[]; sueno: number[]; n: number }>();
  let total = 0;
  let iguales = 0;
  for (const r of registros) {
    if (!dias.some((d) => d.fecha === r.fecha)) continue;
    const rec = recuperacion(dias, r.fecha);
    const sue = puntuacionSueno(dias, r.fecha);
    const g = datos.get(r.sensacion) ?? { recup: [], sueno: [], n: 0 };
    g.n++;
    if (rec) {
      g.recup.push(rec.puntaje);
      total++;
      if (rec.nivel === NIVEL_ESPERADO[r.sensacion]) iguales++;
    }
    if (sue) g.sueno.push(sue.puntaje);
    datos.set(r.sensacion, g);
  }
  const filas = SENSACIONES.filter((s) => datos.has(s.id)).map((s) => {
    const g = datos.get(s.id)!;
    return { sensacion: s.id, dias: g.n, recuperacion: promedio(g.recup), sueno: promedio(g.sueno) };
  });
  return { filas, total, coincidencia: total >= MINIMO_POR_SENSACION ? Math.round((iguales / total) * 100) : null };
}

/** Una frase con lo que dicen tus datos, o qué falta para decir algo. */
export function fraseSensaciones(c: Comparativa): string {
  const energia = c.filas.find((f) => f.sensacion === "energia");
  const cansado = c.filas.find((f) => f.sensacion === "cansado");
  const listos = (f?: FilaComparativa) => !!f && f.dias >= MINIMO_POR_SENSACION && f.recuperacion !== null;
  if (!listos(energia) || !listos(cansado)) {
    return `Aún pocos días: hacen falta al menos ${MINIMO_POR_SENSACION} días "con energía" y ${MINIMO_POR_SENSACION} "cansado" para comparar.`;
  }
  const dif = energia!.recuperacion! - cansado!.recuperacion!;
  if (dif >= 10) return `Tu recuperación sí lo refleja: ${energia!.recuperacion} los días con energía contra ${cansado!.recuperacion} los días cansado.`;
  if (dif > 0) return `Tu recuperación apenas distingue cómo te sientes (${energia!.recuperacion} con energía contra ${cansado!.recuperacion} cansado): vale la pena afinar sus pesos.`;
  return `Tu recuperación no coincide con cómo te sientes (${energia!.recuperacion} con energía contra ${cansado!.recuperacion} cansado): hay que afinar sus pesos.`;
}

// ------------------------------------------------------------- Supabase

export async function obtenerSensaciones(): Promise<RegistroSensacion[]> {
  const { data, error } = await supabase.schema("salud").from("sensaciones").select("fecha, sensacion, nota").order("fecha");
  if (error) throw error;
  return (data ?? []) as RegistroSensacion[];
}

export async function guardarSensacion(r: RegistroSensacion): Promise<void> {
  const { error } = await supabase
    .schema("salud")
    .from("sensaciones")
    .upsert({ fecha: r.fecha, sensacion: r.sensacion, nota: r.nota?.trim() || null, actualizado_en: new Date().toISOString() }, { onConflict: "user_id,fecha" });
  if (error) throw error;
}

export async function borrarSensacion(fecha: string): Promise<void> {
  const { error } = await supabase.schema("salud").from("sensaciones").delete().eq("fecha", fecha);
  if (error) throw error;
}

// ------------------------------------------- contador para afinar (ronda 4)

/** Días anotados que hacen falta para proponer los pesos de la recuperación
 * con tus datos (3 semanas). */
export const DIAS_PARA_AFINAR = 21;

/** Frase bajo "¿Cómo te sientes?": cuántos días llevas para afinar. */
export function textoProgreso(registros: readonly RegistroSensacion[]): string {
  const n = new Set(registros.map((r) => r.fecha)).size;
  if (n >= DIAS_PARA_AFINAR) return `Llevas ${n} días anotados: ya alcanza para afinar tu recuperación.`;
  return `Llevas ${n} de ${DIAS_PARA_AFINAR} días para afinar tu recuperación.`;
}

/** El día anterior a `fecha` si tiene datos del anillo y no lo anotaste (para
 * ofrecer "¿Y ayer?"); null si no aplica. */
export function diaSinAnotar(dias: readonly DiaSalud[], registros: readonly RegistroSensacion[], fecha: string): string | null {
  const previo = dias.filter((d) => d.fecha < fecha).at(-1)?.fecha;
  if (!previo) return null;
  const ayer = new Date(`${fecha}T12:00:00Z`);
  ayer.setUTCDate(ayer.getUTCDate() - 1);
  if (previo !== ayer.toISOString().slice(0, 10)) return null;
  return registros.some((r) => r.fecha === previo) ? null : previo;
}
