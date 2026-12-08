// Navegación de Salud en el celular, como app (2026-11-29, Mario: "a la sección
// de salud dale el look and feel de una aplicación móvil"): las 10 pestañas se
// agrupan en 5 botones de una barra inferior; dentro de un grupo con varias,
// un selector arriba elige cuál. En pantallas sm+ sigue la fila de pestañas.

export type Pestana =
  | "hoy"
  | "semana"
  | "historial"
  | "sueno-noche"
  | "sueno"
  | "corazon"
  | "temperatura"
  | "actividad"
  | "relaciones"
  | "viajes"
  | "colector"
  | "mas";

export const PESTANAS: { id: Pestana; etiqueta: string }[] = [
  { id: "hoy", etiqueta: "Hoy" },
  { id: "semana", etiqueta: "Semana" },
  { id: "historial", etiqueta: "Historial" },
  { id: "sueno-noche", etiqueta: "Noche" },
  { id: "sueno", etiqueta: "Sueño" },
  { id: "corazon", etiqueta: "Corazón y estrés" },
  { id: "temperatura", etiqueta: "Temperatura y respiración" },
  { id: "actividad", etiqueta: "Actividad" },
  { id: "relaciones", etiqueta: "Relaciones" },
  { id: "viajes", etiqueta: "Viajes" },
  { id: "colector", etiqueta: "Colector" },
  { id: "mas", etiqueta: "Más" },
];

export type Grupo = "hoy" | "sueno" | "corazon" | "actividad" | "mas";

/** Grupos de la barra inferior; `pestanas` con la etiqueta corta del selector. */
export const GRUPOS: { id: Grupo; etiqueta: string; pestanas: { id: Pestana; etiqueta: string }[] }[] = [
  {
    id: "hoy",
    etiqueta: "Hoy",
    pestanas: [
      { id: "hoy", etiqueta: "Hoy" },
      { id: "semana", etiqueta: "Semana" },
      // Ronda 3 (2026-12-08): la gráfica de 30 días y los puntajes de la app de
      // Oura salieron de Hoy para que Hoy sea solo lo del día.
      { id: "historial", etiqueta: "Historial" },
    ],
  },
  {
    id: "sueno",
    etiqueta: "Sueño",
    pestanas: [
      { id: "sueno-noche", etiqueta: "Noche" },
      { id: "sueno", etiqueta: "Tendencias" },
    ],
  },
  {
    id: "corazon",
    etiqueta: "Corazón",
    pestanas: [
      { id: "corazon", etiqueta: "Corazón y estrés" },
      { id: "temperatura", etiqueta: "Temp. y respiración" },
    ],
  },
  { id: "actividad", etiqueta: "Actividad", pestanas: [{ id: "actividad", etiqueta: "Actividad" }] },
  {
    id: "mas",
    etiqueta: "Más",
    // "mas" = la lista (2026-12-08, Mario aprobó "Más como lista de iOS"): de
    // ahí se entra a cada vista, que muestra "‹ Más" para volver.
    pestanas: [
      { id: "mas", etiqueta: "Más" },
      { id: "relaciones", etiqueta: "Relaciones" },
      { id: "viajes", etiqueta: "Viajes" },
      { id: "colector", etiqueta: "Colector" },
    ],
  },
];

export function grupoDe(pestana: Pestana): (typeof GRUPOS)[number] {
  return GRUPOS.find((g) => g.pestanas.some((p) => p.id === pestana)) ?? GRUPOS[0];
}

/** Al tocar un grupo: si ya estás en él, te quedas en tu pestaña; si no, la
 * última que viste de ese grupo (o su primera). */
export function pestanaAlTocarGrupo(grupo: Grupo, actual: Pestana, ultimas: Partial<Record<Grupo, Pestana>>): Pestana {
  const g = GRUPOS.find((x) => x.id === grupo) ?? GRUPOS[0];
  // Como en iOS: tocar "Más" estando dentro de una de sus vistas vuelve a la lista.
  if (grupo === "mas" && g.pestanas.some((p) => p.id === actual)) return "mas";
  if (g.pestanas.some((p) => p.id === actual)) return actual;
  const ultima = ultimas[grupo];
  return ultima && g.pestanas.some((p) => p.id === ultima) ? ultima : g.pestanas[0].id;
}

/** Desplazamiento del indicador (px, ya con resistencia) desde el que soltar actualiza. */
export const UMBRAL_JALAR = 60;

/** Cuánto se mueve el indicador al jalar: con resistencia, como en iOS. */
export function desplazamientoJalar(dedo: number): number {
  if (dedo <= 0) return 0;
  return Math.min(110, dedo * 0.5);
}
