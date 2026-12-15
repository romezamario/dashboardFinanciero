// Espacio Salud (Mario, 2026-11-08): datos del anillo Oura que sube el
// colector de la laptop (repo romezamario/oura, colector/subir_oura.py). Viven
// en el esquema `salud` de Supabase, aparte de Finanzas (`public`); ver
// supabase/espacios/salud. Aquí: lectura + funciones puras de las gráficas.
import { supabase } from "../../lib/supabase";
import { obtenerTodasLasPaginas } from "../../lib/queries";
import { hoyIso } from "../../lib/fechas";

// ------------------------------------------------------------------ tipos

/** Fases como las codifica open_health (STAGE en su dashboard). */
export type Fase = 1 | 2 | 3 | 4;
export const NOMBRE_FASE: Record<Fase, string> = { 1: "Profundo", 2: "Ligero", 3: "REM", 4: "Despierto" };
/** Orden de abajo hacia arriba en las barras apiladas y en la leyenda. */
export const ORDEN_FASES: Fase[] = [1, 2, 3, 4];
/** Paleta validada (skill dataviz, claro y oscuro): azul / verde / ámbar en
 * ese orden de adyacencia, y gris neutro para "despierto" (no es una fase de
 * sueño). Siempre con leyenda y etiquetas. */
export const COLOR_FASE: Record<Fase, string> = {
  1: "var(--series-1)",
  2: "var(--series-3)",
  3: "var(--series-4)",
  4: "var(--text-muted)",
};

export interface Noche {
  ymd?: string;
  wake_ymd?: string;
  start?: string;
  end?: string;
  start_unix?: number;
  end_unix?: number;
  in_bed_h?: number | null;
  rhr?: number | null;
  hrv_ms?: number | null;
  skin_temp?: number | null;
  spo2_mean?: number | null;
  breath_rate?: number | null;
  deep_pct?: number | null;
  light_pct?: number | null;
  rem_pct?: number | null;
  wake_pct?: number | null;
  efficiency?: number | null;
  stages?: number[] | null;
  metrics?: {
    asleep_min?: number | null;
    awakenings?: number | null;
    /** Minutos para quedarte dormido. */
    sol_min?: number | null;
    /** Minutos despierto después de dormirte. */
    waso_min?: number | null;
  } | null;
  sleep_score?: { score?: number | null } | null;
  series_t?: { hr?: [number, number][]; hrv?: [number, number][] } | null;
}

export interface DeudaSueno {
  total_sleep_min?: number | null;
  sleep_need_min?: number | null;
  shortfall_min?: number | null;
  cumulative_debt_min?: number | null;
}

export interface Actividad {
  steps?: number | null;
  active_kcal?: number | null;
  total_kcal?: number | null;
  distance_m?: number | null;
}

export interface HoraHR {
  hora: number;
  mediana: number;
  min?: number | null;
  max?: number | null;
  bajo?: number | null;
  alto?: number | null;
  latidos?: number | null;
}

/** Un periodo de sueño que terminó ese día (noche, siesta o bloque de una
 * noche partida). Lo arma el colector a partir de las noches de oura.exe. */
export interface PeriodoSueno {
  inicio?: number | null;
  fin?: number | null;
  start?: string | null;
  end?: string | null;
  en_cama_h?: number | null;
  dormido_min?: number | null;
  eficiencia?: number | null;
  principal?: boolean;
}

/** Temperatura de la piel de una hora del día (mediana, solo con el anillo puesto). */
export interface HoraTemp {
  hora: number;
  mediana: number;
  n?: number;
}

/** Tramo en que el anillo estuvo apagado (sin batería), unix s. */
export interface Apagon {
  inicio: number;
  fin: number;
  horas: number;
}

/** 15 min de latidos buenos del anillo (colector, `estres_ventanas`): FC
 * mediana, RMSSD y movimiento. indicadores.ts decide si fue estrés. */
export interface VentanaEstres {
  inicio: number;
  lpm: number;
  rmssd: number;
  latidos?: number;
  met?: number | null;
  mov_s?: number;
}

/** Un rato de ejercicio que detectó el colector (`ejercicio`, colector v4):
 * minutos seguidos con MET ≥ 3. Hora y zona son las de ese momento. */
export interface SesionEjercicio {
  inicio: number;
  fin: number;
  hora?: string;
  utc_offset_min?: number;
  duracion_min: number;
  met_prom: number;
  met_max?: number;
  min_moderados: number;
  min_vigorosos: number;
  intensidad: "moderada" | "vigorosa";
  /** Colector v5: "entreno" (esfuerzo vigoroso sostenido) o "actividad" (p. ej. caminar mucho). */
  clase?: "entreno" | "actividad";
  kcal?: number;
  lpm_mediana?: number;
  lpm_max?: number;
  latidos?: number;
  /** Solo en el historial de la app de Oura (`origen` 'oura_app'): el tipo que
   * ya registró la app (ids de ejercicio.ts) y el suyo tal cual. */
  tipo?: string;
  tipo_oura?: string;
  origen?: string;
  distancia_m?: number;
}

/** Lo que solo calcula la nube de Oura (historial de la app, hasta el
 * 2026-11-08). Se guarda para consultarlo; las gráficas usan lo del anillo. */
export interface ExtrasOuraApp {
  puntaje_sueno?: number;
  preparacion?: number;
  desviacion_temp?: number;
  spo2?: number;
  estres_dia?: string;
  estres_alto_min?: number;
  recuperacion_alta_min?: number;
  resiliencia?: string;
  vo2max?: number;
  edad_cardiovascular?: number;
  puntaje_actividad?: number;
}

/** De dónde salió el día: el colector del anillo por Bluetooth, el historial
 * de la app de Oura (CSV importado, fuente 'oura_app') o ambos. */
export type OrigenDia = "anillo" | "app" | "ambos";
export const FUENTES_SALUD = ["oura", "oura_app"] as const;

export interface DiaSalud {
  fecha: string;
  noche?: Noche;
  deuda?: DeudaSueno;
  actividad?: Actividad;
  hrHoras?: HoraHR[];
  periodos?: PeriodoSueno[];
  tempHoras?: HoraTemp[];
  apagones?: Apagon[];
  estresVentanas?: VentanaEstres[];
  ejercicio?: SesionEjercicio[];
  /** Eventos que guardó el anillo en cada hora local (24 números; colector v6).
   * 0 fuera de un apagón = hueco de datos (panel "Colector"). */
  eventosHoras?: number[];
  /** Minutos vs. UTC en que estabas ese día (lo anota el colector v3; CDMX =
   * -360). Las horas unix de ese día se muestran con esta zona, no con la
   * del navegador. Sin dato: la del navegador. */
  utcOffset?: number;
  origen?: OrigenDia;
  ouraApp?: ExtrasOuraApp;
  /** true = llegó de `resumen_ligero`: sin `noche.stages` ni `noche.series_t`
   * (ver obtenerDiaCompleto). */
  ligero?: boolean;
}

// --------------------------------------------------------------- lectura

export interface FilaResumen {
  fecha: string;
  fuente?: string;
  datos: {
    noche?: Noche;
    deuda_sueno?: DeudaSueno;
    actividad?: Actividad;
    hr_horas?: HoraHR[];
    periodos?: PeriodoSueno[];
    temp_horas?: HoraTemp[];
    apagones?: Apagon[];
    estres_ventanas?: VentanaEstres[];
    ejercicio?: SesionEjercicio[];
    eventos_horas?: number[];
    utc_offset_min?: number;
    oura_app?: ExtrasOuraApp;
  } | null;
}

/** Une las filas de las dos fuentes de cada fecha (vienen ordenadas por
 * fecha): el anillo ('oura') gana campo por campo; lo que solo trae la app
 * ('oura_app') rellena. Fechas con una sola fuente pasan tal cual. */
export function unirFuentes(filas: readonly FilaResumen[]): FilaResumen[] {
  const porFecha = new Map<string, { anillo?: FilaResumen; app?: FilaResumen }>();
  for (const f of filas) {
    const par = porFecha.get(f.fecha) ?? {};
    if (f.fuente === "oura_app") par.app = f;
    else par.anillo = f;
    porFecha.set(f.fecha, par);
  }
  return [...porFecha.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([fecha, { anillo, app }]) => {
      if (!anillo || !app) return (anillo ?? app)!;
      const datos = { ...(app.datos ?? {}) } as Record<string, unknown>;
      for (const [k, v] of Object.entries(anillo.datos ?? {})) {
        if (v !== null && v !== undefined && !(Array.isArray(v) && v.length === 0)) datos[k] = v;
      }
      return { fecha, fuente: "ambos", datos: datos as FilaResumen["datos"] };
    });
}

function origenDe(fuente?: string): OrigenDia {
  return fuente === "oura_app" ? "app" : fuente === "ambos" ? "ambos" : "anillo";
}

export function filaADia({ fecha, fuente, datos }: FilaResumen): DiaSalud {
  const d = datos ?? {};
  return {
    fecha,
    noche: d.noche,
    deuda: d.deuda_sueno,
    actividad: d.actividad,
    hrHoras: d.hr_horas,
    periodos: d.periodos,
    tempHoras: d.temp_horas,
    apagones: d.apagones,
    estresVentanas: d.estres_ventanas,
    ejercicio: Array.isArray(d.ejercicio) ? d.ejercicio : undefined,
    eventosHoras: Array.isArray(d.eventos_horas) && d.eventos_horas.length === 24 ? d.eventos_horas : undefined,
    utcOffset: num(d.utc_offset_min) ?? undefined,
    origen: origenDe(fuente),
    ouraApp: d.oura_app,
  };
}

/** Días que se bajan completos (con hipnograma y FC/HRV de la noche). Los más
 * viejos llegan de la vista `resumen_ligero`, sin esas dos series, que solo se
 * dibujan para la noche que eliges (auditoría 2026-11-14, M2). */
export const DIAS_COMPLETOS = 120;

function leerResumen(vista: "resumen_diario" | "resumen_ligero", lado: "antes" | "desde", fecha: string) {
  // Paginado (PostgREST corta en 1,000 filas, auditoría M1); (fecha, fuente)
  // es llave total (RLS deja solo las filas propias). Las dos fuentes: el
  // anillo y el historial de la app de Oura; unirFuentes las junta por día.
  return obtenerTodasLasPaginas<FilaResumen>((desde, hasta, contar) => {
    const q = supabase
      .schema("salud")
      .from(vista)
      .select("fecha, fuente, datos", contar ? { count: "estimated" } : undefined)
      .in("fuente", [...FUENTES_SALUD]);
    return (lado === "antes" ? q.lt("fecha", fecha) : q.gte("fecha", fecha))
      .order("fecha", { ascending: true })
      .order("fuente", { ascending: true })
      .range(desde, hasta);
  }).then(unirFuentes);
}

/** Todos los días (anillo + historial de la app de Oura), del más antiguo al más reciente: los
 * últimos DIAS_COMPLETOS completos y los anteriores ligeros. Si la vista
 * ligera aún no existe (su migración no ha corrido), todo completo. */
export async function obtenerDiasSalud(hoy = hoyIso()): Promise<DiaSalud[]> {
  const corte = restarDias(hoy, DIAS_COMPLETOS);
  const [viejos, recientes] = await Promise.all([
    leerResumen("resumen_ligero", "antes", corte)
      .then((filas) => filas.map((f) => ({ ...filaADia(f), ligero: true })))
      .catch(() => leerResumen("resumen_diario", "antes", corte).then((filas) => filas.map(filaADia))),
    leerResumen("resumen_diario", "desde", corte).then((filas) => filas.map(filaADia)),
  ]);
  return [...viejos, ...recientes];
}

/** La fila completa de un día (para el hipnograma y la FC de una noche vieja). */
export async function obtenerDiaCompleto(fecha: string): Promise<DiaSalud | null> {
  const { data, error } = await supabase
    .schema("salud")
    .from("resumen_diario")
    .select("fecha, fuente, datos")
    .in("fuente", [...FUENTES_SALUD])
    .eq("fecha", fecha);
  if (error) throw error;
  const fila = unirFuentes((data ?? []) as FilaResumen[])[0] ?? null;
  return fila ? filaADia(fila) : null;
}

/** La última lectura BUENA de la laptop. Desde el colector v6 también se
 * anotan las corridas que fallan (`resultado` ≠ 'ok'); las filas viejas no
 * tienen `resultado` y todas fueron buenas. Sin esa columna aún, sin filtro. */
export async function obtenerUltimaSubida(): Promise<string | null> {
  const consulta = (soloBuenas: boolean) => {
    const q = supabase.schema("salud").from("oura_sincronizaciones").select("subida_en").eq("origen", "laptop");
    return (soloBuenas ? q.or("resultado.is.null,resultado.eq.ok") : q).order("subida_en", { ascending: false }).limit(1);
  };
  let { data, error } = await consulta(true);
  if (error) ({ data, error } = await consulta(false));
  if (error) throw error;
  return (data?.[0] as { subida_en?: string } | undefined)?.subida_en ?? null;
}

// ------------------------------------------------------------ batería

export interface LecturaBateria {
  pct: number;
  /** ISO. */
  en: string;
  cargando: boolean | null;
}

/** Días de lecturas de batería que se bajan: alcanzan para la última carga y
 * los ciclos anteriores (cada hora ≈ 24 filas/día, bajo el tope de 1,000). */
export const DIAS_LECTURAS_BATERIA = 40;

/** Lecturas de batería de la laptop de los últimos `DIAS_LECTURAS_BATERIA` días,
 * de la más vieja a la más reciente (la tarjeta y la píldora usan la última;
 * "Última carga" usa todas, bateria.ts). [] = ninguna. */
export async function obtenerLecturasBateria(ahora = new Date()): Promise<LecturaBateria[]> {
  const desde = new Date(ahora.getTime() - DIAS_LECTURAS_BATERIA * 86_400_000).toISOString();
  const { data, error } = await supabase
    .schema("salud")
    .from("oura_sincronizaciones")
    .select("bateria_pct, bateria_leida_en, cargando")
    .eq("origen", "laptop")
    .not("bateria_pct", "is", null)
    .gte("bateria_leida_en", desde)
    .order("bateria_leida_en", { ascending: false })
    .limit(1000);
  if (error) throw error;
  return ((data ?? []) as { bateria_pct: number; bateria_leida_en: string; cargando: boolean | null }[])
    .map((f) => ({ pct: f.bateria_pct, en: f.bateria_leida_en, cargando: f.cargando }))
    .reverse();
}

export type NivelBateria = "ok" | "baja" | "critica";

/** < 10% crítica (rojo), < 25% baja (amarillo). El 25% es el mismo umbral del
 * aviso de Windows del colector (Mario, 2026-11-13: con SpO2 y HR diurno el
 * anillo gasta ~1.3% por hora; de 25% quedan ~19 h, menos de una noche y un día). */
export function nivelBateria(pct: number): NivelBateria {
  return pct < 10 ? "critica" : pct < 25 ? "baja" : "ok";
}

/** "hace 20 min", "hace 3 h", "hace 2 días". */
export function haceCuanto(iso: string, ahora = new Date()): string {
  const min = Math.max(0, Math.round((ahora.getTime() - new Date(iso).getTime()) / 60000));
  if (min < 1) return "hace un momento";
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `hace ${h} h`;
  return `hace ${Math.round(h / 24)} días`;
}

/** Mensaje para la persona según el error de Supabase. PGRST106 = el esquema
 * no está expuesto en la API (la migración del espacio aún no corre). */
export function mensajeErrorSalud(error: { code?: string; message?: string } | null | undefined): string {
  if (error?.code === "PGRST106" || /schema must be one of/i.test(error?.message ?? "")) {
    return "El espacio Salud todavía no está activado en Supabase: falta aplicar su migración.";
  }
  return "No se pudieron cargar los datos de salud. Intenta de nuevo.";
}

// ----------------------------------------------------------- utilidades

export const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function promedio(valores: readonly number[]): number | null {
  return valores.length ? valores.reduce((a, b) => a + b, 0) / valores.length : null;
}

export function desviacionEstandar(valores: readonly number[]): number | null {
  const m = promedio(valores);
  if (m === null || valores.length < 2) return null;
  return Math.sqrt(valores.reduce((a, v) => a + (v - m) ** 2, 0) / (valores.length - 1));
}

/** Fecha ISO de hace `dias` días respecto a `hoy` (ISO). */
export function restarDias(hoy: string, dias: number): string {
  const d = new Date(`${hoy}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - dias);
  return d.toISOString().slice(0, 10);
}

/** Días dentro de los últimos `n` días contando el más reciente con datos. */
export function ultimosDias(dias: readonly DiaSalud[], n: number): DiaSalud[] {
  const ultimo = dias.at(-1)?.fecha;
  if (!ultimo) return [];
  const desde = restarDias(ultimo, n - 1);
  return dias.filter((d) => d.fecha >= desde);
}

/** Minutos dormidos de una noche: el dato medido o, si falta, en cama × (1 − despierto). */
export function minutosDormido(n: Noche | undefined): number | null {
  if (!n) return null;
  const medido = num(n.metrics?.asleep_min);
  if (medido !== null) return medido;
  const cama = num(n.in_bed_h);
  const despierto = num(n.wake_pct);
  return cama === null ? null : Math.round(cama * 60 * (1 - (despierto ?? 0) / 100));
}

// --------------------------------------------------------- 1. tarjetas hoy

export type ClaveMetrica = "sueno" | "eficiencia" | "rhr" | "hrv" | "temp" | "deuda" | "pasos";

export interface Metrica {
  clave: ClaveMetrica;
  nombre: string;
  unidad: string;
  /** true = más alto es mejor (para el color del cambio). null = neutral. */
  mejorAlto: boolean | null;
  leer: (d: DiaSalud) => number | null;
}

export const METRICAS: readonly Metrica[] = [
  { clave: "sueno", nombre: "Sueño", unidad: "min", mejorAlto: true, leer: (d) => minutosDormido(d.noche) },
  { clave: "eficiencia", nombre: "Eficiencia", unidad: "%", mejorAlto: true, leer: (d) => num(d.noche?.efficiency) },
  { clave: "rhr", nombre: "HR en reposo", unidad: "lpm", mejorAlto: false, leer: (d) => num(d.noche?.rhr) },
  { clave: "hrv", nombre: "HRV", unidad: "ms", mejorAlto: true, leer: (d) => num(d.noche?.hrv_ms) },
  { clave: "temp", nombre: "Temperatura", unidad: "°C", mejorAlto: null, leer: (d) => num(d.noche?.skin_temp) },
  { clave: "deuda", nombre: "Faltó dormir", unidad: "min", mejorAlto: false, leer: (d) => num(d.deuda?.shortfall_min) },
  { clave: "pasos", nombre: "Pasos", unidad: "", mejorAlto: true, leer: (d) => num(d.actividad?.steps) },
];

export interface Tarjeta {
  metrica: Metrica;
  valor: number | null;
  fecha: string | null;
  /** Promedio de hasta 7 días anteriores con dato; null sin historial. */
  normal: number | null;
  cambio: number | null;
}

/** Valor más reciente de cada métrica contra su promedio de los 7 días con
 * dato anteriores. */
export function tarjetasHoy(dias: readonly DiaSalud[]): Tarjeta[] {
  return METRICAS.map((metrica) => {
    const conDato = dias
      .map((d) => ({ fecha: d.fecha, v: metrica.leer(d) }))
      .filter((x): x is { fecha: string; v: number } => x.v !== null);
    const ultimo = conDato.at(-1);
    if (!ultimo) return { metrica, valor: null, fecha: null, normal: null, cambio: null };
    const normal = promedio(conDato.slice(-8, -1).map((x) => x.v));
    return { metrica, valor: ultimo.v, fecha: ultimo.fecha, normal, cambio: normal === null ? null : ultimo.v - normal };
  });
}

// ---------------------------------------------------------- 2. hipnograma

export interface Segmento {
  inicio: number; // unix s
  fin: number;
  fase: Fase;
}

/** Une las celdas de `stages` (repartidas a partes iguales entre la hora de
 * dormir y la de despertar) en tramos continuos por fase. */
export function segmentosHipnograma(n: Noche | undefined): Segmento[] {
  const fases = n?.stages ?? [];
  const ini = num(n?.start_unix);
  const fin = num(n?.end_unix);
  if (!fases.length || ini === null || fin === null || fin <= ini) return [];
  const paso = (fin - ini) / fases.length;
  const tramos: Segmento[] = [];
  fases.forEach((f, i) => {
    if (![1, 2, 3, 4].includes(f)) return;
    const fase = f as Fase;
    const t0 = ini + i * paso;
    const previo = tramos.at(-1);
    if (previo && previo.fase === fase && Math.abs(previo.fin - t0) < 1e-6) previo.fin = t0 + paso;
    else tramos.push({ inicio: t0, fin: t0 + paso, fase });
  });
  return tramos;
}

// ------------------------------------------------------ 3. HR de la noche

export function serieNoche(n: Noche | undefined, clave: "hr" | "hrv"): { t: number; valor: number }[] {
  return (n?.series_t?.[clave] ?? [])
    .filter((p) => Array.isArray(p) && num(p[0]) !== null && num(p[1]) !== null)
    .map(([t, valor]) => ({ t, valor }));
}

export interface Extremo {
  t: number;
  valor: number;
}

/** Mínimo (HR) o máximo (HRV) SOSTENIDO de la noche: se busca sobre la mediana
 * de cada lectura con sus vecinas (ventana de 3, ~15 min con lecturas cada
 * 5 min), así un solo valor atípico —un artefacto del sensor— no se vuelve el
 * extremo. Se reporta esa mediana y la hora de la lectura central. Con menos
 * de 3 lecturas, el valor tal cual. */
export function extremoNoche(datos: readonly { t: number; valor: number }[], tipo: "min" | "max"): Extremo | null {
  if (!datos.length) return null;
  const mediana3 = (i: number) => {
    const v = [datos[i - 1]?.valor, datos[i].valor, datos[i + 1]?.valor]
      .filter((x): x is number => x !== undefined)
      .sort((a, b) => a - b);
    // En las orillas solo hay 2 lecturas: se toma la menos extrema, para que
    // un pico al principio o al final tampoco cuente.
    if (v.length === 2) return tipo === "max" ? v[0] : v[1];
    return v.length === 3 ? v[1] : v[0];
  };
  const suaves = datos.map((p, i) => ({ t: p.t, valor: datos.length >= 3 ? mediana3(i) : p.valor }));
  return suaves.reduce((mejor, p) => ((tipo === "min" ? p.valor < mejor.valor : p.valor > mejor.valor) ? p : mejor));
}

/** El valor puntual (crudo) más bajo/alto de la noche, tal cual lo midió el
 * anillo, aunque sea una sola lectura. */
export function extremoPuntual(datos: readonly { t: number; valor: number }[], tipo: "min" | "max"): Extremo | null {
  if (!datos.length) return null;
  return datos.reduce((mejor, p) => ((tipo === "min" ? p.valor < mejor.valor : p.valor > mejor.valor) ? p : mejor), datos[0]);
}

/** Eje Y con marcas a pasos redondos (1, 2, 5, 10, 20, 25, 50…) que cubren
 * los datos, unas 4 divisiones: evita marcas como 31, 51, 71, 106. */
export function ejeRedondo(valores: readonly number[]): { dominio: [number, number]; marcas: number[] } {
  if (!valores.length) return { dominio: [0, 1], marcas: [0, 1] };
  const lo = Math.min(...valores);
  const hi = Math.max(...valores);
  const pasos = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500];
  const paso = pasos.find((p) => (hi - lo) / p <= 4) ?? 1000;
  // Un paso más de margen si el dato toca la orilla, para que el punto del
  // mínimo/máximo no quede cortado contra el borde de la gráfica.
  let desde = Math.floor(lo / paso) * paso;
  if (lo - desde < paso * 0.1) desde -= paso;
  let hasta = Math.max(desde + paso, Math.ceil(hi / paso) * paso);
  if (hasta - hi < paso * 0.1) hasta += paso;
  const marcas: number[] = [];
  for (let v = desde; v <= hasta + 1e-9; v += paso) marcas.push(v);
  return { dominio: [desde, hasta], marcas };
}

/** ¿Sostenido y puntual son la misma marca (mismo valor redondeado y hora)? */
export function mismoExtremo(a: Extremo | null, b: Extremo | null): boolean {
  return !!a && !!b && a.t === b.t && Math.round(a.valor) === Math.round(b.valor);
}

// ------------------------------------------------- 4. fases por noche

export interface FasesNoche {
  fecha: string;
  profundo: number;
  ligero: number;
  rem: number;
  despierto: number;
  /** Deuda acumulada (min) hasta esa noche. */
  deudaAcumulada: number | null;
}

/** Minutos por fase de cada noche (en cama × % de la fase) y la deuda de
 * sueño acumulada: la de oura.exe si la calcula, si no la suma de lo que faltó. */
export function fasesPorNoche(dias: readonly DiaSalud[]): FasesNoche[] {
  let suma = 0;
  return dias
    .filter((d) => num(d.noche?.in_bed_h) !== null)
    .map((d) => {
      const n = d.noche as Noche;
      const cama = (n.in_bed_h as number) * 60;
      const min = (pct: number | null | undefined) => Math.round((cama * (num(pct) ?? 0)) / 100);
      const faltante = num(d.deuda?.shortfall_min);
      if (faltante !== null) suma = Math.max(0, suma + faltante);
      return {
        fecha: d.fecha,
        profundo: min(n.deep_pct),
        ligero: min(n.light_pct),
        rem: min(n.rem_pct),
        despierto: min(n.wake_pct),
        deudaAcumulada: num(d.deuda?.cumulative_debt_min) ?? (faltante === null ? null : suma),
      };
    });
}

// ------------------------------------------ 5/6. tendencias con banda normal

export interface PuntoTendencia {
  fecha: string;
  valor: number | null;
  /** Banda normal: promedio ± 1 desviación de los 30 días anteriores (≥ 3 datos). */
  base: number | null;
  bajo: number | null;
  alto: number | null;
}

export function tendencia(dias: readonly DiaSalud[], leer: (d: DiaSalud) => number | null): PuntoTendencia[] {
  return dias.map((d, i) => {
    const previos = dias
      .slice(0, i)
      .filter((p) => p.fecha >= restarDias(d.fecha, 30))
      .map(leer)
      .filter((v): v is number => v !== null);
    const base = previos.length >= 3 ? promedio(previos) : null;
    const sd = previos.length >= 3 ? desviacionEstandar(previos) : null;
    return {
      fecha: d.fecha,
      valor: leer(d),
      base,
      bajo: base !== null && sd !== null ? base - sd : null,
      alto: base !== null && sd !== null ? base + sd : null,
    };
  });
}

/** Temperatura de cada noche menos tu línea base (promedio de los 30 días
 * anteriores, ≥ 3 noches). null mientras no hay línea base. */
export function desviacionTemperatura(dias: readonly DiaSalud[]): { fecha: string; desviacion: number | null }[] {
  return tendencia(dias, (d) => num(d.noche?.skin_temp))
    .filter((p) => p.valor !== null)
    .map((p) => ({
      fecha: p.fecha,
      desviacion: p.base === null ? null : Math.round(((p.valor as number) - p.base) * 100) / 100,
    }));
}

// --------------------------------------------------- 7. horario de sueño

/** Hora de dormir y de despertar en minutos desde las 18:00 (así una noche
 * que cruza la medianoche es un tramo continuo). */
export function horarioSueno(dias: readonly DiaSalud[]): { fecha: string; rango: [number, number] }[] {
  const desde18 = (hm?: string) => {
    if (!hm || !/^\d{1,2}:\d{2}$/.test(hm)) return null;
    const [h, m] = hm.split(":").map(Number);
    return (((h - 18 + 24) % 24) * 60 + m) % 1440;
  };
  return dias.flatMap((d) => {
    const a = desde18(d.noche?.start);
    let b = desde18(d.noche?.end);
    if (a === null || b === null) return [];
    if (b <= a) b += 1440;
    return [{ fecha: d.fecha, rango: [a, b] as [number, number] }];
  });
}

/** Minutos más tarde que tu hora habitual para marcar una noche como "tarde". */
export const MINUTOS_NOCHE_TARDE = 45;

/** Tu horario habitual (ronda 4): mediana de la hora de dormir y de despertar
 * de las últimas 14 noches hasta `hasta` (incluida), en minutos desde las 18:00.
 * null con menos de 3 noches. */
export function horarioHabitual(dias: readonly DiaSalud[], hasta?: string): { dormir: number; despertar: number } | null {
  const noches = horarioSueno(hasta ? dias.filter((d) => d.fecha <= hasta) : dias).slice(-14);
  if (noches.length < 3) return null;
  const mediana = (v: number[]) => {
    const o = [...v].sort((a, b) => a - b);
    const m = Math.floor(o.length / 2);
    return o.length % 2 ? o[m] : Math.round((o[m - 1] + o[m]) / 2);
  };
  return { dormir: mediana(noches.map((n) => n.rango[0])), despertar: mediana(noches.map((n) => n.rango[1])) };
}

export function relojDesde18(minutos: number): string {
  const total = (minutos + 18 * 60) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

// --------------------------------------------- 9/10. HR del día (día × hora)

export interface CeldaHR {
  fecha: string;
  hora: number;
  mediana: number;
}

export function celdasHR(dias: readonly DiaSalud[]): CeldaHR[] {
  return dias.flatMap((d) =>
    (d.hrHoras ?? [])
      .filter((h) => num(h.mediana) !== null && num(h.hora) !== null)
      .map((h) => ({ fecha: d.fecha, hora: h.hora, mediana: h.mediana }))
  );
}

// ------------------------------------------ historial de la app de Oura

const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const fechaLarga = (iso: string) => `${Number(iso.slice(8, 10))} ${MESES_CORTOS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

/** "Historial desde 31 ene 2025 · app de Oura hasta 8 nov 2026, luego el
 * anillo" cuando hay días importados de la app; null si todo es del anillo. */
export function textoHistorial(dias: readonly DiaSalud[]): string | null {
  const deApp = dias.filter((d) => d.origen === "app" || d.origen === "ambos");
  if (!deApp.length || !dias.length) return null;
  return `Historial desde ${fechaLarga(dias[0].fecha)} · app de Oura hasta ${fechaLarga(deApp.at(-1)!.fecha)}, luego el anillo`;
}
