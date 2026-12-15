// Etiquetas del día (ronda 5 de UX/UI, 2026-12-14, Mario: "aplica todas"):
// chips de un toque junto a "¿Cómo te sientes?" para anotar lo que pudo
// afectar la noche (alcohol, cena tarde…). Relaciones compara la noche que
// sigue a los días con cada etiqueta contra la de los días sin ella. Son
// asociaciones con pocos días, nunca causas. Lógica pura en etiquetas.test.ts.
import { supabase } from "../../lib/supabase";
import { puntuacionSueno } from "./puntuaciones";
import { minutosDormido, num, promedio, restarDias, type DiaSalud } from "./salud";

export type Etiqueta = "alcohol" | "cena_tarde" | "cafe_tarde" | "enfermo" | "entreno_fuerte" | "estres_trabajo";

export const ETIQUETAS: readonly { id: Etiqueta; nombre: string; emoji: string; frase: string }[] = [
  { id: "alcohol", nombre: "Alcohol", emoji: "🍷", frase: "después de tomar alcohol" },
  { id: "cena_tarde", nombre: "Cena tarde", emoji: "🍽️", frase: "después de cenar tarde" },
  { id: "cafe_tarde", nombre: "Café tarde", emoji: "☕", frase: "después de café por la tarde" },
  { id: "enfermo", nombre: "Enfermo", emoji: "🤒", frase: "de los días que estuviste enfermo" },
  { id: "entreno_fuerte", nombre: "Entreno fuerte", emoji: "🏋️", frase: "después de un entreno fuerte" },
  { id: "estres_trabajo", nombre: "Estrés de trabajo", emoji: "💼", frase: "después de un día de estrés de trabajo" },
];

export interface RegistroEtiquetas {
  fecha: string;
  etiquetas: Etiqueta[];
}

/** Días con una etiqueta para hablar de su efecto. */
export const MINIMO_DIAS_ETIQUETA = 3;
/** Días sin la etiqueta para tener contra qué comparar. */
const MINIMO_DIAS_SIN = 5;
/** Solo se compara contra los días sin la etiqueta de los últimos 90. */
const VENTANA_DIAS = 90;

/** Diferencias de menos de esto se dicen "casi igual". */
export const UMBRAL_EFECTO = { hrv: 3, sueno: 15, rhr: 2, puntaje: 5 } as const;

export interface EfectoEtiqueta {
  etiqueta: Etiqueta;
  /** Días con la etiqueta que tienen la noche siguiente medida. */
  dias: number;
  /** Diferencia (con etiqueta − sin ella) de la noche siguiente; null sin datos. */
  hrv: number | null;
  sueno: number | null;
  rhr: number | null;
  puntaje: number | null;
  /** Frase lista, o qué falta. */
  frase: string;
}

interface Noche {
  hrv: number | null;
  sueno: number | null;
  rhr: number | null;
  puntaje: number | null;
}

/** La noche siguiente al día `fecha` (la que termina al otro día). */
function nocheSiguiente(dias: readonly DiaSalud[], porFecha: Map<string, DiaSalud>, fecha: string): Noche | null {
  const d = porFecha.get(restarDias(fecha, -1));
  if (!d?.noche) return null;
  return {
    hrv: num(d.noche.hrv_ms),
    sueno: minutosDormido(d.noche),
    rhr: num(d.noche.rhr),
    puntaje: puntuacionSueno(dias, d.fecha)?.puntaje ?? null,
  };
}

const dif = (con: Noche[], sin: Noche[], k: keyof Noche): number | null => {
  const a = promedio(con.map((n) => n[k]).filter((v): v is number => v !== null));
  const b = promedio(sin.map((n) => n[k]).filter((v): v is number => v !== null));
  return a === null || b === null ? null : a - b;
};

function partes(e: Omit<EfectoEtiqueta, "frase" | "etiqueta" | "dias">): string[] {
  const p: string[] = [];
  if (e.hrv !== null && Math.abs(e.hrv) >= UMBRAL_EFECTO.hrv) p.push(`tu HRV ${e.hrv < 0 ? "baja" : "sube"} ${Math.round(Math.abs(e.hrv))} ms`);
  if (e.sueno !== null && Math.abs(e.sueno) >= UMBRAL_EFECTO.sueno) p.push(`duermes ${Math.round(Math.abs(e.sueno))} min ${e.sueno < 0 ? "menos" : "más"}`);
  if (e.rhr !== null && Math.abs(e.rhr) >= UMBRAL_EFECTO.rhr) p.push(`tu FC en reposo ${e.rhr > 0 ? "sube" : "baja"} ${Math.round(Math.abs(e.rhr))} lpm`);
  if (!p.length && e.puntaje !== null && Math.abs(e.puntaje) >= UMBRAL_EFECTO.puntaje)
    p.push(`tu puntuación de sueño ${e.puntaje < 0 ? "baja" : "sube"} ${Math.round(Math.abs(e.puntaje))} puntos`);
  return p;
}

const unir = (p: readonly string[]) => (p.length <= 1 ? p[0] ?? "" : `${p.slice(0, -1).join(", ")} y ${p.at(-1)}`);

/** El efecto de cada etiqueta usada en la noche siguiente, contra los días sin
 * ella de los últimos 90 (hasta `hoy`). Las que tienen frase van primero. */
export function efectosEtiquetas(dias: readonly DiaSalud[], registros: readonly RegistroEtiquetas[], hoy: string): EfectoEtiqueta[] {
  const porFecha = new Map(dias.map((d) => [d.fecha, d]));
  const desde = restarDias(hoy, VENTANA_DIAS);
  const usadas = ETIQUETAS.filter((e) => registros.some((r) => r.etiquetas.includes(e.id)));
  const efectos = usadas.map(({ id, frase }) => {
    const conFechas = new Set(registros.filter((r) => r.etiquetas.includes(id)).map((r) => r.fecha));
    const con = [...conFechas].map((f) => nocheSiguiente(dias, porFecha, f)).filter((n): n is Noche => n !== null);
    const sin = dias
      .filter((d) => d.fecha >= desde && d.fecha < hoy && !conFechas.has(d.fecha))
      .map((d) => nocheSiguiente(dias, porFecha, d.fecha))
      .filter((n): n is Noche => n !== null);
    const base = { hrv: dif(con, sin, "hrv"), sueno: dif(con, sin, "sueno"), rhr: dif(con, sin, "rhr"), puntaje: dif(con, sin, "puntaje") };
    let texto: string;
    if (con.length < MINIMO_DIAS_ETIQUETA) {
      const faltan = MINIMO_DIAS_ETIQUETA - con.length;
      texto = `Faltan ${faltan} ${faltan === 1 ? "día" : "días"} con esta etiqueta para comparar.`;
    } else if (sin.length < MINIMO_DIAS_SIN) {
      texto = "Faltan días sin esta etiqueta para comparar.";
    } else {
      const p = partes(base);
      texto = p.length
        ? `Las noches ${frase} ${unir(p)} (${con.length} noches).`
        : `Las noches ${frase} se ven casi igual que las demás (${con.length} noches).`;
    }
    const efecto: EfectoEtiqueta = { etiqueta: id, dias: con.length, ...base, frase: texto };
    return { efecto, listo: con.length >= MINIMO_DIAS_ETIQUETA && sin.length >= MINIMO_DIAS_SIN };
  });
  return efectos.sort((a, b) => Number(b.listo) - Number(a.listo) || b.efecto.dias - a.efecto.dias).map((x) => x.efecto);
}

/** Agrega o quita una etiqueta de la lista del día (en el orden de ETIQUETAS). */
export function alternarEtiqueta(actuales: readonly Etiqueta[], e: Etiqueta): Etiqueta[] {
  const s = new Set(actuales);
  if (s.has(e)) s.delete(e);
  else s.add(e);
  return ETIQUETAS.map((x) => x.id).filter((id) => s.has(id));
}

// ------------------------------------------------------------- Supabase

export async function obtenerEtiquetas(): Promise<RegistroEtiquetas[]> {
  const { data, error } = await supabase.schema("salud").from("etiquetas_dia").select("fecha, etiquetas").order("fecha");
  if (error) throw error;
  const validas = new Set<string>(ETIQUETAS.map((e) => e.id));
  return ((data ?? []) as { fecha: string; etiquetas: string[] }[]).map((r) => ({
    fecha: r.fecha,
    etiquetas: r.etiquetas.filter((e): e is Etiqueta => validas.has(e)),
  }));
}

/** Guarda la lista del día; vacía = borra la fila. */
export async function guardarEtiquetas(r: RegistroEtiquetas): Promise<void> {
  const tabla = supabase.schema("salud").from("etiquetas_dia");
  const { error } = r.etiquetas.length
    ? await tabla.upsert({ fecha: r.fecha, etiquetas: r.etiquetas, actualizado_en: new Date().toISOString() }, { onConflict: "user_id,fecha" })
    : await tabla.delete().eq("fecha", r.fecha);
  if (error) throw error;
}
