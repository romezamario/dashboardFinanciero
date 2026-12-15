// Metas tuyas (ronda 5 de UX/UI, 2026-12-14, Mario: "aplica todas"): horas de
// sueño y pasos al día. Antes eran fijas (8 h, 8,000); ahora se guardan en
// salud.metas y todo lo que las usa (puntuaciones, "vs. tu normal", Para hoy,
// barras) las lee de aquí con `metas()`. Vista las fija al cargarlas y vuelve a
// calcular. Lógica pura probada en metas.test.ts.
import { supabase } from "../../lib/supabase";

export interface Metas {
  /** Minutos dormidos que valen 100 en "Duración". */
  suenoMin: number;
  /** Pasos al día que valen 100 en "Pasos". */
  pasos: number;
}

export const METAS_POR_DEFECTO: Readonly<Metas> = { suenoMin: 480, pasos: 8000 };
export const LIMITES_METAS = { suenoMin: [300, 720], pasos: [1000, 40000] } as const;

let actuales: Metas = { ...METAS_POR_DEFECTO };

/** Las metas en uso (las guardadas, o las de siempre). */
export function metas(): Readonly<Metas> {
  return actuales;
}

/** Cambia las metas en uso (null = volver a las de siempre). */
export function fijarMetas(m: Metas | null): void {
  actuales = m ? { ...m } : { ...METAS_POR_DEFECTO };
}

/** "8 h", "7 h 30 min". */
export function textoHorasMeta(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** Valida lo escrito en el formulario: horas (7, 7.5, "7:30") y pasos. */
export function leerMetas(horas: string, pasos: string): { metas: Metas } | { error: string } {
  const t = horas.trim().replace(",", ".");
  let min: number | null = null;
  const hm = /^(\d{1,2}):(\d{2})$/.exec(t);
  if (hm) min = Number(hm[1]) * 60 + Number(hm[2]);
  else if (/^\d{1,2}(\.\d+)?$/.test(t)) min = Math.round(Number(t) * 60);
  if (min === null) return { error: "Escribe las horas de sueño como 8, 7.5 o 7:30." };
  const [smin, smax] = LIMITES_METAS.suenoMin;
  if (min < smin || min > smax) return { error: `La meta de sueño va de ${smin / 60} a ${smax / 60} h.` };
  const p = Number(pasos.replace(/[\s,]/g, ""));
  const [pmin, pmax] = LIMITES_METAS.pasos;
  if (!Number.isInteger(p) || p < pmin || p > pmax)
    return { error: `Los pasos van de ${pmin.toLocaleString("es-MX")} a ${pmax.toLocaleString("es-MX")}.` };
  return { metas: { suenoMin: min, pasos: p } };
}

// ------------------------------------------------------------- Supabase

export async function obtenerMetas(): Promise<Metas | null> {
  const { data, error } = await supabase.schema("salud").from("metas").select("sueno_min, pasos").maybeSingle();
  if (error) throw error;
  return data ? { suenoMin: data.sueno_min, pasos: data.pasos } : null;
}

export async function guardarMetas(m: Metas): Promise<void> {
  const { error } = await supabase
    .schema("salud")
    .from("metas")
    .upsert({ sueno_min: m.suenoMin, pasos: m.pasos, actualizado_en: new Date().toISOString() }, { onConflict: "user_id" });
  if (error) throw error;
}

export async function borrarMetas(): Promise<void> {
  const { error } = await supabase.schema("salud").from("metas").delete().not("user_id", "is", null);
  if (error) throw error;
}
