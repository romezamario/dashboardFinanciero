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
