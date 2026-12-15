// "¿Te sirvió?" al pie de "Para hoy" (ronda 5 de UX/UI, 2026-12-14, Mario:
// "aplica todas"). Las reglas de consejo.ts son una primera aproximación; con
// estas respuestas se sabe cuáles afinar. Se guarda el tono y el texto que se
// mostró (las reglas pueden cambiar después). Lógica pura en respuestasConsejo.test.ts.
import { supabase } from "../../lib/supabase";
import type { TonoConsejo } from "./consejo";

export interface RespuestaConsejo {
  fecha: string;
  tono: TonoConsejo;
  texto: string;
  sirvio: boolean;
}

export interface ResumenRespuestas {
  total: number;
  /** Por tono: cuántas respuestas y cuántas "sí". */
  porTono: { tono: TonoConsejo; total: number; si: number }[];
  /** Frase para Relaciones, o null sin respuestas. */
  frase: string | null;
}

const NOMBRE_TONO: Record<TonoConsejo, string> = { descansa: "tómalo con calma", normal: "día normal", listo: "estás listo" };
/** Respuestas por tono para opinar de ese tono. */
export const MINIMO_RESPUESTAS = 3;

export function resumirRespuestas(r: readonly RespuestaConsejo[]): ResumenRespuestas {
  const tonos: TonoConsejo[] = ["descansa", "normal", "listo"];
  const porTono = tonos
    .map((tono) => {
      const de = r.filter((x) => x.tono === tono);
      return { tono, total: de.length, si: de.filter((x) => x.sirvio).length };
    })
    .filter((t) => t.total > 0);
  if (!r.length) return { total: 0, porTono, frase: null };
  const si = r.filter((x) => x.sirvio).length;
  const malos = porTono.filter((t) => t.total >= MINIMO_RESPUESTAS && t.si / t.total < 0.5).map((t) => `"${NOMBRE_TONO[t.tono]}"`);
  const base = `"Para hoy" te sirvió ${si} de ${r.length} ${r.length === 1 ? "vez" : "veces"}.`;
  return {
    total: r.length,
    porTono,
    frase: malos.length ? `${base} Hay que afinar los días de ${malos.join(" y ")}: no coinciden con cómo te sientes.` : base,
  };
}

export const nombreTono = (t: TonoConsejo) => NOMBRE_TONO[t];

// ------------------------------------------------------------- Supabase

export async function obtenerRespuestasConsejo(): Promise<RespuestaConsejo[]> {
  const { data, error } = await supabase.schema("salud").from("consejos_respuesta").select("fecha, tono, texto, sirvio").order("fecha");
  if (error) throw error;
  return (data ?? []) as RespuestaConsejo[];
}

export async function guardarRespuestaConsejo(r: RespuestaConsejo): Promise<void> {
  const { error } = await supabase
    .schema("salud")
    .from("consejos_respuesta")
    .upsert({ fecha: r.fecha, tono: r.tono, texto: r.texto.slice(0, 600), sirvio: r.sirvio, actualizado_en: new Date().toISOString() }, { onConflict: "user_id,fecha" });
  if (error) throw error;
}

export async function borrarRespuestaConsejo(fecha: string): Promise<void> {
  const { error } = await supabase.schema("salud").from("consejos_respuesta").delete().eq("fecha", fecha);
  if (error) throw error;
}
