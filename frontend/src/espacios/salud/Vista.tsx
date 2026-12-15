import { useEffect, useMemo, useState } from "react";
import {
  mensajeErrorSalud,
  obtenerDiaCompleto,
  obtenerDiasSalud,
  obtenerLecturasBateria,
  obtenerUltimaSubida,
  segmentosHipnograma,
  serieNoche,
  textoHistorial,
  ultimosDias,
  type DiaSalud,
  type LecturaBateria,
} from "./salud";
import { duracionBateria } from "./bateria";
import { BarraInferior, Entrada, EstadoSubida, GruposEscritorio, JalarParaActualizar, MarcoSalud, MenuMas, PildoraBateria, SelectorDia, Siluetas, SubPestanas } from "./AppMovil";
import { ActividadHoy, ParaHoy, ResumenNoche, SemanaNoches, TarjetaTendencia, VsNormal } from "./HoySalud";
import { ComoTeSientes, ComparativaSensaciones } from "./SensacionesSalud";
import { borrarSensacion, diaSinAnotar, guardarSensacion, obtenerSensaciones, type RegistroSensacion } from "./sensaciones";
import { celdasHR } from "./salud";
import { diasConTemperatura } from "./indicadores";
import { esTelefono, fechaHumana, nocheEnCamino, periodoInicial } from "./experiencia";
import { AvisoNocheEnCamino, EfectosEtiquetas, EtiquetasDelDia, LineaLogros, MetasSalud, ResumenTeSirvio, TeSirvio } from "./AnotacionesSalud";
import { guardarEtiquetas, obtenerEtiquetas, type RegistroEtiquetas } from "./etiquetas";
import { borrarRespuestaConsejo, guardarRespuestaConsejo, obtenerRespuestasConsejo, type RespuestaConsejo } from "./respuestasConsejo";
import { borrarMetas, fijarMetas, guardarMetas, metas, obtenerMetas, textoHorasMeta, type Metas } from "./metas";
import { logrosDelDia } from "./logros";
import { unirMotivos } from "./consejo";
import { PESTANAS, pestanaAlTocarGrupo, grupoDe, type Grupo, type Pestana } from "./navegacion";
import { Segmentado } from "../../components/Segmentado";
import type { PropsEspacio } from "../../lib/espacios";
import {
  ActividadDiaria,
  CalendarioSueno,
  FasesPorNoche,
  HRDelDia,
  Hipnograma,
  HorarioSueno,
  Panel,
  SenalesNoche,
  Temperatura,
  Tendencia,
  Vacio,
} from "./GraficasSalud";
import { BloquesSueno, ConstanciaHorario, EstresDelDia, TemperaturaDelDia } from "./IndicadoresSalud";
import { HistorialPuntuaciones, PuntuacionesHoy } from "./PuntuacionesSalud";
import { PuntajesOuraApp } from "./PuntajesOuraApp";
import { diasConPuntajesOura } from "./puntajesOura";
import { estresDiurno } from "./indicadores";
import { EjercicioSalud } from "./EjercicioSalud";
import { PanelColector } from "./PanelColector";
import { conZonasDeLaApp, obtenerEstadoColector, obtenerZonas, zonaPorDia, type EstadoColector, type LecturaZona } from "./colector";
import { fechasDeViaje, obtenerViajes, type Viaje } from "./viajes";
import { AvisoColector, AvisoResumenListo, RelacionesSalud, ResumenSemanal, VistaViajes } from "./SemanaViajesRelaciones";
import { hoyIso } from "../../lib/fechas";

// Control segmentado, igual que Noche/Tendencias (2026-12-08).
const OPCIONES_PERIODO = [
  { id: "7", etiqueta: "7 d" },
  { id: "30", etiqueta: "30 d" },
  { id: "90", etiqueta: "90 d" },
  { id: "365", etiqueta: "1 año" },
  // Todo el historial (con el de la app de Oura, desde enero de 2025).
  { id: "100000", etiqueta: "Todo" },
];

const CLAVE_PESTANA = "salud:pestana";
function pestanaGuardada(): Pestana {
  try {
    const v = sessionStorage.getItem(CLAVE_PESTANA);
    if (PESTANAS.some((p) => p.id === v)) return v as Pestana;
  } catch {
    /* sin almacenamiento: pestaña por defecto */
  }
  return "hoy";
}

const leerHRV = (d: DiaSalud) => d.noche?.hrv_ms ?? null;
const leerRHR = (d: DiaSalud) => d.noche?.rhr ?? null;
const leerSpO2 = (d: DiaSalud) => d.noche?.spo2_mean ?? null;
const leerRespiracion = (d: DiaSalud) => d.noche?.breath_rate ?? null;
const leerTemp = (d: DiaSalud) => d.noche?.skin_temp ?? null;
const leerPasos = (d: DiaSalud) => d.actividad?.steps ?? null;
const enPeriodoDe = (dias: DiaSalud[] | null, periodo: number) => (dias ? ultimosDias(dias, periodo) : []);

/** Una línea gris en lugar de un panel vacío (ronda 3: como en Noche). */
function SinDatos({ titulo, children }: { titulo: string; children: string }) {
  return (
    <p className="px-1 text-xs" style={{ color: "var(--text-muted)" }}>
      <span className="font-medium" style={{ color: "var(--text-secondary)" }}>
        {titulo}:
      </span>{" "}
      {children}
    </p>
  );
}

/** Espacio Salud del dashboard personal: datos del anillo Oura que sube el
 * colector de la laptop (esquema `salud` de Supabase). */
export default function Salud({ onIrAInicio }: PropsEspacio) {
  const [dias, setDias] = useState<DiaSalud[] | null>(null);
  const [ultimaSubida, setUltimaSubida] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [intento, setIntento] = useState(0);
  const [periodo, setPeriodo] = useState<number>(() => periodoInicial(esTelefono()));
  // Día elegido en "Hoy" (null = el más reciente).
  const [diaHoy, setDiaHoy] = useState<string | null>(null);
  const [noche, setNoche] = useState<string | null>(null);
  // undefined = cargando, null = nunca se ha leído.
  const [lecturasBateria, setLecturasBateria] = useState<LecturaBateria[] | null | undefined>(undefined);
  const bateria = lecturasBateria === undefined ? undefined : (lecturasBateria?.at(-1) ?? null);
  const duracion = useMemo(() => (lecturasBateria?.length ? duracionBateria(lecturasBateria) : null), [lecturasBateria]);
  // Noches viejas llegan sin hipnograma ni FC (vista ligera): se piden al abrirlas.
  const [completas, setCompletas] = useState<Record<string, DiaSalud | null>>({});
  const [pestana, setPestana] = useState<Pestana>(pestanaGuardada);
  const [estadoColector, setEstadoColector] = useState<EstadoColector | null>(null);
  const [viajes, setViajes] = useState<Viaje[] | null>(null);
  const [errorViajes, setErrorViajes] = useState<string | null>(null);
  const [zonas, setZonas] = useState<LecturaZona[]>([]);
  const [intentoViajes, setIntentoViajes] = useState(0);
  // "¿Cómo te sientes?" (ronda 3). Sin la migración aún aplicada, queda vacío.
  const [sensaciones, setSensaciones] = useState<RegistroSensacion[]>([]);
  const [verHistorial, setVerHistorial] = useState(false);
  const hoy = hoyIso();
  const [actualizando, setActualizando] = useState(false);
  // Última vista abierta de cada grupo de la barra inferior (celular).
  const [ultimas, setUltimas] = useState<Partial<Record<Grupo, Pestana>>>({});
  const cambiarPestana = (p: Pestana) => {
    if (p !== pestana) window.scrollTo({ top: 0 });
    setPestana(p);
    setUltimas((u) => ({ ...u, [grupoDe(p).id]: p }));
    try {
      sessionStorage.setItem(CLAVE_PESTANA, p);
    } catch {
      /* no se recuerda, sin problema */
    }
  };

  useEffect(() => {
    let vigente = true;
    obtenerLecturasBateria()
      .then((b) => vigente && setLecturasBateria(b))
      .catch(() => vigente && setLecturasBateria(null));
    // Las metas (ronda 5) se fijan antes de los días: todo lo que se calcula con
    // ellos ya las usa. Sin la migración, quedan las de siempre.
    Promise.all([obtenerDiasSalud(), obtenerUltimaSubida(), obtenerMetas().catch(() => null)])
      .then(([d, s, m]) => {
        if (!vigente) return;
        fijarMetas(m);
        setDias(d);
        setUltimaSubida(s);
      })
      .catch((e) => vigente && setError(mensajeErrorSalud(e)))
      .finally(() => vigente && setActualizando(false));
    return () => {
      vigente = false;
    };
  }, [intento]);

  useEffect(() => {
    let vigente = true;
    obtenerEstadoColector().then((e) => vigente && setEstadoColector(e));
    // Sin la migración de zonas aún aplicada, simplemente no hay días detectados.
    obtenerZonas()
      .then((z) => vigente && setZonas(z))
      .catch(() => vigente && setZonas([]));
    return () => {
      vigente = false;
    };
  }, [intento]);

  useEffect(() => {
    let vigente = true;
    obtenerViajes()
      .then((v) => {
        if (!vigente) return;
        setViajes(v);
        setErrorViajes(null);
      })
      .catch((e) => vigente && setErrorViajes(`No se pudieron leer los viajes: ${mensajeErrorSalud(e)}`));
    return () => {
      vigente = false;
    };
  }, [intentoViajes]);

  useEffect(() => {
    let vigente = true;
    obtenerSensaciones()
      .then((r) => vigente && setSensaciones(r))
      .catch(() => vigente && setSensaciones([]));
    return () => {
      vigente = false;
    };
  }, [intento]);
  // Etiquetas del día y "¿Te sirvió?" (ronda 5). Sin la migración, vacíos.
  const [etiquetasDia, setEtiquetasDia] = useState<RegistroEtiquetas[]>([]);
  const [respuestas, setRespuestas] = useState<RespuestaConsejo[]>([]);
  useEffect(() => {
    let vigente = true;
    obtenerEtiquetas()
      .then((r) => vigente && setEtiquetasDia(r))
      .catch(() => vigente && setEtiquetasDia([]));
    obtenerRespuestasConsejo()
      .then((r) => vigente && setRespuestas(r))
      .catch(() => vigente && setRespuestas([]));
    return () => {
      vigente = false;
    };
  }, [intento]);
  const guardarEtiquetasDia = async (r: RegistroEtiquetas) => {
    await guardarEtiquetas(r);
    setEtiquetasDia((v) => [...v.filter((x) => x.fecha !== r.fecha), ...(r.etiquetas.length ? [r] : [])].sort((a, b) => a.fecha.localeCompare(b.fecha)));
  };
  const guardarRespuesta = async (r: RespuestaConsejo) => {
    await guardarRespuestaConsejo(r);
    setRespuestas((v) => [...v.filter((x) => x.fecha !== r.fecha), r].sort((a, b) => a.fecha.localeCompare(b.fecha)));
  };
  const borrarRespuesta = async (fecha: string) => {
    await borrarRespuestaConsejo(fecha);
    setRespuestas((v) => v.filter((x) => x.fecha !== fecha));
  };
  // Cambiar las metas: se fijan y los días cambian de identidad para que todo
  // lo memorizado se vuelva a calcular con ellas.
  const [, setVersionMetas] = useState(0);
  const aplicarMetas = (m: Metas | null) => {
    fijarMetas(m);
    setVersionMetas((n) => n + 1);
    setDias((d) => (d ? [...d] : d));
  };
  const cambiarMetas = async (m: Metas) => {
    await guardarMetas(m);
    aplicarMetas(m);
  };
  const restablecerMetas = async () => {
    await borrarMetas();
    aplicarMetas(null);
  };

  const guardarSentir = async (r: RegistroSensacion) => {
    await guardarSensacion(r);
    setSensaciones((v) => [...v.filter((x) => x.fecha !== r.fecha), r].sort((a, b) => a.fecha.localeCompare(b.fecha)));
  };
  const borrarSentir = async (fecha: string) => {
    await borrarSensacion(fecha);
    setSensaciones((v) => v.filter((x) => x.fecha !== fecha));
  };

  const estres = useMemo(() => (dias ? estresDiurno(dias) : []), [dias]);
  const conHrPorHora = useMemo(() => celdasHR(enPeriodoDe(dias, periodo)).length > 0, [dias, periodo]);
  const conTempPorHora = useMemo(() => diasConTemperatura(dias ?? []).length > 0, [dias]);
  const zonasDia = useMemo(() => conZonasDeLaApp(zonaPorDia(zonas), dias ?? []), [zonas, dias]);
  const diasViaje = useMemo(() => fechasDeViaje(viajes ?? [], hoy), [viajes, hoy]);

  const historial = useMemo(() => textoHistorial(dias ?? []), [dias]);
  const enPeriodo = useMemo(() => (dias ? ultimosDias(dias, periodo) : []), [dias, periodo]);
  const conNoche = useMemo(() => (dias ?? []).filter((d) => d.noche), [dias]);
  const nocheLigera = conNoche.find((d) => d.fecha === noche) ?? conNoche.at(-1);
  const fechaLigera = nocheLigera?.ligero ? nocheLigera.fecha : null;
  useEffect(() => {
    if (!fechaLigera || fechaLigera in completas) return;
    let vigente = true;
    obtenerDiaCompleto(fechaLigera)
      .then((d) => vigente && setCompletas((c) => ({ ...c, [fechaLigera]: d })))
      .catch(() => vigente && setCompletas((c) => ({ ...c, [fechaLigera]: null })));
    return () => {
      vigente = false;
    };
  }, [fechaLigera, completas]);
  const nocheElegida = (fechaLigera && completas[fechaLigera]) || nocheLigera;
  const fechasNoches = useMemo(() => conNoche.map((d) => d.fecha), [conNoche]);
  const fechasDias = useMemo(() => (dias ?? []).map((d) => d.fecha), [dias]);
  const diaHoyElegido = diaHoy && fechasDias.includes(diaHoy) ? diaHoy : (fechasDias.at(-1) ?? hoy);
  // Récords y rachas del día de Hoy, y el aviso de la noche que aún no llega (ronda 5).
  const logrosHoy = useMemo(() => (dias ? logrosDelDia(dias, diaHoyElegido, hoy) : []), [dias, diaHoyElegido, hoy]);
  const ahora = new Date();
  const enCamino = dias && diaHoyElegido >= (fechasDias.at(-1) ?? hoy) ? nocheEnCamino(dias, hoy, ultimaSubida, ahora.getTime(), ahora.getHours()) : null;
  const pieParaHoy = (c: { tono: RespuestaConsejo["tono"]; accion: string; motivos: string[] }) => (
    <TeSirvio
      key={diaHoyElegido}
      fecha={diaHoyElegido}
      tono={c.tono}
      texto={`${c.accion} ${unirMotivos(c.motivos)}`}
      respuesta={respuestas.find((r) => r.fecha === diaHoyElegido)}
      onGuardar={guardarRespuesta}
      onBorrar={borrarRespuesta}
    />
  );
  const cargandoDetalle = !!fechaLigera && !(fechaLigera in completas);

  const tendencias = pestana === "sueno" || pestana === "corazon" || pestana === "temperatura" || pestana === "actividad";
  const irAColector = () => cambiarPestana("colector");
  const verPorque = () => document.getElementById("vs-normal")?.scrollIntoView({ behavior: "smooth", block: "start" });
  // Noche: qué trae (las del historial de la app no tienen fases ni FC).
  const conFases = !!nocheElegida && segmentosHipnograma(nocheElegida.noche).length > 0;
  const conSenales = !!nocheElegida && (serieNoche(nocheElegida.noche, "hr").length > 0 || serieNoche(nocheElegida.noche, "hrv").length > 0);
  const avisoNoche =
    !nocheElegida || cargandoDetalle || (conFases && conSenales)
      ? null
      : !conFases && !conSenales
        ? nocheElegida.origen === "app"
          ? "Esta noche viene del historial de la app de Oura: hay duración y horario, pero no fases ni ritmo cardiaco."
          : "Esta noche no trae fases ni ritmo cardiaco: el anillo no los midió."
        : !conFases
          ? "Esta noche no trae fases de sueño."
          : "Esta noche no trae ritmo cardiaco ni HRV.";

  // Barra fija al bajar (ronda 3): la vista y, si aplica, el día o el periodo.
  const nombreVista = grupoDe(pestana).pestanas.find((p) => p.id === pestana)?.etiqueta ?? "Salud";
  const etiquetaPeriodo = OPCIONES_PERIODO.find((o) => o.id === String(periodo))?.etiqueta;
  const tituloCompacto =
    pestana === "hoy"
      ? diaHoyElegido === hoy ? "Hoy" : `Hoy · ${fechaHumana(diaHoyElegido, hoy)}`
      : pestana === "sueno-noche" && nocheElegida
        ? `Noche · ${fechaHumana(nocheElegida.fecha, hoy, true)}`
        : tendencias && etiquetaPeriodo
          ? `${nombreVista} · ${etiquetaPeriodo}`
          : nombreVista;

  return (
    <MarcoSalud
      onIrAInicio={onIrAInicio}
      tituloCompacto={tituloCompacto}
      derecha={<PildoraBateria ultima={bateria} duracion={duracion} onTocar={irAColector} />}
      subtitulo={
        // También en teléfonos (auditoría A4): es la única pista de que la
        // laptop dejó de subir. Punto verde < 2 h, amarillo < 6 h, rojo después.
        // Tocarlo abre el panel Colector (2026-12-08).
        ultimaSubida && <EstadoSubida fecha={ultimaSubida} onTocar={irAColector} />
      }
    >
        <AvisoColector estado={estadoColector} />
        {error ? (
          <section className="tarjeta rounded-lg p-5">
            <p className="text-sm" style={{ color: "var(--text-primary)" }}>
              {error}
            </p>
            <button
              onClick={() => {
                setError(null);
                setIntento((n) => n + 1);
              }}
              className="mt-3 rounded-full px-3 py-1 text-xs font-medium"
              style={{ border: "1px solid var(--border)", color: "var(--marca)" }}
            >
              Reintentar
            </button>
          </section>
        ) : !dias ? (
          <Siluetas />
        ) : !dias.length ? (
          <Vacio>
            Aún no hay datos del anillo. Aparecerán aquí cuando la laptop sincronice el anillo Oura
            (<code>py colector\subir_oura.py</code>).
          </Vacio>
        ) : (
          <>
            <GruposEscritorio pestana={pestana} onGrupo={(g) => cambiarPestana(pestanaAlTocarGrupo(g, pestana, ultimas))} />
            <SubPestanas pestana={pestana} onCambiar={cambiarPestana} />
            <Entrada clave={pestana}>

            {tendencias && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 sm:gap-x-3">
                <div className="min-w-0 flex-1 sm:w-auto sm:flex-none [&>div]:flex [&>div]:w-full [&_button]:min-h-11 sm:[&_button]:min-h-0 [&_button]:flex-1 sm:[&>div]:inline-flex sm:[&>div]:w-auto sm:[&_button]:flex-none" role="group" aria-label="Periodo de las tendencias">
                  <Segmentado opciones={OPCIONES_PERIODO} valor={String(periodo)} onCambiar={(v) => setPeriodo(Number(v))} />
                </div>
                {historial && (
                  <>
                    <button
                      onClick={() => setVerHistorial((v) => !v)}
                      aria-expanded={verHistorial}
                      aria-label={verHistorial ? "Ocultar desde cuándo hay datos" : "Ver desde cuándo hay datos"}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold sm:hidden"
                      style={{ border: "1px solid var(--border)", color: verHistorial ? "var(--marca)" : "var(--text-muted)" }}
                    >
                      i
                    </button>
                    <span className={`w-full text-xs sm:inline sm:w-auto ${verHistorial ? "block" : "hidden"}`} style={{ color: "var(--text-muted)" }}>
                      {historial}
                    </span>
                  </>
                )}
              </div>
            )}

            {pestana === "hoy" && (
              <>
                <AvisoResumenListo hoy={hoy} onVer={() => cambiarPestana("semana")} />
                {/* Escritorio: "Para hoy" a todo lo ancho, arriba de las dos columnas (ronda 4). */}
                <ParaHoy dias={dias} estres={estres} fecha={diaHoyElegido} onPorque={verPorque} className="hidden lg:block" pie={pieParaHoy} />
                <div className="grid gap-4 sm:gap-6 lg:grid-cols-2 lg:items-start">
                  <div className="space-y-4 sm:space-y-6">
                    <Panel titulo="Tu día" nota="Puntuaciones de 0 a 100 calculadas con tus datos del anillo y tus líneas base (no son las de Oura). Desliza a los lados para ver otro día.">
                      <SelectorDia fechas={fechasDias} valor={diaHoyElegido} onCambiar={setDiaHoy} hoy={hoy}>
                        <div className="mt-2">
                          {enCamino && (
                            <AvisoNocheEnCamino
                              texto={enCamino.texto}
                              onVerAnterior={enCamino.anterior && enCamino.anterior !== diaHoyElegido ? () => setDiaHoy(enCamino.anterior) : undefined}
                            />
                          )}
                          <PuntuacionesHoy dias={dias} hoy={hoy} fecha={diaHoyElegido} />
                          <LineaLogros logros={logrosHoy} className="mt-2" />
                          <ComoTeSientes
                            key={diaHoyElegido}
                            fecha={diaHoyElegido}
                            hoy={hoy}
                            registro={sensaciones.find((r) => r.fecha === diaHoyElegido)}
                            onGuardar={guardarSentir}
                            onBorrar={borrarSentir}
                            registros={sensaciones}
                            ayer={diaHoyElegido === hoy ? diaSinAnotar(dias, sensaciones, diaHoyElegido) : null}
                          />
                          <EtiquetasDelDia
                            key={`etiquetas-${diaHoyElegido}`}
                            fecha={diaHoyElegido}
                            registro={etiquetasDia.find((r) => r.fecha === diaHoyElegido)}
                            onGuardar={guardarEtiquetasDia}
                          />
                        </div>
                      </SelectorDia>
                    </Panel>
                    <ParaHoy dias={dias} estres={estres} fecha={diaHoyElegido} onPorque={verPorque} className="lg:hidden" pie={pieParaHoy} />
                  </div>
                  <div id="vs-normal" className="scroll-mt-16">
                  <Panel titulo="vs. tu normal" nota="Cada valor del día contra tu rango normal: tu promedio ± 1 desviación de los 30 días anteriores (hace falta 3 noches o más).">
                    <VsNormal dias={dias} fecha={diaHoyElegido} />
                  </Panel>
                  </div>
                </div>
              </>
            )}

            {pestana === "historial" && (
              <>
                <Panel titulo="Tus puntuaciones en el tiempo">
                  <HistorialPuntuaciones
                    dias={dias}
                    registros={sensaciones}
                    onAbrirDia={(f) => {
                      setDiaHoy(f);
                      cambiarPestana("hoy");
                    }}
                  />
                </Panel>
                {diasConPuntajesOura(dias).length > 0 && (
                  <Panel
                    titulo="Puntajes de la app de Oura"
                    nota="Los calculó la app de Oura (historial importado, hasta el 8 nov 2026); desde entonces el anillo se lee por Bluetooth y solo hay tus puntuaciones propias."
                  >
                    <PuntajesOuraApp dias={dias} />
                  </Panel>
                )}
              </>
            )}

            {pestana === "semana" && (
              <Panel
                titulo="Tu semana"
                nota={'Cada domingo se cierra la semana (lunes a domingo) y se compara contra la anterior. Promedios por día; una métrica se compara con al menos 3 días en cada semana. "Igual" = cambió menos de 15 min de sueño, 3 ms de HRV, 2 lpm, 5 puntos de recuperación, 5 puntos de % de estrés, 1,000 pasos o 50 kcal. El ejercicio es la suma de la semana (igual si cambió menos de 20 min o 1 sesión); para los 150 min de la OMS un minuto vigoroso cuenta doble. La hora de dormir no se califica. Las barritas son cada día, de lunes a domingo.'}
              >
                <ResumenSemanal dias={dias} estres={estres} hoy={hoy} />
              </Panel>
            )}

            {pestana === "mas" && (
              <MenuMas onCambiar={cambiarPestana}>
                <MetasSalud onGuardar={cambiarMetas} onRestablecer={restablecerMetas} />
              </MenuMas>
            )}

            {pestana === "relaciones" && (
              <>
                <Panel titulo="Cómo te sentiste vs. tus puntuaciones" nota="Lo que anotas en Hoy (con energía, normal o cansado) contra tus puntuaciones de ese día. Sirve para saber si las fórmulas aciertan y afinarlas.">
                  <ComparativaSensaciones dias={dias} registros={sensaciones} />
                </Panel>
                <Panel titulo="Lo que anotas vs. tu noche siguiente" nota="Promedio de la noche que sigue a los días con cada etiqueta contra la de los días sin ella (últimos 90 días). Hacen falta 3 días con la etiqueta. Son asociaciones, no causas.">
                  <EfectosEtiquetas dias={dias} registros={etiquetasDia} hoy={hoy} />
                </Panel>
                <Panel titulo="¿Para hoy te sirvió?" nota={'Tus respuestas al pie de "Para hoy". Si un tipo de día casi nunca te sirve, hay que afinar esas reglas.'}>
                  <ResumenTeSirvio respuestas={respuestas} />
                </Panel>
                <RelacionesSalud dias={dias} estres={estres} diasViaje={diasViaje} />
              </>
            )}

            {pestana === "colector" && <PanelColector dias={dias} bateria={bateria} duracionBateria={duracion} hoy={hoy} />}

            {pestana === "viajes" && (
              <Panel titulo="Vista de viaje" nota="Marca tus viajes para ver cómo te afectan el cambio de horario y el viaje: antes, durante y al regresar.">
                <VistaViajes
                  dias={dias}
                  estres={estres}
                  viajes={viajes}
                  zonas={zonasDia}
                  hoy={hoy}
                  error={errorViajes}
                  onCambio={() => setIntentoViajes((n) => n + 1)}
                />
              </Panel>
            )}

            {pestana === "sueno-noche" &&
              (nocheElegida ? (
                <SelectorDia fechas={fechasNoches} valor={nocheElegida.fecha} onCambiar={setNoche} hoy={hoy} noche>
                  <div className="mt-2 space-y-4 sm:space-y-6">
                    <section className="tarjeta rounded-2xl px-2 py-3 sm:rounded-lg">
                      <SemanaNoches dias={dias} seleccion={nocheElegida.fecha} onSeleccionar={setNoche} />
                    </section>
                    <ResumenNoche dia={nocheElegida} hoy={hoy} aviso={avisoNoche} />
                    {(conFases || cargandoDetalle) && (
                      <Panel titulo="Fases de sueño" nota="Fases calculadas por open_health a partir de las señales del anillo. Desliza a los lados para ver otra noche.">
                        {cargandoDetalle ? <Vacio>Cargando el detalle de esa noche…</Vacio> : <Hipnograma dia={nocheElegida} />}
                      </Panel>
                    )}
                    <Panel titulo="Sueño de ese día en bloques (noche y siestas)">
                      <BloquesSueno dia={nocheElegida} />
                    </Panel>
                    {(conSenales || cargandoDetalle) && (
                      <Panel titulo="Ritmo cardiaco y HRV durante esa noche">
                        {cargandoDetalle ? <Vacio>Cargando el detalle de esa noche…</Vacio> : <SenalesNoche dia={nocheElegida} />}
                      </Panel>
                    )}
                    <details className="tarjeta group rounded-2xl p-4 sm:rounded-lg">
                      <summary className="cursor-pointer list-none text-sm font-medium" style={{ color: "var(--marca)" }}>
                        <span className="inline-block transition-transform group-open:rotate-90">›</span> Ver el mes completo
                      </summary>
                      <div className="mt-3">
                        <CalendarioSueno dias={dias} seleccion={nocheElegida.fecha} onSeleccionar={setNoche} />
                      </div>
                    </details>
                  </div>
                </SelectorDia>
              ) : (
                <Vacio>Aún no hay noches registradas.</Vacio>
              ))}

            {pestana === "sueno" && (
              <>
                <Panel titulo={`Sueño por noche (meta ${textoHorasMeta(metas().suenoMin)}) y deuda acumulada`}>
                  <FasesPorNoche dias={enPeriodo} />
                </Panel>
                <Panel titulo="Horario de sueño (hora de dormir → despertar)">
                  <ConstanciaHorario dias={enPeriodo} />
                  <div className="mt-2">
                    <HorarioSueno dias={enPeriodo} historia={dias} />
                  </div>
                </Panel>
              </>
            )}

            {pestana === "corazon" && (
              <>
                <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
                  <TarjetaTendencia titulo="HRV nocturna" dias={enPeriodo} leer={leerHRV} unidad="ms" color="var(--series-1)" mejorAlto>
                    <Tendencia dias={enPeriodo} leer={leerHRV} color="var(--series-1)" unidad="ms" vacio="Aún no hay HRV nocturna." />
                  </TarjetaTendencia>
                  <TarjetaTendencia titulo="FC en reposo" dias={enPeriodo} leer={leerRHR} unidad="lpm" color="var(--series-2)" mejorAlto={false}>
                    <Tendencia dias={enPeriodo} leer={leerRHR} color="var(--series-2)" unidad="lpm" vacio="Aún no hay HR en reposo." />
                  </TarjetaTendencia>
                </div>
                {estres.length ? (
                  <Panel titulo="Estrés durante el día">
                    <EstresDelDia dias={dias} estres={estres} />
                  </Panel>
                ) : (
                  <SinDatos titulo="Estrés durante el día">aún no hay: hace falta juntar tu normal de día (ratos de 15 min en reposo con el anillo puesto).</SinDatos>
                )}
                {conHrPorHora ? (
                  <Panel titulo="Ritmo cardiaco a lo largo del día" nota="Incluye las lecturas de día (HR diurno) y de noche.">
                    <HRDelDia dias={enPeriodo} />
                  </Panel>
                ) : (
                  <SinDatos titulo="Ritmo cardiaco por hora">sin lecturas en este periodo; prueba un periodo más largo.</SinDatos>
                )}
              </>
            )}

            {pestana === "temperatura" && (
              <>
                <div className="grid gap-4 lg:grid-cols-3 lg:items-start">
                  <TarjetaTendencia titulo="Temperatura de la piel" dias={enPeriodo} leer={leerTemp} unidad="°C" color="var(--series-2)" decimales={1} nota="Abajo, cada noche contra tu línea base (°C).">
                    <Temperatura dias={enPeriodo} />
                  </TarjetaTendencia>
                  <TarjetaTendencia titulo="Oxígeno en sangre (SpO2)" dias={enPeriodo} leer={leerSpO2} unidad="%" color="var(--series-1)" mejorAlto nota="Normal: 95–100%. Bajadas repetidas de noche pueden indicar pausas al respirar.">
                    <Tendencia dias={enPeriodo} leer={leerSpO2} color="var(--series-1)" unidad="%" vacio="Aún no hay SpO2 nocturno." />
                  </TarjetaTendencia>
                  <TarjetaTendencia titulo="Respiración" dias={enPeriodo} leer={leerRespiracion} unidad="resp/min" color="var(--series-2)" decimales={1} nota="Suele subir uno o dos días antes de enfermarte.">
                    <Tendencia dias={enPeriodo} leer={leerRespiracion} color="var(--series-2)" unidad="resp/min" vacio="Aún no hay frecuencia respiratoria." decimales={1} />
                  </TarjetaTendencia>
                </div>
                {conTempPorHora ? (
                  <Panel titulo="Temperatura de la piel a lo largo del día">
                    <TemperaturaDelDia dias={dias} />
                  </Panel>
                ) : (
                  <SinDatos titulo="Temperatura a lo largo del día">aún no hay lecturas por hora; aparecerán con la próxima lectura de la laptop.</SinDatos>
                )}
              </>
            )}

            {pestana === "actividad" && (
              <>
                <ActividadHoy dias={dias} hoy={hoy} />
                <TarjetaTendencia titulo="Pasos en el periodo" dias={enPeriodo} leer={leerPasos} unidad="pasos" color="var(--series-1)" mejorAlto promedio nota="Pasos y calorías los calcula open_health con el movimiento del anillo.">
                  <ActividadDiaria dias={enPeriodo} />
                </TarjetaTendencia>
                <Panel
                  titulo="Sesiones de ejercicio"
                  nota="Detectadas por el colector: 10 min o más seguidos con 3 MET o más (caminar rápido cuenta como moderado). El tipo es una sugerencia hasta que lo confirmas; la FC puede faltar si el anillo no leyó buenos latidos en movimiento."
                >
                  <EjercicioSalud dias={enPeriodo} historia={dias ?? undefined} sinMetaSemanal={periodo === 7} />
                </Panel>
              </>
            )}
            </Entrada>
          </>
        )}
      <JalarParaActualizar
        actualizando={actualizando}
        onActualizar={() => {
          setActualizando(true);
          setIntento((n) => n + 1);
          setIntentoViajes((n) => n + 1);
        }}
      />
      {dias && dias.length > 0 && <BarraInferior pestana={pestana} onGrupo={(g) => cambiarPestana(pestanaAlTocarGrupo(g, pestana, ultimas))} />}
    </MarcoSalud>
  );
}
