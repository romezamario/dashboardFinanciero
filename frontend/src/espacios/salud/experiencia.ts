// Reglas puras de la experiencia móvil de Salud (mejoras de UX/UI, 2026-11-29,
// Mario aprobó las 7 propuestas: "Todas"). Probadas en experiencia.test.ts.
import { useEffect, useRef, type RefObject } from "react";

/** Horas desde la última lectura buena: < 2 h al día, < 6 h atrasado, más = vieja
 * (mismos cortes que el panel Colector y el aviso de Windows). */
export const HORAS_SUBIDA_AL_DIA = 2;
export const HORAS_SUBIDA_ATRASADA = 6;

export type NivelSubida = "al-dia" | "atrasada" | "vieja";

export function estadoSubida(iso: string, ahoraMs: number): { nivel: NivelSubida; texto: string } {
  const min = Math.max(0, Math.round((ahoraMs - new Date(iso).getTime()) / 60000));
  const nivel: NivelSubida = min < HORAS_SUBIDA_AL_DIA * 60 ? "al-dia" : min < HORAS_SUBIDA_ATRASADA * 60 ? "atrasada" : "vieja";
  let texto: string;
  if (min < 1) texto = "Actualizado hace un momento";
  else if (min < 60) texto = `Actualizado hace ${min} min`;
  else if (min < 48 * 60) texto = `Actualizado hace ${Math.floor(min / 60)} h`;
  else texto = `Actualizado hace ${Math.floor(min / 1440)} días`;
  return { nivel, texto };
}

/** La fecha vecina dentro de `fechas` (ordenadas), o null en el borde. */
export function fechaVecina(fechas: readonly string[], actual: string, paso: -1 | 1): string | null {
  const i = fechas.indexOf(actual);
  if (i === -1) return fechas.at(-1) ?? null;
  return fechas[i + paso] ?? null;
}

/** Píxeles horizontales mínimos para contar un deslizamiento. */
export const UMBRAL_DESLIZAR = 60;

/** -1 = deslizó a la derecha (día anterior), 1 = a la izquierda (siguiente), 0 = nada.
 * Solo si el gesto fue claramente horizontal, para no robarle el scroll vertical. */
export function direccionDeslizar(dx: number, dy: number): -1 | 0 | 1 {
  if (Math.abs(dx) < UMBRAL_DESLIZAR || Math.abs(dx) < Math.abs(dy) * 1.5) return 0;
  return dx > 0 ? -1 : 1;
}

/** Eficiencia de la noche en tres niveles para el calendario. */
export type NivelEficiencia = "buena" | "regular" | "baja";
export const EFICIENCIA_BUENA = 85;
export const EFICIENCIA_REGULAR = 75;
export function nivelEficiencia(ef: number): NivelEficiencia {
  return ef >= EFICIENCIA_BUENA ? "buena" : ef >= EFICIENCIA_REGULAR ? "regular" : "baja";
}

/** Fecha larga en español: "sáb 28 nov". */
export function fechaLarga(fecha: string): string {
  const d = new Date(`${fecha}T12:00:00`);
  return d.toLocaleDateString("es-MX", { weekday: "short", day: "numeric", month: "short" }).replace(/\./g, "");
}

/** Periodo inicial de las tendencias: 7 días en el teléfono, 30 en pantallas grandes. */
export function periodoInicial(esTelefono: boolean): number {
  return esTelefono ? 7 : 30;
}

export const esTelefono = () => typeof window !== "undefined" && !!window.matchMedia?.("(max-width: 639px)").matches;
const esTactil = () => typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;

/** En pantallas táctiles el tooltip de las gráficas se queda fijo al tocar (no
 * desaparece al levantar el dedo); con mouse sigue al pasar encima. */
export const DISPARO_TOOLTIP: "click" | "hover" = esTactil() ? "click" : "hover";

/** Llama `alDeslizar(-1 | 1)` cuando el usuario desliza horizontalmente sobre `ref`. */
export function useDeslizar(ref: RefObject<HTMLElement | null>, alDeslizar: (paso: -1 | 1) => void) {
  const cb = useRef(alDeslizar);
  useEffect(() => {
    cb.current = alDeslizar;
  });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let x0: number | null = null;
    let y0 = 0;
    const inicio = (e: TouchEvent) => {
      if (e.touches.length !== 1) return (x0 = null);
      x0 = e.touches[0].clientX;
      y0 = e.touches[0].clientY;
    };
    const fin = (e: TouchEvent) => {
      if (x0 === null) return;
      const t = e.changedTouches[0];
      const dir = direccionDeslizar(t.clientX - x0, t.clientY - y0);
      x0 = null;
      if (dir) cb.current(dir);
    };
    el.addEventListener("touchstart", inicio, { passive: true });
    el.addEventListener("touchend", fin);
    return () => {
      el.removeEventListener("touchstart", inicio);
      el.removeEventListener("touchend", fin);
    };
  }, [ref]);
}

// ----------------------------------- mejoras de UX/UI del 2026-12-08

/** "Hoy" / "Ayer" / "sáb 28 nov". Con `noche`, la noche que terminó hoy es
 * "Anoche" y las demás van con su fecha. */
export function fechaHumana(fecha: string, hoy: string, noche = false): string {
  if (fecha === hoy) return noche ? "Anoche" : "Hoy";
  const ayer = new Date(`${hoy}T12:00:00`);
  ayer.setDate(ayer.getDate() - 1);
  const isoAyer = `${ayer.getFullYear()}-${String(ayer.getMonth() + 1).padStart(2, "0")}-${String(ayer.getDate()).padStart(2, "0")}`;
  if (fecha === isoAyer && !noche) return "Ayer";
  return fechaLarga(fecha);
}

const sumarDias = (fecha: string, n: number) => {
  const x = new Date(`${fecha}T12:00:00`);
  x.setDate(x.getDate() + n);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
};

/** 7 días seguidos alrededor de la noche elegida para la tira de noches: la
 * elegida queda en medio cuando hay noches después; si no, a la derecha.
 * `ultima` = el último día con datos. */
export function ventanaNoches(seleccion: string, ultima: string): string[] {
  const fin = [sumarDias(seleccion, 3), ultima > seleccion ? ultima : seleccion].sort()[0];
  return Array.from({ length: 7 }, (_, i) => sumarDias(fin, i - 6));
}

/** Posición (0–100 %) de una hora "HH:MM" en la franja de 18:00 a 18:00, para
 * dibujar un bloque de sueño que llegó sin hora unix. */
export function posicionHora18(hhmm?: string | null): number | null {
  if (!hhmm || !/^\d{1,2}:\d{2}$/.test(hhmm)) return null;
  const [h, m] = hhmm.split(":").map(Number);
  return ((((h - 18 + 24) % 24) * 60 + m) / 1440) * 100;
}

/** true si el sistema pide "Reducir movimiento" (ronda 4: entonces no se anima nada). */
export function movimientoReducido(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

// ----------------------------------- mañanas sin la noche subida (ronda 5)

/** Horas locales en que se espera que la noche ya debería estar (de 4 a 14 h);
 * fuera de ellas no se avisa. */
export const HORAS_ESPERA_NOCHE = [4, 14] as const;
/** El colector lee el anillo cada hora. */
const MINUTOS_ENTRE_LECTURAS = 60;

export interface NocheEnCamino {
  /** Texto del aviso ("Tu noche aún no llega…"). */
  texto: string;
  /** Última fecha con noche (para mostrarla atenuada), o null. */
  anterior: string | null;
}

/** Si hoy ya debería estar la noche y no ha llegado: qué decir y qué mostrar.
 * `ultimaSubida` = última lectura buena del colector (ISO) o null; `ahoraMs` y
 * `horaLocal` vienen del navegador. null = no hay que avisar. */
export function nocheEnCamino(
  dias: readonly { fecha: string; noche?: unknown }[],
  hoy: string,
  ultimaSubida: string | null,
  ahoraMs: number,
  horaLocal: number,
): NocheEnCamino | null {
  if (horaLocal < HORAS_ESPERA_NOCHE[0] || horaLocal >= HORAS_ESPERA_NOCHE[1]) return null;
  if (dias.some((d) => d.fecha === hoy && d.noche)) return null;
  const anterior = [...dias].reverse().find((d) => d.noche && d.fecha < hoy)?.fecha ?? null;
  const ultima = ultimaSubida ? new Date(ultimaSubida).getTime() : NaN;
  let cuando: string;
  if (Number.isNaN(ultima)) cuando = "Llega con la próxima lectura de la laptop.";
  else {
    const desde = Math.round((ahoraMs - ultima) / 60000);
    if (desde >= HORAS_SUBIDA_AL_DIA * 60) {
      const h = Math.floor(desde / 60);
      cuando = `La laptop no ha leído el anillo desde hace ${h} h: revisa que esté prendida y cerca del anillo.`;
    } else {
      const falta = MINUTOS_ENTRE_LECTURAS - desde;
      cuando = falta <= 5 ? "La próxima lectura es en cualquier momento." : `La próxima lectura es en ~${falta} min.`;
    }
  }
  return { texto: `Tu noche aún no llega. ${cuando}`, anterior };
}
