/** Duración de la batería del anillo (2026-12-15, Mario: "agrégame un indicador
 * de cuándo fue la última vez que cargué el anillo para saber cuánto tiempo está
 * durando la batería"). Puro, con las lecturas horarias de la laptop
 * (`oura_sincronizaciones.bateria_pct` / `cargando`). */

export interface LecturaPct {
  pct: number;
  /** ISO. */
  en: string;
  cargando: boolean | null;
}

export interface Carga {
  /** Última lectura antes de cargar (ISO) y su %. null si la historia empieza cargando. */
  inicio: string | null;
  pctInicio: number | null;
  /** Última lectura de la carga (cuando se vio más llena): desde aquí corre la batería. */
  fin: string;
  pctFin: number;
}

export interface DuracionBateria {
  /** La carga más reciente; null = ninguna en las lecturas que hay. */
  ultima: Carga | null;
  /** true si la lectura más reciente es parte de una carga (está en la base). */
  cargandoAhora: boolean;
  /** Horas desde que terminó la última carga hasta la lectura más reciente. */
  horasDesdeCarga: number | null;
  /** Puntos que bajó desde entonces. */
  bajo: number | null;
  /** % que pierde por día desde la última carga (null con muy pocas horas o casi sin bajar). */
  porDia: number | null;
  /** Días que le quedan al ritmo actual hasta 0%. */
  diasRestantes: number | null;
  /** Días que dura una carga completa (100%) a ese ritmo. */
  diasPorCarga: number | null;
  /** Ciclos anteriores completos (de una carga a la siguiente), el más reciente al final. */
  ciclos: { desde: string; hasta: string; dias: number; bajo: number }[];
  /** Promedio de días de los últimos `CICLOS_PROMEDIO` ciclos (≥ 1). */
  promedioDiasCiclo: number | null;
}

/** Una subida de ≥ 5 puntos entre dos lecturas seguidas es una carga aunque no
 * se viera `cargando` (la laptop lee cada hora y la base carga en ~1 h). */
export const SUBIDA_CARGA = 5;
/** Con menos horas o menos puntos bajados, el ritmo sale muy ruidoso. */
export const HORAS_MINIMAS_RITMO = 6;
export const PUNTOS_MINIMOS_RITMO = 3;
/** Un ciclo de menos de 12 h (cargas seguidas, "topping up") no cuenta como duración. */
export const HORAS_MINIMAS_CICLO = 12;
export const CICLOS_PROMEDIO = 5;

const horasEntre = (a: string, b: string) => (new Date(b).getTime() - new Date(a).getTime()) / 3_600_000;

/** Lecturas → cargas, en orden. Una carga = lecturas seguidas con `cargando` o que
 * suben ≥ `SUBIDA_CARGA` respecto a la anterior. */
export function detectarCargas(lecturas: LecturaPct[]): Carga[] {
  const orden = [...lecturas].sort((a, b) => a.en.localeCompare(b.en));
  const cargas: Carga[] = [];
  let actual: Carga | null = null;
  for (let i = 0; i < orden.length; i++) {
    const l = orden[i];
    const previa = i > 0 ? orden[i - 1] : null;
    const enCarga = l.cargando === true || (previa !== null && l.pct - previa.pct >= SUBIDA_CARGA);
    if (enCarga) {
      if (!actual) {
        actual = { inicio: previa?.en ?? null, pctInicio: previa?.pct ?? null, fin: l.en, pctFin: l.pct };
        cargas.push(actual);
      } else if (l.pct >= actual.pctFin) {
        actual.fin = l.en;
        actual.pctFin = l.pct;
      }
    } else if (actual && l.pct >= actual.pctFin && l.pct - actual.pctFin <= 1 && horasEntre(actual.fin, l.en) <= 3) {
      // Recién salido de la base todavía se lee lleno: la batería corre desde aquí.
      actual.fin = l.en;
      actual.pctFin = l.pct;
    } else {
      actual = null;
    }
  }
  return cargas;
}

export function duracionBateria(lecturas: LecturaPct[]): DuracionBateria {
  const orden = [...lecturas].sort((a, b) => a.en.localeCompare(b.en));
  const cargas = detectarCargas(orden);
  const ultimaLectura = orden.at(-1) ?? null;
  const ultima = cargas.at(-1) ?? null;
  // Sin el dato `cargando`, una lectura que acaba de subir cuenta como "en la base".
  const cargandoAhora =
    !!ultimaLectura && (ultimaLectura.cargando === true || (ultimaLectura.cargando === null && ultima?.fin === ultimaLectura.en));

  let horasDesdeCarga: number | null = null;
  let bajo: number | null = null;
  let porDia: number | null = null;
  if (ultima && ultimaLectura) {
    horasDesdeCarga = Math.max(0, horasEntre(ultima.fin, ultimaLectura.en));
    bajo = Math.max(0, ultima.pctFin - ultimaLectura.pct);
    if (horasDesdeCarga >= HORAS_MINIMAS_RITMO && bajo >= PUNTOS_MINIMOS_RITMO) porDia = (bajo / horasDesdeCarga) * 24;
  }

  const ciclos: DuracionBateria["ciclos"] = [];
  for (let i = 0; i + 1 < cargas.length; i++) {
    const siguiente = cargas[i + 1];
    if (!siguiente.inicio || siguiente.pctInicio === null) continue;
    const horas = horasEntre(cargas[i].fin, siguiente.inicio);
    if (horas < HORAS_MINIMAS_CICLO) continue;
    ciclos.push({ desde: cargas[i].fin, hasta: siguiente.inicio, dias: horas / 24, bajo: Math.max(0, cargas[i].pctFin - siguiente.pctInicio) });
  }
  const recientes = ciclos.slice(-CICLOS_PROMEDIO);
  const promedioDiasCiclo = recientes.length ? recientes.reduce((s, c) => s + c.dias, 0) / recientes.length : null;

  return {
    ultima,
    cargandoAhora,
    horasDesdeCarga,
    bajo,
    porDia,
    diasRestantes: porDia && ultimaLectura ? ultimaLectura.pct / porDia : null,
    diasPorCarga: porDia ? 100 / porDia : null,
    ciclos,
    promedioDiasCiclo,
  };
}

/** "2 días y 5 h", "17 h", "40 min". */
export function textoDuracion(horas: number): string {
  if (horas < 1) return `${Math.max(1, Math.round(horas * 60))} min`;
  if (horas < 24) return `${Math.round(horas)} h`;
  let d = Math.floor(horas / 24);
  let h = Math.round(horas - d * 24);
  if (h === 24) {
    d += 1;
    h = 0;
  }
  const dias = `${d} ${d === 1 ? "día" : "días"}`;
  return h ? `${dias} y ${h} h` : dias;
}

/** "~2.5 días" con medio día de precisión. */
export function textoDias(dias: number): string {
  if (dias < 1) return `~${Math.max(1, Math.round(dias * 24))} h`;
  const r = Math.round(dias * 2) / 2;
  return `~${r % 1 === 0 ? r.toFixed(0) : r.toFixed(1)} ${r === 1 ? "día" : "días"}`;
}
